// ============================================================
// 💻 TERMINAL ENGINE — Intérprete completo de comandos Linux
// Soporta: pipelines (|), redirección (>, >>), comillas,
// flags (-la, -p, -n), y todos los comandos del compendio y
// módulo avanzado UPTA
// ============================================================

import {
  VFSNode,
  buildBaseVFS,
  resolvePath,
  findNode,
} from './vfs';
import {
  PackageState,
  createPackageState,
  resolveDependencies,
  findReverseDeps,
  searchPackages,
  formatSize,
} from './packageManager';

export interface TerminalLine {
  type: 'input' | 'output' | 'error' | 'info' | 'welcome' | 'success' | 'warning';
  content: string;
}

export type ServiceStatus = 'active' | 'inactive' | 'failed';

export interface ServiceState {
  nginx: ServiceStatus;
  mysql: ServiceStatus;
  ssh: ServiceStatus;
  cron: ServiceStatus;
  postfix: ServiceStatus;
  dovecot: ServiceStatus;
}

export interface TerminalState {
  vfs: VFSNode;
  cwd: string;
  studentName: string;
  history: TerminalLine[];
  commandHistory: string[];
  services: ServiceState;
  killedPids: number[];
  packages: PackageState;
  /** Código de salida del último comando ejecutado (para `echo $?`) */
  lastExitCode: number;
}

export function createTerminalState(studentName: string): TerminalState {
  return {
    vfs: buildBaseVFS(),
    cwd: '/home/estudiante',
    studentName,
    history: [],
    commandHistory: [],
    services: {
      nginx: 'failed',
      mysql: 'failed',
      ssh: 'active',
      cron: 'active',
      postfix: 'active',
      dovecot: 'active',
    },
    killedPids: [],
    packages: createPackageState(),
    lastExitCode: 0,
  };
}

export function getPrompt(cwd: string): string {
  const displayPath = cwd === '/home/estudiante'
    ? '~'
    : cwd.replace('/home/estudiante', '~');
  return `estudiante@upta:${displayPath}$ `;
}

export interface CommandResult {
  output: TerminalLine[];
  newCwd: string;
  newVfs: VFSNode;
  services: ServiceState;
  killedPids: number[];
  /**
   * true solo si el comando falló de verdad.
   * NO depende del color de las líneas: `grep "ERROR"` pinta resultados en
   * rojo pero es una ejecución exitosa.
   */
  failed: boolean;
  /** Código de salida POSIX: 0 = éxito, 1 = error, 127 = no encontrado */
  exitCode: number;
}

// ═══════════════════════════════════════════════════════════
// 🔤 TOKENIZER — respeta comillas dobles y simples
// ═══════════════════════════════════════════════════════════

function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let inQuote: '"' | "'" | null = null;

  const flush = () => {
    if (cur.length > 0) { tokens.push(cur); cur = ''; }
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      else cur += ch;
      continue;
    }

    if (ch === '"' || ch === "'") { inQuote = ch as '"' | "'"; continue; }
    if (ch === ' ' || ch === '\t') { flush(); continue; }

    if (ch === '|') { flush(); tokens.push('|'); continue; }

    if (ch === '>') {
      flush();
      if (input[i + 1] === '>') { tokens.push('>>'); i++; }
      else tokens.push('>');
      continue;
    }

    if (ch === '<') { flush(); tokens.push('<'); continue; }

    cur += ch;
  }
  flush();
  return tokens;
}

interface Redirect { mode: '>' | '>>'; target: string }

/**
 * Divide la línea de entrada en segmentos encadenados por `&&` y `;`
 * respetando comillas dobles y simples. Cada segmento conserva el
 * operador que lo PRECEDE (null para el primero).
 */
export function splitChains(input: string): { segment: string; joiner: '&&' | ';' | null }[] {
  const out: { segment: string; joiner: '&&' | ';' | null }[] = [];
  let cur = '';
  let currentJoiner: '&&' | ';' | null = null;
  let inQuote: '"' | "'" | null = null;

  const flush = () => {
    const seg = cur.trim();
    if (seg) out.push({ segment: seg, joiner: currentJoiner });
    cur = '';
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuote) {
      if (ch === inQuote) inQuote = null;
      cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { inQuote = ch as '"' | "'"; cur += ch; continue; }

    if (ch === ';') {
      flush();
      currentJoiner = ';';
      continue;
    }
    if (ch === '&' && input[i + 1] === '&') {
      flush();
      currentJoiner = '&&';
      i++;
      continue;
    }
    cur += ch;
  }
  flush();
  return out;
}

function parsePipeline(input: string): { stages: string[][]; redirect: Redirect | null } {
  const tokens = tokenize(input);
  const stages: string[][] = [];
  let cur: string[] = [];
  let redirect: Redirect | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '|') {
      if (cur.length) stages.push(cur);
      cur = [];
    } else if (t === '>' || t === '>>') {
      if (cur.length) stages.push(cur);
      cur = [];
      redirect = { mode: t as '>' | '>>', target: tokens[i + 1] || '' };
      i++;
    } else {
      cur.push(t);
    }
  }
  if (cur.length) stages.push(cur);
  return { stages, redirect };
}

// ═══════════════════════════════════════════════════════════
// 🧰 UTILIDADES
// ═══════════════════════════════════════════════════════════

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

function octalToPerms(mode: string): string | null {
  if (!/^[0-7]{3}$/.test(mode)) return null;
  const map = ['---', '--x', '-w-', '-wx', 'r--', 'r-x', 'rw-', 'rwx'];
  return mode.split('').map((d) => map[parseInt(d, 10)]).join('');
}

function applyChmod(node: VFSNode, modeArg: string): boolean {
  if (['+x', 'u+x', 'a+x', 'ugo+x'].includes(modeArg)) {
    const base = node.permissions.slice(1);
    node.permissions =
      (node.type === 'directory' ? 'd' : '-') +
      (base[0] === 'r' ? 'r' : '-') + (base[1] === 'w' ? 'w' : '-') + 'x' +
      (base[3] === 'r' ? 'r' : '-') + (base[4] === 'w' ? 'w' : '-') + 'x' +
      (base[6] === 'r' ? 'r' : '-') + (base[7] === 'w' ? 'w' : '-') + 'x';
    return true;
  }
  const perms = octalToPerms(modeArg);
  if (!perms) return false;
  node.permissions = (node.type === 'directory' ? 'd' : '-') + perms;
  return true;
}

function globToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

interface ExecCtx {
  state: TerminalState;
  cwd: string;
  stdin: string[] | null;
}

const LAB_SEARCH_ROOTS = [
  '/home/estudiante',
  '/home/estudiante/documentos',
  '/var/log',
  '/tmp',
  '/etc',
];

function resolveLabPath(vfs: VFSNode, cwd: string, path: string): { node: VFSNode | null; fullPath: string } {
  const primary = resolvePath(vfs, cwd, path);
  if (primary.node) return primary;
  if (path.startsWith('/') || path.startsWith('~')) return primary;
  for (const root of LAB_SEARCH_ROOTS) {
    if (root === cwd) continue;
    const alt = resolvePath(vfs, root, path);
    if (alt.node) return alt;
  }
  return primary;
}

function deleteAtPath(vfs: VFSNode, fullPath: string): boolean {
  const parentPath = fullPath.split('/').slice(0, -1).join('/') || '/';
  const name = fullPath.split('/').pop()!;
  const parent = findNode(vfs, parentPath);
  if (!parent?.children) return false;
  return parent.children.delete(name);
}

type StageResult = { lines: TerminalLine[]; newCwd?: string; error?: boolean; exitCode?: number };

// ═══════════════════════════════════════════════════════════
// ⚙️ EJECUTOR DE UNA ETAPA (comando individual)
// ═══════════════════════════════════════════════════════════

function execStage(args: string[], ctx: ExecCtx): StageResult {
  const { state, cwd } = ctx;
  const vfs = state.vfs;
  const stdin = ctx.stdin;
  const cmd = args[0];
  const rest = args.slice(1);
  const out = (content: string, type: TerminalLine['type'] = 'output'): TerminalLine =>
    ({ type, content });
  const err = (content: string, exitCode = 1): StageResult => ({
    lines: [out(content, 'error')],
    error: true,
    exitCode,
  });

  if (!cmd) return { lines: [] };

  // Desenvuelve `sudo` ejecutando el subcomando directamente en el entorno simulado
  if (cmd === 'sudo') {
    const subArgs = rest.filter((a) => !['-u', '-g', '-i', '-s', '-E'].includes(a));
    if (subArgs.length === 0) return err('uso: sudo comando [argumentos...]');
    const sys = execSystemCommand(subArgs, ctx);
    return sys ?? execStage(subArgs, ctx);
  }

  switch (cmd) {
    // ─── help ────────────────────────────────────────
    case 'help':
      return {
        lines: [
          out('╔══════════════════════════════════════════════════════════════╗', 'info'),
          out('║   🐧  UPTA Terminal Lab — Catálogo de Comandos               ║', 'info'),
          out('╠══════════════════════════════════════════════════════════════╣', 'info'),
          out('║  BÁSICO                                                      ║', 'success'),
          out('║  pwd cd ls -la find tree · mkdir touch cp mv rm rmdir ln     ║', 'info'),
          out('║  cat head tail less more stat file · chmod chown             ║', 'info'),
          out('║  whoami id groups hostname echo date clear history           ║', 'info'),
          out('║  INTERMEDIO                                                  ║', 'success'),
          out('║  grep sed awk cut sort uniq wc tee xargs head -n tail -n     ║', 'info'),
          out('║  tar -czvf · gzip gunzip zip unzip · tail -f                 ║', 'info'),
          out('║  systemctl status · ss -tuln · ping · apt · dpkg             ║', 'info'),
          out('║  AVANZADO / SYSADMIN                                         ║', 'success'),
          out('║  useradd usermod chage visudo id getent last who             ║', 'info'),
          out('║  setfacl getfacl · ip ss dig mtr curl nc tcpdump             ║', 'info'),
          out('║  systemctl journalctl dmesg sysctl · lsblk lsof df du dd     ║', 'info'),
          out('║  blkid free top ps --sort=-%mem · crontab                    ║', 'info'),
          out('╚══════════════════════════════════════════════════════════════╝', 'info'),
          out('Operadores:  | tubería   > sobrescribir   >> anexar   &&   ;', 'info'),
          out('Encadenado:  cmd1 && cmd2 (solo si cmd1 sale bien) · cmd1 ; cmd2 (siempre)', 'info'),
          out('Código de salida: 0 = éxito · ≠0 = error (visible en `echo $?`)', 'info'),
          out('Atajo: Ctrl+K abre el buscador global de comandos.', 'info'),
        ],
      };

    case 'clear':
      return { lines: [out('__CLEAR__')] };

    case 'pwd':
      return { lines: [out(cwd)] };

    case 'whoami':
      return { lines: [out('estudiante')] };

    case 'hostname': {
      const hostNode = findNode(vfs, '/etc/hostname');
      return { lines: [out((hostNode?.content || 'upta-terminal-lab').trim())] };
    }

    case 'uptime':
      return { lines: [out(' 11:51:00 up 4 days,  3:51,  2 users,  load average: 0.24, 0.31, 0.28')] };

    case 'date':
      return { lines: [out(new Date().toString())] };

    case 'uname':
      return {
        lines: rest.includes('-a')
          ? [out('Linux upta-terminal-lab 5.15.0-lab #1 SMP x86_64 GNU/Linux')]
          : [out('Linux')],
      };

    case 'echo': {
      const rendered = rest.map((token) => {
        if (token === '$?') return String(state.lastExitCode);
        if (token === '$USER') return 'estudiante';
        if (token === '$HOME') return '/home/estudiante';
        if (token === '$PWD') return cwd;
        return token;
      });
      return { lines: [out(rendered.join(' '))] };
    }

    // ─── ls ──────────────────────────────────────────
    case 'ls': {
      const flags = rest.filter((a) => a.startsWith('-')).join('');
      const targetArg = rest.find((a) => !a.startsWith('-')) || '.';
      const resolved = resolveLabPath(vfs, cwd, targetArg);

      if (!resolved.node) return err(`ls: no se puede acceder a '${targetArg}': No existe el fichero o el directorio`);

      const long = flags.includes('l');
      const human = flags.includes('h');
      const showAll = flags.includes('a') || flags.includes('A');
      const lines: TerminalLine[] = [];

      if (resolved.node.type === 'file') {
        lines.push(out(resolved.node.name));
      } else {
        const rawEntries = [...(resolved.node.children?.entries() || [])]
          .filter(([name]) => showAll || !name.startsWith('.'))
          .sort(([a], [b]) => a.localeCompare(b));

        if (long) {
          let total = 0;
          for (const [, c] of rawEntries) total += Math.ceil(c.size / 1024);
          lines.push(out(`total ${total}`));
          if (flags.includes('a')) {
            lines.push(out(`drwxr-xr-x  2 ${resolved.node.owner.padEnd(8)} ${resolved.node.group.padEnd(8)}     4096 Ene 10 08:00 .`));
            lines.push(out(`drwxr-xr-x  4 root     root         4096 Ene 10 08:00 ..`));
          }
        }
        for (const [name, child] of rawEntries) {
          if (long) {
            const size = human ? humanSize(child.size).padStart(6) : String(child.size).padStart(8);
            const date = 'Ene 10 08:00';
            lines.push(out(`${child.permissions}  1 ${child.owner.padEnd(8)} ${child.group.padEnd(8)} ${size} ${date} ${name}${child.type === 'directory' ? '/' : ''}`));
          } else {
            lines.push(out(`${name}${child.type === 'directory' ? '/' : ''}`));
          }
        }
      }
      return { lines };
    }

    // ─── cd ──────────────────────────────────────────
    case 'cd': {
      const target = rest[0] || '~';
      if (target === '~') return { lines: [], newCwd: '/home/estudiante' };
      const resolved = resolvePath(vfs, cwd, target);
      if (!resolved.node || resolved.node.type !== 'directory') {
        return err(`cd: ${target}: No existe el fichero o el directorio`);
      }
      return { lines: [], newCwd: resolved.fullPath };
    }

    // ─── cat ─────────────────────────────────────────
    case 'cat': {
      if (stdin && rest.length === 0) return { lines: stdin.map((l) => out(l)) };
      if (rest.length === 0) return err('cat: falta operando de fichero');
      const lines: TerminalLine[] = [];
      let hadError = false;
      for (const f of rest) {
        if (f.startsWith('-')) continue;
        const resolved = resolveLabPath(vfs, cwd, f);
        if (!resolved.node || resolved.node.type !== 'file') {
          lines.push(out(`cat: ${f}: No existe el fichero o el directorio`, 'error'));
          hadError = true;
        } else {
          (resolved.node.content || '').split('\n').forEach((l) => lines.push(out(l)));
        }
      }
      return { lines, error: hadError };
    }

    // ─── head / tail ────────────────────────────────
    case 'head':
    case 'tail': {
      let n = 10;
      const fileArgs: string[] = [];
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (a === '-n' && rest[i + 1]) { n = parseInt(rest[i + 1], 10) || 10; i++; }
        else if (/^-\d+$/.test(a)) { n = parseInt(a.slice(1), 10) || 10; }
        else if (!a.startsWith('-')) { fileArgs.push(a); }
      }

      let sourceLines: string[] | null = stdin;
      if (fileArgs.length > 0) {
        const resolved = resolveLabPath(vfs, cwd, fileArgs[0]);
        if (!resolved.node || resolved.node.type !== 'file') {
          return err(`${cmd}: no se puede abrir '${fileArgs[0]}' para lectura: No existe el fichero o el directorio`);
        }
        sourceLines = (resolved.node.content || '').split('\n');
      }
      if (!sourceLines) return err(`${cmd}: falta operando`);
      const sliced = cmd === 'head' ? sourceLines.slice(0, n) : sourceLines.slice(-n);
      return { lines: sliced.map((l) => out(l)) };
    }

    // ─── grep ────────────────────────────────────────
    case 'grep': {
      const invert = rest.includes('-v');
      const countOnly = rest.includes('-c');
      const caseInsensitive = rest.includes('-i');
      const lineNumbers = rest.includes('-n');
      const recursive = rest.includes('-r') || rest.includes('-R');
      const extended = rest.includes('-E');
      const positional = rest.filter((a) => !a.startsWith('-'));
      const pattern = positional[0];
      if (!pattern) return err('grep: falta patrón de búsqueda');

      const regex = extended ? new RegExp(pattern, caseInsensitive ? 'i' : '') : null;
      const needle = caseInsensitive ? pattern.toLowerCase() : pattern;
      const matches = (l: string): boolean => {
        if (regex) return regex.test(l);
        const hay = caseInsensitive ? l.toLowerCase() : l;
        return hay.includes(needle);
      };

      if (recursive) {
        const baseArg = positional[1] || '.';
        const baseResolved = resolvePath(vfs, cwd, baseArg);
        if (!baseResolved.node) return err(`grep: ${baseArg}: No existe el fichero o el directorio`);
        const hits: string[] = [];
        let counter = 0;
        const walk = (node: VFSNode, full: string) => {
          if (node.type === 'file') {
            (node.content || '').split('\n').forEach((l, idx) => {
              const isHit = matches(l) !== invert;
              if (isHit) {
                counter += 1;
                if (!countOnly) hits.push(`${full}:${lineNumbers ? `${idx + 1}:` : ''}${l}`);
              }
            });
          } else if (node.children) {
            for (const [name, child] of node.children) walk(child, `${full}/${name}`.replace(/\/+/g, '/'));
          }
        };
        walk(baseResolved.node, baseResolved.fullPath);
        if (countOnly) return { lines: [out(String(counter))] };
        return { lines: hits.map((l) => out(l)) };
      }

      let sourceLines: string[] | null = stdin;
      const fileArg = positional[1];
      if (fileArg) {
        const resolved = resolveLabPath(vfs, cwd, fileArg);
        if (!resolved.node || resolved.node.type !== 'file') {
          return err(`grep: ${fileArg}: No existe el fichero o el directorio`);
        }
        sourceLines = (resolved.node.content || '').split('\n');
      }
      if (!sourceLines) return err('grep: (standard input) no disponible');

      const indexed = sourceLines
        .map((l, i) => ({ l, i }))
        .filter(({ l }) => matches(l) !== invert);

      if (countOnly) return { lines: [out(String(indexed.length))] };
      const lines = indexed.map(({ l, i }) =>
        out(lineNumbers ? `${i + 1}:${l}` : l, l.includes('ERROR') || l.includes('FAILED') ? 'error'
          : l.includes('WARNING') || l.includes('CRITICAL') ? 'warning' : 'output'),
      );
      return { lines };
    }

    // ─── sed ─────────────────────────────────────────
    case 'sed': {
      const inPlace = rest.includes('-i');
      const suppress = rest.includes('-n');
      const eIdx = rest.indexOf('-e');
      const positional = rest.filter((a, i) => {
        if (a.startsWith('-')) return false;
        if (i === eIdx + 1) return false;
        return true;
      });
      const script = eIdx >= 0 ? rest[eIdx + 1] : positional.shift();
      if (!script) return err('sed: falta el script de edición');
      const fileArgs = positional;

      const applyScript = (line: string): string => {
        const sMatch = script.match(/^s([/|#])(.*)\1(.*)\1([gi]*)$/);
        if (sMatch) {
          const pattern = sMatch[2];
          const replacement = sMatch[3];
          const global = sMatch[4].includes('g');
          const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(escaped, global ? 'g' : '');
          return line.replace(re, replacement);
        }
        return line;
      };
      const printOnly = suppress ? script.match(/^\/(.*)\/p$/) : null;

      const render = (lines: string[]): string[] => {
        if (printOnly) {
          const needle = printOnly[1];
          return lines.filter((l) => l.includes(needle));
        }
        const processed = lines.map(applyScript);
        return suppress ? [] : processed;
      };

      if (fileArgs.length === 0) {
        const src = stdin || [];
        return { lines: render(src).map((l) => out(l)) };
      }
      const allLines: TerminalLine[] = [];
      for (const f of fileArgs) {
        const resolved = resolveLabPath(vfs, cwd, f);
        if (!resolved.node || resolved.node.type !== 'file') {
          allLines.push(out(`sed: no se puede leer '${f}': No existe el fichero o el directorio`, 'error'));
          continue;
        }
        const original = (resolved.node.content || '').split('\n');
        if (inPlace) {
          const processed = printOnly ? original.filter((l) => l.includes(printOnly[1])) : original.map(applyScript);
          resolved.node.content = processed.join('\n');
          resolved.node.size = resolved.node.content.length;
          resolved.node.modified = new Date();
          resolved.node.userCreated = true;
        } else {
          for (const l of render(original)) allLines.push(out(l));
        }
      }
      return { lines: allLines };
    }

    // ─── awk ─────────────────────────────────────────
    case 'awk': {
      let delimiter = /\s+/;
      let program = '';
      const fileArgs: string[] = [];
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (a === '-F' && rest[i + 1] !== undefined) {
          delimiter = new RegExp(rest[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          i++;
        } else if (a.startsWith('-F') && a.length > 2) {
          delimiter = new RegExp(a.slice(2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        } else if (!program && !a.startsWith('-')) {
          program = a;
        } else if (!a.startsWith('-')) {
          fileArgs.push(a);
        }
      }
      if (!program) return err('awk: falta el programa');

      let sourceLines: string[] | null = stdin;
      if (fileArgs.length > 0) {
        const resolved = resolveLabPath(vfs, cwd, fileArgs[0]);
        if (!resolved.node || resolved.node.type !== 'file') {
          return err(`awk: no se puede abrir '${fileArgs[0]}': No existe el fichero o el directorio`);
        }
        sourceLines = (resolved.node.content || '').split('\n');
      }
      if (!sourceLines) return err('awk: (standard input) no disponible');

      const endMatch = program.match(/END\s*\{([^}]*)\}\s*$/);
      const endBlock = endMatch ? endMatch[1] : null;
      const mainPart = endMatch ? program.slice(0, endMatch.index).trim() : program.trim();
      const condMatch = mainPart.match(/^(NR\s*>\s*\d+)\s*/);
      const minNr = condMatch ? parseInt(condMatch[1].replace(/\D+/g, ''), 10) : 0;
      const blockMatch = mainPart.match(/\{([^}]*)\}/);
      const block = blockMatch ? blockMatch[1] : mainPart;

      const fieldValue = (fields: string[], expr: string): string => {
        const e = expr.trim();
        if (e === '$0') return fields.join(' ');
        if (e === 'NF') return String(fields.length);
        if (e === 'NR') return '';
        const nf = e.match(/^\$NF$/);
        if (nf) return fields[fields.length - 1] ?? '';
        const idx = e.match(/^\$(\d+)$/);
        if (idx) return fields[parseInt(idx[1], 10) - 1] ?? '';
        const nfIdx = e.match(/^\$\(NF\s*-\s*(\d+)\)$/);
        if (nfIdx) return fields[fields.length - 1 - parseInt(nfIdx[1], 10)] ?? '';
        return e.replace(/^["']|["']$/g, '');
      };

      const sumMatch = block.match(/sum\s*\+=\s*\$(\d+|NF)/);
      let sum = 0;
      const printMatch = block.match(/print\s+(.+)$/);

      const output: string[] = [];
      sourceLines.forEach((raw, i) => {
        const fields = raw.split(delimiter).filter((f, idx) => f.length > 0 || idx === 0);
        if (i + 1 <= minNr) return;
        if (sumMatch) {
          const token = fieldValue(fields, sumMatch[0].split('+=')[1].trim());
          const num = parseFloat(token);
          if (!Number.isNaN(num)) sum += num;
          return;
        }
        if (printMatch) {
          const parts = printMatch[1].split(',').map((p) => fieldValue(fields, p));
          output.push(parts.join(' '));
        } else if (block.trim() === '') {
          output.push(raw);
        }
      });

      if (sumMatch || endBlock) {
        if (endBlock) {
          const endPrint = endBlock.match(/print\s+(.+)$/);
          if (endPrint && /sum/.test(endPrint[1])) output.push(String(Number.isInteger(sum) ? sum : sum.toFixed(2)));
          else if (endPrint) output.push(fieldValue([], endPrint[1]));
        } else {
          output.push(String(Number.isInteger(sum) ? sum : sum.toFixed(2)));
        }
      }
      return { lines: output.map((l) => out(l)) };
    }

    // ─── cut ─────────────────────────────────────────
    case 'cut': {
      let delim = '\t';
      let fieldSpec: string | null = null;
      let charSpec: string | null = null;
      const fileArgs: string[] = [];

      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (a === '-d' && rest[i + 1] !== undefined) { delim = rest[i + 1]; i++; }
        else if (a.startsWith('-d') && a.length > 2) delim = a.slice(2);
        else if (a === '-f' && rest[i + 1] !== undefined) { fieldSpec = rest[i + 1]; i++; }
        else if (a.startsWith('-f') && a.length > 2) fieldSpec = a.slice(2);
        else if (a === '-c' && rest[i + 1] !== undefined) { charSpec = rest[i + 1]; i++; }
        else if (a.startsWith('-c') && a.length > 2) charSpec = a.slice(2);
        else if (!a.startsWith('-')) fileArgs.push(a);
      }

      let sourceLines: string[] | null = stdin;
      if (fileArgs.length > 0) {
        const resolved = resolveLabPath(vfs, cwd, fileArgs[0]);
        if (!resolved.node || resolved.node.type !== 'file') {
          return err(`cut: no se puede abrir '${fileArgs[0]}': No existe el fichero o el directorio`);
        }
        sourceLines = (resolved.node.content || '').split('\n');
      }
      if (!sourceLines) return err('cut: falta operando de fichero');

      const expandRanges = (spec: string, max: number): number[] => {
        const picked = new Set<number>();
        for (const part of spec.split(',')) {
          const range = part.split('-');
          const a = parseInt(range[0], 10);
          const b = range.length > 1 && range[1] !== '' ? parseInt(range[1], 10) : a;
          if (Number.isNaN(a)) continue;
          const from = Math.min(a, Number.isNaN(b) ? a : b);
          const to = Number.isNaN(b) ? a : Math.max(a, b);
          for (let n = Math.max(1, from); n <= Math.min(max, to); n++) picked.add(n);
        }
        return [...picked].sort((x, y) => x - y);
      };

      const outLines = sourceLines.map((raw) => {
        if (charSpec) {
          const idxs = expandRanges(charSpec, raw.length);
          return idxs.map((n) => raw[n - 1] ?? '').join('');
        }
        const fields = raw.split(delim);
        const idxs = expandRanges(fieldSpec ?? '1', fields.length);
        return idxs.filter((n) => n <= fields.length).map((n) => fields[n - 1]).join(delim);
      });
      return { lines: outLines.map((l) => out(l)) };
    }

    // ─── wc ──────────────────────────────────────────
    case 'wc': {
      const countLines = rest.includes('-l');
      const countWords = rest.includes('-w');
      const countBytes = rest.includes('-c') || rest.includes('-m');
      const bare = !rest.includes('-l') && !countWords && !countBytes;
      let sourceLines: string[] | null = stdin;
      const fileArg = rest.find((a) => !a.startsWith('-'));
      if (fileArg) {
        const resolved = resolveLabPath(vfs, cwd, fileArg);
        if (!resolved.node || resolved.node.type !== 'file') return err(`wc: ${fileArg}: No existe el fichero`);
        sourceLines = (resolved.node.content || '').split('\n');
      }
      if (!sourceLines) return { lines: [out('0')] };
      const text = sourceLines.join('\n');
      const l = sourceLines.length;
      const w = text.split(/\s+/).filter(Boolean).length;
      const b = text.length;
      if (bare) {
        return { lines: [out(`${String(l).padStart(4)} ${String(w).padStart(5)} ${String(b).padStart(6)}${fileArg ? ' ' + fileArg : ''}`)] };
      }
      const parts: string[] = [];
      if (countLines) parts.push(String(l));
      if (countWords) parts.push(String(w));
      if (countBytes) parts.push(String(b));
      return { lines: [out(parts.length === 1 ? parts[0] : parts.join(' '))] };
    }

    // ─── sort / uniq ────────────────────────────────
    case 'sort': {
      const src = [...(stdin || [])];
      const numeric = rest.includes('-n');
      const reverse = rest.includes('-r');
      const unique = rest.includes('-u');
      const kIdx = rest.findIndex((a) => a === '-k' || a.startsWith('-k'));
      const tIdx = rest.findIndex((a) => a === '-t' || a.startsWith('-t'));
      const readFlagValue = (flagIdx: number, flag: string): string | undefined => {
        if (flagIdx < 0) return undefined;
        const a = rest[flagIdx];
        if (a === flag) return rest[flagIdx + 1];
        return a.slice(flag.length);
      };
      const delim = readFlagValue(tIdx, '-t');
      const keySpec = readFlagValue(kIdx, '-k');
      const keyField = keySpec ? parseInt(keySpec.split('.')[0], 10) : 0;

      const keyOf = (line: string): string | number => {
        if (!keyField) return numeric ? parseFloat(line) || 0 : line.toLowerCase();
        const parts = delim ? line.split(delim) : line.trim().split(/\s+/);
        const field = parts[keyField - 1] ?? '';
        return numeric ? parseFloat(field) || 0 : field.toLowerCase();
      };

      src.sort((a, b) => {
        const ka = keyOf(a); const kb = keyOf(b);
        let cmp = 0;
        if (typeof ka === 'number' && typeof kb === 'number') cmp = ka - kb;
        else cmp = String(ka).localeCompare(String(kb));
        return reverse ? -cmp : cmp;
      });
      let result = src;
      if (unique) result = src.filter((l, i) => i === 0 || l !== src[i - 1]);

      const fileArg = rest.find((a) => !a.startsWith('-') && a !== readFlagValue(kIdx, '-k') && a !== readFlagValue(tIdx, '-t'));
      if (result.length === 0 && fileArg) {
        const resolved = resolveLabPath(vfs, cwd, fileArg);
        if (!resolved.node || resolved.node.type !== 'file') return err(`sort: no se puede leer '${fileArg}'`);
        const fLines = (resolved.node.content || '').split('\n');
        fLines.sort((a, b) => (reverse ? -a.localeCompare(b) : a.localeCompare(b)));
        result = unique ? fLines.filter((l, i) => i === 0 || l !== fLines[i - 1]) : fLines;
      }
      return { lines: result.map((l) => out(l)) };
    }
    case 'uniq': {
      const src = stdin || [];
      const withCounts = rest.includes('-c');
      const onlyDupes = rest.includes('-d');
      const onlyUniques = rest.includes('-u');
      const outLines: string[] = [];
      for (let i = 0; i < src.length;) {
        let j = i;
        while (j < src.length && src[j] === src[i]) j++;
        const count = j - i;
        if (onlyDupes && count < 2) { i = j; continue; }
        if (onlyUniques && count >= 2) { i = j; continue; }
        outLines.push(withCounts ? `${String(count).padStart(7)} ${src[i]}` : src[i]);
        i = j;
      }
      return { lines: outLines.map((l) => out(l)) };
    }

    // ─── tee ─────────────────────────────────────────
    case 'tee': {
      const append = rest.includes('-a');
      const files = rest.filter((a) => !a.startsWith('-'));
      const src = stdin || [];
      const text = src.join('\n');
      for (const f of files) {
        const parentPath = f.includes('/') ? f.split('/').slice(0, -1).join('/') || '/' : '.';
        const name = f.split('/').pop()!;
        const parent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
        if (!parent || parent.type !== 'directory') {
          return err(`tee: no se puede escribir '${f}': No existe el fichero o el directorio`);
        }
        const existing = parent.children!.get(name);
        if (append && existing && existing.type === 'file') {
          existing.content = (existing.content || '') + (existing.content ? '\n' : '') + text;
          existing.size = existing.content.length;
          existing.modified = new Date();
          existing.userCreated = true;
        } else {
          parent.children!.set(name, {
            type: 'file', name, permissions: '-rw-r--r--',
            owner: 'estudiante', group: 'estudiante',
            size: text.length, content: text, modified: new Date(),
            userCreated: true,
          });
        }
      }
      return { lines: src.map((l) => out(l)) };
    }

    // ─── xargs ───────────────────────────────────────
    case 'xargs': {
      if (!stdin) return err('xargs: (standard input) no disponible');
      const tokens = stdin.join(' ').split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return { lines: [] };
      const subArgs = [...(rest.length ? rest : ['echo']), ...tokens];
      const sys = execSystemCommand(subArgs, ctx);
      const result = sys ?? execStage(subArgs, ctx);
      return { lines: result.lines, error: result.error };
    }

    // ─── gzip / gunzip ───────────────────────────────
    case 'gzip':
    case 'gunzip': {
      const keep = rest.includes('-k');
      const targets = rest.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) {
        if (stdin) return { lines: [out(`[${stdin.join('\n').length} bytes comprimidos]`)] };
        return err(`${cmd}: falta operando de fichero`);
      }
      for (const target of targets) {
        const resolved = resolveLabPath(vfs, cwd, target);
        if (!resolved.node || resolved.node.type !== 'file') {
          return err(`${cmd}: ${target}: No existe el fichero o el directorio`);
        }
        const parentPath = target.includes('/') ? target.split('/').slice(0, -1).join('/') || '.' : '.';
        const name = target.split('/').pop()!;
        const parent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
        if (!parent || parent.type !== 'directory') return err(`${cmd}: ruta inválida`);

        if (cmd === 'gzip') {
          const gzName = name.endsWith('.gz') ? name : `${name}.gz`;
          parent.children!.set(gzName, {
            type: 'file', name: gzName, permissions: '-rw-r--r--',
            owner: 'estudiante', group: 'estudiante',
            size: Math.max(20, Math.floor(resolved.node.size / 3)),
            content: `[gzip compressed]\n${resolved.node.content || ''}`,
            modified: new Date(), userCreated: true,
          });
          if (!keep && !name.endsWith('.gz')) parent.children!.delete(name);
        } else {
          if (!name.endsWith('.gz')) return err(`gunzip: ${target}: no termina en .gz`);
          const plain = name.slice(0, -3);
          const original = (resolved.node.content || '').replace(/^\[gzip compressed\]\n/, '');
          parent.children!.set(plain, {
            type: 'file', name: plain, permissions: '-rw-r--r--',
            owner: 'estudiante', group: 'estudiante', size: original.length,
            content: original, modified: new Date(), userCreated: true,
          });
          if (!keep) parent.children!.delete(name);
        }
      }
      return { lines: [] };
    }

    // ─── zip / unzip ─────────────────────────────────
    case 'zip': {
      const targets = rest.filter((a) => !a.startsWith('-'));
      const recursive = rest.includes('-r');
      const archive = targets[0];
      const sources = targets.slice(1);
      if (!archive || sources.length === 0) return err('zip: falta nombre de archivo o ficheros a comprimir');

      const manifest: { path: string; content: string; permissions: string; owner: string; group: string }[] = [];
      const walk = (node: VFSNode, p: string) => {
        if (node.type === 'file') {
          manifest.push({ path: p, content: node.content || '', permissions: node.permissions, owner: node.owner, group: node.group });
        } else if (node.children) {
          for (const [name, child] of node.children) walk(child, `${p}/${name}`.replace(/^\.\//, ''));
        }
      };
      for (const src of sources) {
        const resolved = resolveLabPath(vfs, cwd, src);
        if (!resolved.node) return err(`zip: ${src}: No existe el fichero o el directorio`);
        walk(resolved.node, src.replace(/\/+$/, ''));
      }

      const parentPath = archive.includes('/') ? archive.split('/').slice(0, -1).join('/') || '/' : '.';
      const archiveName = archive.split('/').pop()!;
      const parent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
      if (!parent || parent.type !== 'directory') return err(`zip: no se puede crear '${archive}'`);

      const archiveContent = 'ZIP1\n' + JSON.stringify(manifest);
      parent.children!.set(archiveName, {
        type: 'file', name: archiveName, permissions: '-rw-r--r--',
        owner: 'estudiante', group: 'estudiante',
        size: archiveContent.length, content: archiveContent,
        modified: new Date(), userCreated: true,
      });
      return { lines: (recursive ? manifest.map((m) => `adding: ${m.path} (deflated)`) : manifest.map((m) => `adding: ${m.path}`)).map((l) => out(l)) };
    }
    case 'unzip': {
      const listOnly = rest.includes('-l');
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('unzip: falta operando de archivo');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node || resolved.node.type !== 'file') {
        return err(`unzip: cannot find or open ${target}, file is required`);
      }
      const raw = resolved.node.content || '';
      if (!raw.startsWith('ZIP1\n')) {
        return err(`unzip: cannot find zipfile directory in ${target} or invalid archive`);
      }
      let manifest: { path: string; content: string; permissions: string; owner: string; group: string }[] = [];
      try { manifest = JSON.parse(raw.slice(5)); } catch {
        return err('unzip: corrupt archive');
      }
      if (listOnly) {
        const total = manifest.reduce((a, m) => a + m.content.length, 0);
        return {
          lines: [
            out('Archive:  ' + target),
            out('  Length      Date    Time    Name'),
            out('---------  ---------- -----   ----'),
            ...manifest.map((m) => out(`${String(m.content.length).padStart(9)}  2026-12-04 08:00   ${m.path}`)),
            out('---------                     -------'),
            out(`${String(total).padStart(9)}                     ${manifest.length} files`),
          ],
        };
      }
      for (const m of manifest) {
        const p = m.path.replace(/\/+$/, '');
        const segs = p.split('/').filter(Boolean);
        const fileName = segs.pop()!;
        let node: VFSNode = vfs;
        for (const seg of segs) {
          if (seg === '.') continue;
          const next = node.children!.get(seg);
          if (next && next.type === 'directory') node = next;
          else {
            const created: VFSNode = {
              type: 'directory', name: seg, permissions: 'drwxr-xr-x',
              owner: 'estudiante', group: 'estudiante', size: 4096,
              children: new Map(), modified: new Date(), userCreated: true,
            };
            node.children!.set(seg, created);
            node = created;
          }
        }
        node.children!.set(fileName, {
          type: 'file', name: fileName, permissions: m.permissions,
          owner: m.owner, group: m.group, size: m.content.length,
          content: m.content, modified: new Date(), userCreated: true,
        });
      }
      return { lines: manifest.map((m) => out(`  inflating: ${m.path}`)) };
    }

    // ─── find ────────────────────────────────────────
    case 'find': {
      const pathArg = rest.find((a) => !a.startsWith('-')) || '.';
      const nameIdx = rest.indexOf('-name');
      const pattern = nameIdx >= 0 ? rest[nameIdx + 1] : null;

      const resolved = resolvePath(vfs, cwd, pathArg);
      if (!resolved.node) return err(`find: '${pathArg}': No existe el fichero o el directorio`);

      const regex = pattern ? globToRegex(pattern) : null;
      const results: string[] = [];
      const walk = (node: VFSNode, path: string) => {
        const full = path === '/' ? `/${node.name}` : `${path}/${node.name}`;
        if (!regex || regex.test(node.name)) results.push(full);
        if (node.type === 'directory' && node.children) {
          for (const [, child] of node.children) walk(child, full);
        }
      };
      if (resolved.node.type === 'directory') {
        results.push(resolved.fullPath);
        for (const [, child] of resolved.node.children || []) walk(child, resolved.fullPath);
      } else {
        walk(resolved.node, resolved.fullPath.split('/').slice(0, -1).join('/') || '/');
      }
      return { lines: results.map((r) => out(r)) };
    }

    // ─── mkdir ───────────────────────────────────────
    case 'mkdir': {
      const recursive = rest.includes('-p');
      const targets = rest.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) return err('mkdir: falta operando');

      for (const rawTarget of targets) {
        const target = rawTarget === '~'
          ? '/home/estudiante'
          : rawTarget.startsWith('~/')
            ? `/home/estudiante/${rawTarget.slice(2)}`
            : rawTarget;

        if (recursive) {
          const segments = target.split('/').filter((segment) => segment && segment !== '.');
          let curNode: VFSNode | undefined = target.startsWith('/')
            ? vfs
            : findNode(vfs, cwd) || undefined;

          for (const seg of segments) {
            if (seg === '..') {
              return err(`mkdir: la ruta '${rawTarget}' no puede contener '..' con -p en este laboratorio`);
            }
            if (!curNode || curNode.type !== 'directory') {
              return err(`mkdir: no se puede crear el directorio '${rawTarget}': No existe el fichero o el directorio`);
            }
            let next = curNode.children!.get(seg);
            if (!next) {
              next = {
                type: 'directory', name: seg, permissions: 'drwxr-xr-x',
                owner: 'estudiante', group: 'estudiante', size: 4096,
                children: new Map(), modified: new Date(), userCreated: true,
              };
              curNode.children!.set(seg, next);
            }
            if (next.type !== 'directory') {
              return err(`mkdir: no se puede crear el directorio '${rawTarget}': No es un directorio`);
            }
            curNode = next;
          }
        } else {
          const parentPath = target.includes('/') ? target.split('/').slice(0, -1).join('/') || '.' : '.';
          const dirName = target.split('/').pop()!;
          const parent = parentPath === '.' ? findNode(vfs, cwd) : resolvePath(vfs, cwd, parentPath).node;
          if (!parent || parent.type !== 'directory') {
            return err(`mkdir: no se puede crear el directorio '${rawTarget}': No existe el fichero o el directorio`);
          }
          if (parent.children!.has(dirName)) {
            return err(`mkdir: no se puede crear el directorio '${rawTarget}': El fichero ya existe`);
          }
          parent.children!.set(dirName, {
            type: 'directory', name: dirName, permissions: 'drwxr-xr-x',
            owner: 'estudiante', group: 'estudiante', size: 4096,
            children: new Map(), modified: new Date(), userCreated: true,
          });
        }
      }
      return { lines: [] };
    }

    // ─── touch ───────────────────────────────────────
    case 'touch': {
      const targets = rest.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) return err('touch: falta operando');
      for (const target of targets) {
        const parentPath = target.includes('/') ? target.split('/').slice(0, -1).join('/') || '.' : '.';
        const fileName = target.split('/').pop()!;
        const parent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
        if (!parent || parent.type !== 'directory') {
          return err(`touch: no se puede efectuar 'touch' sobre '${target}': No existe el fichero o el directorio`);
        }
        const existingTouch = parent.children!.get(fileName);
        if (existingTouch) {
          existingTouch.modified = new Date();
          existingTouch.userCreated = true;
        } else {
          parent.children!.set(fileName, {
            type: 'file', name: fileName, permissions: '-rw-r--r--',
            owner: 'estudiante', group: 'estudiante', size: 0,
            content: '', modified: new Date(), userCreated: true,
          });
        }
      }
      return { lines: [] };
    }

    // ─── cp ──────────────────────────────────────────
    case 'cp': {
      const files = rest.filter((a) => !a.startsWith('-'));
      if (files.length < 2) return err('cp: falta operando');
      const [srcArg, dstArg] = files;
      const src = resolveLabPath(vfs, cwd, srcArg);
      if (!src.node || src.node.type !== 'file') return err(`cp: no se puede efectuar 'stat' sobre '${srcArg}': No existe el fichero`);

      let dstParent: VFSNode | null;
      let dstName: string;
      const dstResolved = resolveLabPath(vfs, cwd, dstArg);
      if (dstResolved.node && dstResolved.node.type === 'directory') {
        dstParent = dstResolved.node;
        dstName = src.node.name;
      } else {
        const parentPath = dstArg.includes('/') ? dstArg.split('/').slice(0, -1).join('/') || '/' : '.';
        dstParent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
        dstName = dstArg.split('/').pop()!;
      }
      if (!dstParent || dstParent.type !== 'directory') return err(`cp: no se puede crear '${dstArg}'`);

      dstParent.children!.set(dstName, {
        type: 'file', name: dstName, permissions: src.node.permissions,
        owner: 'estudiante', group: 'estudiante', size: src.node.size,
        content: src.node.content, modified: new Date(), userCreated: true,
      });
      return { lines: [] };
    }

    // ─── rm ──────────────────────────────────────────
    case 'rm': {
      const recursive = rest.includes('-r') || rest.includes('-rf') || rest.includes('-fr');
      const files = rest.filter((a) => !a.startsWith('-'));
      if (files.length === 0) return err('rm: falta operando');

      for (const target of files) {
        const resolved = resolveLabPath(vfs, cwd, target);
        if (!resolved.node) {
          return err(`rm: no se puede borrar '${target}': No existe el fichero o el directorio`);
        }
        if (resolved.node.type === 'directory') {
          if (!recursive) return err(`rm: no se puede borrar '${target}': Es un directorio`);
          if (resolved.fullPath === cwd) return err('rm: no se puede borrar el directorio actual');
        }
        deleteAtPath(vfs, resolved.fullPath);
      }
      return { lines: [] };
    }

    // ─── chmod ───────────────────────────────────────
    case 'chmod': {
      const positional = rest.filter((a) => !a.startsWith('-') || a === '+x');
      const modeArg = positional[0];
      const targetArg = positional[1];
      if (!modeArg || !targetArg) return err('chmod: falta operando');
      const resolved = resolveLabPath(vfs, cwd, targetArg);
      if (!resolved.node) return err(`chmod: no se puede acceder a '${targetArg}': No existe el fichero o el directorio`);
      if (!applyChmod(resolved.node, modeArg)) return err(`chmod: modo inválido '${modeArg}'`);
      resolved.node.userCreated = true;
      return { lines: [] };
    }

    // ─── chown ───────────────────────────────────────
    case 'chown': {
      const positional = rest.filter((a) => !a.startsWith('-'));
      const ownerArg = positional[0];
      const targetArg = positional[1];
      if (!ownerArg || !targetArg) return err('chown: falta operando');
      const resolved = resolveLabPath(vfs, cwd, targetArg);
      if (!resolved.node) return err(`chown: no se puede acceder a '${targetArg}': No existe el fichero o el directorio`);
      const [user, group] = ownerArg.split(':');
      if (user) resolved.node.owner = user;
      if (group) resolved.node.group = group;
      resolved.node.userCreated = true;
      return { lines: [] };
    }

    // ─── rmdir ─────────────────────────────────────
    case 'rmdir': {
      const targets = rest.filter((a) => !a.startsWith('-'));
      if (targets.length === 0) return err('rmdir: falta operando');
      for (const target of targets) {
        const resolved = resolveLabPath(vfs, cwd, target);
        if (!resolved.node) return err(`rmdir: '${target}': No existe el fichero o el directorio`);
        if (resolved.node.type !== 'directory') return err(`rmdir: '${target}': No es un directorio`);
        if ((resolved.node.children?.size ?? 0) > 0) {
          return err(`rmdir: '${target}': El directorio no está vacío`);
        }
        deleteAtPath(vfs, resolved.fullPath);
      }
      return { lines: [] };
    }

    // ─── mv ─────────────────────────────────────────
    case 'mv': {
      const files = rest.filter((a) => !a.startsWith('-'));
      if (files.length < 2) return err('mv: faltan operandos');
      const [srcArg, dstArg] = files;
      const src = resolveLabPath(vfs, cwd, srcArg);
      if (!src.node) return err(`mv: no se puede efectuar stat sobre '${srcArg}': No existe`);

      const dstResolved = resolveLabPath(vfs, cwd, dstArg);
      let dstParent: VFSNode | null;
      let dstName: string;
      if (dstResolved.node && dstResolved.node.type === 'directory') {
        dstParent = dstResolved.node;
        dstName = src.node.name;
      } else {
        const parentPath = dstArg.includes('/') ? dstArg.split('/').slice(0, -1).join('/') || '/' : '.';
        dstParent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
        dstName = dstArg.split('/').pop()!;
      }
      if (!dstParent || dstParent.type !== 'directory') return err(`mv: destino '${dstArg}' inválido`);

      const moved: VFSNode = { ...src.node, name: dstName, modified: new Date(), userCreated: true };
      dstParent.children!.set(dstName, moved);
      if (src.fullPath !== cwd) deleteAtPath(vfs, src.fullPath);
      return { lines: [] };
    }

    // ─── ln ─────────────────────────────────────────
    case 'ln': {
      const symbolic = rest.includes('-s');
      const files = rest.filter((a) => !a.startsWith('-'));
      if (files.length < 2) return err('ln: faltan operandos');
      const [targetArg, linkArg] = files;
      const resolved = resolveLabPath(vfs, cwd, targetArg);
      if (!resolved.node) return err(`ln: no se puede acceder a '${targetArg}': No existe`);
      const parentPath = linkArg.includes('/') ? linkArg.split('/').slice(0, -1).join('/') || '.' : '.';
      const linkName = linkArg.split('/').pop()!;
      const parent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
      if (!parent || parent.type !== 'directory') return err(`ln: no se puede crear '${linkArg}'`);
      parent.children!.set(linkName, {
        type: 'file', name: linkName,
        permissions: symbolic ? 'lrwxrwxrwx' : resolved.node.permissions,
        owner: 'estudiante', group: 'estudiante', size: resolved.node.size,
        content: resolved.node.type === 'file' ? resolved.node.content : `[${symbolic ? 'symlink' : 'hard link'} → ${targetArg}]`,
        modified: new Date(), userCreated: true,
      });
      return { lines: [] };
    }

    // ─── tree ───────────────────────────────────────
    case 'tree': {
      const target = rest.find((a) => !a.startsWith('-')) || '.';
      const resolved = resolvePath(vfs, cwd, target);
      if (!resolved.node || resolved.node.type !== 'directory') {
        return err(`tree: [error opening dir] ${target}: No existe`);
      }
      const lines: string[] = [resolved.fullPath];
      let dirCount = 0;
      let fileCount = 0;
      const walk = (node: VFSNode, prefix: string) => {
        const entries = [...(node.children?.entries() || [])].sort(([a], [b]) => a.localeCompare(b));
        entries.forEach(([name, child], i) => {
          const last = i === entries.length - 1;
          const branch = last ? '└── ' : '├── ';
          const isDir = child.type === 'directory';
          if (isDir) dirCount += 1; else fileCount += 1;
          lines.push(`${prefix}${branch}${name}${isDir ? '/' : ''}`);
          if (isDir) walk(child, prefix + (last ? '    ' : '│   '));
        });
      };
      walk(resolved.node, '');
      lines.push('');
      lines.push(`${dirCount} directories, ${fileCount} files`);
      return { lines: lines.map((l) => out(l)) };
    }

    // ─── stat / file ────────────────────────────────
    case 'stat': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('stat: falta operando');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`stat: no se puede efectuar stat sobre '${target}': No existe`);
      const n = resolved.node;
      return {
        lines: [
          out(`  File: ${resolved.fullPath}`),
          out(`  Size: ${n.size}\tBlocks: 8\tIO Block: 4096   ${n.type === 'directory' ? 'directory' : 'regular file'}`),
          out(`Access: (${n.type === 'directory' ? '0755' : '0644'}/${n.permissions})  Uid: (${n.owner === 'root' ? '    0' : ' 1000'}/${n.owner})   Gid: (${n.group === 'root' ? '    0' : ' 1000'}/${n.group})`),
          out(`Modify: ${n.modified.toISOString().replace('T', ' ').slice(0, 19)}.000000000 -0400`),
          out(`Birth:  ${n.modified.toISOString().replace('T', ' ').slice(0, 19)}.000000000 -0400`),
        ],
      };
    }
    case 'file': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('file: falta operando');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`file: cannot open '${target}' (No existe)`);
      const n = resolved.node;
      const kind = n.type === 'directory'
        ? 'directory'
        : (n.content || '').includes('ZIP1') || target.endsWith('.gz') || target.endsWith('.tar.gz')
          ? 'gzip compressed data'
          : (n.permissions.includes('x') ? 'shell script, ASCII text executable' : 'ASCII text');
      return { lines: [out(`${target}: ${kind}`)] };
    }

    // ─── less / more ────────────────────────────────
    case 'less':
    case 'more': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) {
        if (stdin) return { lines: stdin.map((l) => out(l)) };
        return err(`${cmd}: falta operando de fichero`);
      }
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node || resolved.node.type !== 'file') {
        return err(`${cmd}: ${target}: No existe el fichero o el directorio`);
      }
      return { lines: (resolved.node.content || '').split('\n').map((l) => out(l)) };
    }

    // ─── which / whereis ────────────────────────────
    case 'which': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('which: falta operando');
      const found = findNode(vfs, `/usr/bin/${target}`) || findNode(vfs, `/bin/${target}`)
        || ['bash', 'grep', 'awk', 'sed', 'ls', 'cat', 'echo', 'pwd', 'cd', 'python3'].includes(target);
      if (found) return { lines: [out(`/usr/bin/${target}`)] };
      return err(`which: no ${target} in (/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin)`);
    }
    case 'whereis': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('whereis: falta operando');
      return { lines: [out(`${target}: /usr/bin/${target} /usr/share/man/man1/${target}.1.gz`)] };
    }

    // ─── Ejecución de scripts ./ ────────────────────
    default: {
      if (cmd.startsWith('./')) {
        const scriptName = cmd.slice(2);
        const resolved = resolvePath(vfs, cwd, scriptName);
        if (!resolved.node || resolved.node.type !== 'file') {
          return err(`bash: ${cmd}: No existe el fichero o el directorio`, 127);
        }
        if (!resolved.node.permissions.includes('x')) {
          return err(`bash: ${cmd}: Permiso denegado`, 126);
        }
        const scriptLines = (resolved.node.content || '').split('\n');
        const output: TerminalLine[] = [];
        for (const sl of scriptLines) {
          const m = sl.match(/^echo\s+(["']?)(.+)\1$/);
          if (m) output.push(out(m[2]));
        }
        if (scriptName === 'auditoria.sh' && (resolved.node.content || '').includes('#!/bin/bash')) {
          output.push(out('Auditoria Exitosa UPTA', 'success'));
        }
        if (output.length === 0) output.push(out(''));
        return { lines: output };
      }
      return err(`bash: ${cmd}: orden no encontrada`, 127);
    }
  }
}

// ═══════════════════════════════════════════════════════════
// 🖥️ COMANDOS DE SISTEMA (ps, kill, red, systemd, tar, etc.)
// ═══════════════════════════════════════════════════════════

function execSystemCommand(args: string[], ctx: ExecCtx): StageResult | null {
  const { state } = ctx;
  const out = (content: string, type: TerminalLine['type'] = 'output'): TerminalLine =>
    ({ type, content });
  const err = (content: string, exitCode = 1): StageResult => ({
    lines: [out(content, 'error')],
    error: true,
    exitCode,
  });
  const cmd = args[0];

  switch (cmd) {
    case 'ps': {
      type Row = { user: string; pid: number; cpu: number; mem: number; vsz: number; rss: number; tty: string; stat: string; start: string; time: string; command: string };
      const rows: Row[] = [
        { user: 'root', pid: 1, cpu: 0.0, mem: 0.1, vsz: 169408, rss: 11800, tty: '?', stat: 'Ss', start: '08:00', time: '0:02', command: '/sbin/init' },
        { user: 'root', pid: 512, cpu: 0.0, mem: 0.2, vsz: 12344, rss: 5600, tty: '?', stat: 'Ss', start: '08:00', time: '0:00', command: '/usr/sbin/sshd -D' },
        { user: 'root', pid: 412, cpu: 0.0, mem: 1.8, vsz: 1821440, rss: 72400, tty: '?', stat: 'Ss', start: '08:00', time: '0:21', command: '/usr/sbin/mysqld (failed)' },
        { user: 'root', pid: 2, cpu: 0.0, mem: 0.0, vsz: 0, rss: 0, tty: '?', stat: 'S', start: '08:00', time: '0:00', command: '[kthreadd]' },
      ];
      if (state.services.nginx === 'active') {
        rows.push({ user: 'www-data', pid: 870, cpu: 0.1, mem: 0.3, vsz: 55420, rss: 9100, tty: '?', stat: 'S', start: '08:01', time: '0:01', command: 'nginx: worker process' });
      }
      if (!state.killedPids.includes(4092)) {
        rows.push({ user: 'estudiante', pid: 4092, cpu: 85.4, mem: 2.1, vsz: 304112, rss: 42800, tty: 'pts/0', stat: 'R', start: '09:30', time: '12:44', command: 'python script_infinito.py' });
      }
      rows.push({ user: 'estudiante', pid: 5120, cpu: 0.0, mem: 0.1, vsz: 9844, rss: 3500, tty: 'pts/1', stat: 'R+', start: '10:05', time: '0:00', command: 'ps aux' });

      const sortFlag = args.find((a) => a.startsWith('--sort='));
      if (sortFlag) {
        const key = sortFlag.split('=')[1] || '';
        if (key.includes('%mem')) rows.sort((a, b) => b.mem - a.mem);
        else if (key.includes('%cpu')) rows.sort((a, b) => b.cpu - a.cpu);
        else if (key.includes('rss')) rows.sort((a, b) => b.rss - a.rss);
      }

      const header = 'USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND';
      const lines: TerminalLine[] = [out(header)];
      for (const r of rows) {
        lines.push(out(
          `${r.user.padEnd(10)} ${String(r.pid).padStart(5)} ${r.cpu.toFixed(1).padStart(4)} ${r.mem.toFixed(1).padStart(4)} ${String(r.vsz).padStart(7)} ${String(r.rss).padStart(5)} ${r.tty.padEnd(8)} ${r.stat.padEnd(4)} ${r.start.padEnd(5)} ${r.time.padStart(6)} ${r.command}`,
          r.pid === 4092 ? 'warning' : 'output',
        ));
      }
      return { lines };
    }

    case 'kill': {
      const sig = args.includes('-9') || args.includes('-SIGKILL');
      const pid = parseInt(args.find((a) => /^\d+$/.test(a)) || '', 10);
      if (!pid) return err('kill: falta operando de PID');
      if (pid === 4092 && !state.killedPids.includes(4092)) {
        state.killedPids.push(4092);
        return {
          lines: sig
            ? [out('[1]+  Killed                  python script_infinito.py')]
            : [out('')],
        };
      }
      return err(`kill: (${pid}) - No existe ese proceso`);
    }

    // ─── Administración de Usuarios, Grupos y Privilegios ───
    case 'useradd': {
      const getFlag = (flag: string): string | undefined => {
        const i = args.indexOf(flag);
        return i >= 0 ? args[i + 1] : undefined;
      };
      const shell = getFlag('-s') || '/bin/bash';
      const groupsArg = getFlag('-G');
      const uidArg = getFlag('-u');
      const withHome = !args.includes('-M');
      const name = args.filter((a, i) => {
        if (a.startsWith('-')) return false;
        const prev = args[i - 1];
        if (prev && ['-s', '-G', '-u', '-d', '-c'].includes(prev)) return false;
        return true;
      })[0];
      if (!name) return err('useradd: falta nombre de usuario');
      const home = state.vfs.children!.get('home')!;
      if (!home.children!.has(name) && withHome) {
        home.children!.set(name, {
          type: 'directory', name, permissions: 'drwxr-x---',
          owner: name, group: name, size: 4096,
          children: new Map(), modified: new Date(), userCreated: true,
        });
      }
      const uid = uidArg || String(1002 + Math.floor(Math.random() * 2000));
      const passwd = findNode(state.vfs, '/etc/passwd');
      if (passwd && !(passwd.content || '').includes(`${name}:`)) {
        passwd.content = (passwd.content || '') + `\n${name}:x:${uid}:${uid}::/home/${name}:${shell}`;
        passwd.size = passwd.content.length;
      }
      if (groupsArg) {
        const groupFile = findNode(state.vfs, '/etc/group');
        if (groupFile) {
          for (const g of groupsArg.split(',').map((s) => s.trim()).filter(Boolean)) {
            const re = new RegExp(`^${g}:x:(\\d+):(.*)$`, 'm');
            const m = (groupFile.content || '').match(re);
            if (m) {
              const members = m[2] ? `${m[2]},${name}` : name;
              groupFile.content = (groupFile.content || '').replace(re, `${g}:x:${m[1]}:${members}`);
            } else {
              groupFile.content = (groupFile.content || '') + `\n${g}:x:${1006 + Math.floor(Math.random() * 100)}:${name}`;
            }
          }
          groupFile.size = groupFile.content.length;
        }
      }
      return { lines: [] };
    }

    case 'usermod': {
      const targetUser = args.slice(1).filter((a) => !a.startsWith('-')).pop();
      if (!targetUser) return err('usermod: falta nombre de usuario');
      const gIdx = args.findIndex((a) => a === '-aG' || a === '-G');
      if (gIdx >= 0 && args[gIdx + 1]) {
        const groupFile = findNode(state.vfs, '/etc/group');
        if (groupFile) {
          for (const g of args[gIdx + 1].split(',').map((s) => s.trim()).filter(Boolean)) {
            const re = new RegExp(`^${g}:x:(\\d+):(.*)$`, 'm');
            const m = (groupFile.content || '').match(re);
            if (m) {
              const list = m[2] ? m[2].split(',') : [];
              if (!list.includes(targetUser)) list.push(targetUser);
              groupFile.content = (groupFile.content || '').replace(re, `${g}:x:${m[1]}:${list.join(',')}`);
            } else {
              groupFile.content = (groupFile.content || '') + `\n${g}:x:${1010 + Math.floor(Math.random() * 90)}:${targetUser}`;
            }
          }
          groupFile.size = groupFile.content.length;
        }
      }
      return { lines: [] };
    }

    case 'chage': {
      const targetUser = args.slice(1).filter((a) => !a.startsWith('-') && !/^\d+$/.test(a)).pop() || 'estudiante';
      if (args.includes('-l')) {
        return {
          lines: [
            out(`Último cambio de contraseña\t\t\t\t: ene 10, 2026`),
            out(`La contraseña caduca\t\t\t\t\t: abr 10, 2026`),
            out(`Contraseña inactiva\t\t\t\t\t: nunca`),
            out(`La cuenta caduca\t\t\t\t\t: nunca`),
            out(`Número de días mínimo entre cambio de contraseña\t: 0`),
            out(`Número de días máximo entre cambio de contraseña\t: 90`),
            out(`Número de días de aviso antes de que caduque la contraseña\t: 7`),
          ],
        };
      }
      return { lines: [out(`Política de caducidad actualizada para '${targetUser}'.`, 'success')] };
    }

    case 'visudo': {
      const sudoers = findNode(state.vfs, '/etc/sudoers');
      return {
        lines: [
          out('/etc/sudoers: parsed OK (0 syntax errors)', 'success'),
          ...(sudoers?.content || '').split('\n').map((l) => out(l)),
        ],
      };
    }

    case 'id': {
      const target = args[1] || 'estudiante';
      if (target === 'root') {
        return { lines: [out('uid=0(root) gid=0(root) grupos=0(root)')] };
      }
      if (target === 'estudiante') {
        return { lines: [out('uid=1000(estudiante) gid=1000(estudiante) grupos=1000(estudiante),4(adm),27(sudo),33(www-data),1005(auditoria)')] };
      }
      return { lines: [out(`uid=1002(${target}) gid=1002(${target}) grupos=1002(${target})`)] };
    }

    case 'groups': {
      const target = args[1] || 'estudiante';
      return {
        lines: [
          out(target === 'root' ? 'root : root' : `${target} : ${target} adm sudo www-data auditoria`),
        ],
      };
    }

    case 'getent': {
      const db = args[1];
      const key = args[2];
      if (!db) return err('getent: falta nombre de base de datos (passwd|group|hosts)');
      const fileMap: Record<string, string> = {
        passwd: '/etc/passwd',
        group: '/etc/group',
        hosts: '/etc/hosts',
      };
      const targetFile = fileMap[db];
      if (!targetFile) return err(`getent: base de datos '${db}' desconocida`);
      const node = findNode(state.vfs, targetFile);
      const lines = (node?.content || '').split('\n').filter(Boolean);
      if (!key) return { lines: lines.map((l) => out(l)) };
      const matched = lines.filter((l) => l.split(':')[0] === key || l.includes(key));
      if (matched.length === 0) return { lines: [], error: true, exitCode: 2 };
      return { lines: matched.map((l) => out(l)) };
    }

    case 'last':
      return {
        lines: [
          out('estudiante pts/0        192.168.1.50     Fri Dec  4 08:00   still logged in'),
          out('docente_upta pts/1      192.168.1.25     Thu Dec  3 16:12 - 18:05  (01:53)'),
          out('reboot   system boot  5.15.0-lab       Mon Nov 30 08:00   still running'),
          out('wtmp begins Mon Nov 30 08:00:01 2026'),
        ],
      };

    case 'who':
    case 'w':
      return {
        lines: [
          out('estudiante pts/0        2026-12-04 08:00 (192.168.1.50)'),
          out('docente_upta pts/1      2026-12-04 09:15 (192.168.1.25)'),
        ],
      };

    case 'setfacl': {
      const specIdx = args.indexOf('-m');
      const spec = specIdx >= 0 ? args[specIdx + 1] : null;
      const targetArg = args.slice(1).filter((a) => !a.startsWith('-') && a !== spec).pop();
      if (!spec || !targetArg) return err('setfacl: uso: setfacl -m u:usuario:permisos archivo');
      const resolved = resolveLabPath(state.vfs, ctx.cwd, targetArg);
      if (!resolved.node) return err(`setfacl: ${targetArg}: No existe el fichero o el directorio`);
      if (!resolved.node.acl) resolved.node.acl = {};
      const parts = spec.split(':');
      if (parts.length < 3) return err(`setfacl: especificación ACL inválida '${spec}'`);
      resolved.node.acl[`${parts[0]}:${parts[1]}`] = parts[2];
      resolved.node.userCreated = true;
      return { lines: [] };
    }

    case 'getfacl': {
      const targetArg = args.slice(1).find((a) => !a.startsWith('-'));
      if (!targetArg) return err('getfacl: falta operando de fichero');
      const resolved = resolveLabPath(state.vfs, ctx.cwd, targetArg);
      if (!resolved.node) return err(`getfacl: ${targetArg}: No existe el fichero o el directorio`);
      const n = resolved.node;
      const aclLines = Object.entries(n.acl || {}).map(([k, v]) => out(`${k}:${v}`));
      return {
        lines: [
          out(`# file: ${resolved.fullPath}`),
          out(`# owner: ${n.owner}`),
          out(`# group: ${n.group}`),
          out(`user::${n.permissions.slice(1, 4)}`),
          ...aclLines,
          out(`group::${n.permissions.slice(4, 7)}`),
          out(`other::${n.permissions.slice(7, 10)}`),
        ],
      };
    }

    // ─── Redes, Conectividad y Diagnóstico ──────────────────
    case 'ip': {
      const brief = args.includes('-br');
      const sub = args.find((a, i) => i > 0 && !a.startsWith('-'));
      if (sub === 'route' || sub === 'r') {
        return {
          lines: [
            out('default via 192.168.1.1 dev eth0 proto dhcp src 192.168.1.50 metric 100'),
            out('10.0.0.0/8 via 10.0.0.1 dev eth0 proto static metric 50'),
            out('192.168.1.0/24 dev eth0 proto kernel scope link src 192.168.1.50'),
          ],
        };
      }
      if (sub === 'link' || sub === 'l') {
        return {
          lines: [
            out('1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN mode DEFAULT'),
            out('    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00'),
            out('2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP mode DEFAULT'),
            out('    link/ether 08:00:27:4a:9f:01 brd ff:ff:ff:ff:ff:ff'),
          ],
        };
      }
      if (brief) {
        return {
          lines: [
            out('lo               UNKNOWN        127.0.0.1/8 ::1/128'),
            out('eth0             UP             192.168.1.50/24'),
          ],
        };
      }
      return {
        lines: [
          out('1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN'),
          out('    inet 127.0.0.1/8 scope host lo'),
          out('2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP'),
          out('    inet 192.168.1.50/24 brd 192.168.1.255 scope global dynamic eth0'),
        ],
      };
    }
    case 'ifconfig':
      return execSystemCommand(['ip', 'a'], ctx);

    case 'ping': {
      const target = args.find((a) => !a.startsWith('-') && a !== '4') || '192.168.1.1';
      const lines: TerminalLine[] = [out(`PING ${target} (${target}) 56(84) bytes of data.`)];
      for (let i = 1; i <= 4; i++) {
        lines.push(out(`64 bytes from ${target}: icmp_seq=${i} ttl=64 time=0.${20 + i * 7} ms`));
      }
      lines.push(out(''));
      lines.push(out(`--- ${target} ping statistics ---`, 'info'));
      lines.push(out('4 packets transmitted, 4 received, 0% packet loss, time 3004ms', 'success'));
      return { lines };
    }

    case 'dig': {
      const short = args.includes('+short');
      const domain = args.slice(1).find((a) => !a.startsWith('-') && !a.startsWith('+') && !a.startsWith('@') && !['A', 'AAAA', 'MX', 'NS', 'TXT'].includes(a)) || 'upta.edu.ve';
      const qType = args.find((a) => ['A', 'AAAA', 'MX', 'NS', 'TXT'].includes(a)) || 'A';
      const answer = qType === 'MX' ? `10 mail.${domain}.` : '192.168.1.50';
      if (short) return { lines: [out(answer)] };
      return {
        lines: [
          out(`; <<>> DiG 9.18.18 <<>> ${domain} ${qType}`),
          out(';; ANSWER SECTION:'),
          out(`${domain}.\t\t300\tIN\t${qType}\t${answer}`, 'success'),
          out(';; Query time: 12 msec'),
          out(';; SERVER: 8.8.8.8#53(8.8.8.8)'),
        ],
      };
    }

    case 'mtr':
    case 'traceroute': {
      const host = args.slice(1).find((a) => !a.startsWith('-') && !/^\d+$/.test(a)) || '8.8.8.8';
      return {
        lines: [
          out(`Start: 2026-12-04T11:51:00-0400 — HOST: upta-terminal-lab`),
          out(`  1.|-- 192.168.1.1               0.0%    10    0.4   0.5   0.3   0.8   0.1`),
          out(`  2.|-- 10.20.0.1                 0.0%    10    4.2   4.5   3.9   5.1   0.3`),
          out(`  3.|-- ${host.padEnd(24)}  0.0%    10   14.8  15.1  14.2  16.4   0.6`, 'success'),
        ],
      };
    }

    case 'curl': {
      const headOnly = args.includes('-I') || args.includes('--head');
      const url = args.slice(1).find((a) => !a.startsWith('-')) || 'http://localhost';
      if (headOnly) {
        return {
          lines: [
            out('HTTP/1.1 200 OK', 'success'),
            out('Server: nginx/1.24.0 (Ubuntu)'),
            out('Content-Type: text/html; charset=UTF-8'),
            out('Connection: keep-alive'),
          ],
        };
      }
      return {
        lines: [
          out(`<!DOCTYPE html><html><head><title>UPTA Lab (${url})</title></head><body><h1>200 OK</h1></body></html>`),
        ],
      };
    }

    case 'nc': {
      const positional = args.slice(1).filter((a) => !a.startsWith('-'));
      const host = positional[0] || '127.0.0.1';
      const ports = positional.slice(1);
      if (ports.length === 0) return err('nc: falta puerto destino');
      const openPorts = new Set(['22', '25', '53']);
      if (state.services.nginx === 'active') { openPorts.add('80'); openPorts.add('443'); }
      if (state.services.mysql === 'active') openPorts.add('3306');
      const lines: TerminalLine[] = [];
      let anyClosed = false;
      for (const p of ports) {
        if (openPorts.has(p)) {
          lines.push(out(`Connection to ${host} ${p} port [tcp/*] succeeded!`, 'success'));
        } else {
          lines.push(out(`nc: connect to ${host} port ${p} (tcp) failed: Connection refused`, 'error'));
          anyClosed = true;
        }
      }
      return { lines, error: anyClosed };
    }

    case 'tcpdump': {
      const ifaceIdx = args.indexOf('-i');
      const iface = ifaceIdx >= 0 ? args[ifaceIdx + 1] : 'eth0';
      return {
        lines: [
          out(`tcpdump: verbose output suppressed, use -v[v]... for full protocol decode`),
          out(`listening on ${iface}, link-type EN10MB (Ethernet), snapshot length 262144 bytes`),
          out(`11:51:01.102341 IP 192.168.1.50.52341 > 8.8.8.8.53: 41209+ A? upta.edu.ve. (29)`),
          out(`11:51:01.114890 IP 8.8.8.8.53 > 192.168.1.50.52341: 41209 1/0/0 A 192.168.1.50 (45)`),
          out(`2 packets captured`),
        ],
      };
    }

    case 'ss':
    case 'netstat': {
      const summary = args.includes('-s');
      if (summary) {
        return {
          lines: [
            out('Total: 187'),
            out('TCP:   12 (estab 2, closed 1, orphaned 0, synrecv 0, timewait 3)'),
            out('UDP:   4'),
            out('\nTransport Total     IP        IPv6'),
            out('*         187       -         -'),
            out('RAW       1         1         0'),
            out('UDP       4         4         0'),
            out('TCP       12        10        2'),
            out('INET      17        15        2'),
          ],
        };
      }
      const withProcess = args.some((a) => a.includes('p'));
      const lines: TerminalLine[] = [
        out('Netid  State   Recv-Q  Send-Q   Local Address:Port    Peer Address:Port' + (withProcess ? '   Process' : '')),
        out('tcp    LISTEN  0       128      0.0.0.0:22            0.0.0.0:*' + (withProcess ? '        users:(("sshd",pid=512,fd=3))' : '        # sshd')),
      ];
      if (state.services.nginx === 'active') {
        lines.push(out('tcp    LISTEN  0       511      0.0.0.0:80            0.0.0.0:*' + (withProcess ? '        users:(("nginx",pid=870,fd=6))' : '        # nginx')));
        lines.push(out('tcp    LISTEN  0       511         [::]:443           [::]:*' + (withProcess ? '        users:(("nginx",pid=870,fd=7))' : '        # nginx')));
      } else {
        lines.push(out('tcp    CLOSE   0       0        0.0.0.0:80            0.0.0.0:*        # nginx (caído)'));
      }
      if (state.services.mysql === 'active') {
        lines.push(out('tcp    LISTEN  0       70       127.0.0.1:3306        0.0.0.0:*' + (withProcess ? '        users:(("mysqld",pid=412,fd=21))' : '        # mysql')));
      }
      lines.push(out('tcp    LISTEN  0       100      0.0.0.0:25            0.0.0.0:*' + (withProcess ? '        users:(("master",pid=901,fd=13))' : '        # postfix')));
      lines.push(out('udp    UNCONN  0       0        127.0.0.53:53         0.0.0.0:*' + (withProcess ? '        users:(("systemd-resolve",pid=230,fd=12))' : '        # dns')));
      return { lines };
    }

    // ─── Registros, Kernel, Discos y Memoria ────────────────
    case 'journalctl': {
      const nIdx = args.indexOf('-n');
      const limit = nIdx >= 0 ? (parseInt(args[nIdx + 1], 10) || 15) : 15;
      const unitIdx = args.indexOf('-u');
      const unit = unitIdx >= 0 ? args[unitIdx + 1] : null;
      const onlyErr = args.includes('-p') && args.includes('err');
      const syslog = findNode(state.vfs, '/var/log/syslog');
      let entries = (syslog?.content || '').split('\n').filter(Boolean);
      if (unit) entries = entries.filter((l) => l.toLowerCase().includes(unit.toLowerCase()));
      if (onlyErr) entries = entries.filter((l) => /error|failure|killed|out of memory/i.test(l));
      if (entries.length === 0) entries = ['-- No entries --'];
      return { lines: entries.slice(-limit).map((l) => out(l, /error|failure|killed/i.test(l) ? 'error' : 'output')) };
    }

    case 'dmesg': {
      return {
        lines: [
          out('[Fri Dec  4 08:00:01 2026] Linux version 5.15.0-lab (gcc 11.4.0) #1 SMP'),
          out('[Fri Dec  4 08:00:02 2026] DMI: UPTA Virtual Lab Platform/System, BIOS 1.0'),
          out('[Fri Dec  4 08:00:03 2026] ext4-fs (sda1): mounted filesystem with ordered data mode'),
          out('[Fri Dec  4 09:22:18 2026] Out of memory: Killed process 4099 (java) total-vm:1843200kB', 'warning'),
          out('[Fri Dec  4 09:40:28 2026] mysqld[412]: InnoDB buffer pool allocation failure', 'error'),
        ],
      };
    }

    case 'sysctl': {
      const param = args.slice(1).find((a) => !a.startsWith('-'));
      if (!param) {
        return {
          lines: [
            out('net.ipv4.ip_forward = 0'),
            out('vm.swappiness = 60'),
            out('fs.file-max = 1048576'),
          ],
        };
      }
      if (param.includes('=')) return { lines: [out(param, 'success')] };
      return { lines: [out(`${param} = 0`)] };
    }

    case 'lsblk': {
      const withFs = args.includes('-f');
      if (withFs) {
        return {
          lines: [
            out('NAME   FSTYPE FSVER LABEL      UUID                                 FSAVAIL FSUSE% MOUNTPOINTS'),
            out('sda                                                                                '),
            out('├─sda1 ext4   1.0   root-upta  9f31a2c4-81b0-4e21-9b14-1234567890ab   28.4G    39% /'),
            out('└─sda2 swap   1     swap-upta  4c10e8a1-22f9-47c3-a801-abcdef123456                [SWAP]'),
          ],
        };
      }
      return {
        lines: [
          out('NAME   MAJ:MIN RM  SIZE RO TYPE MOUNTPOINTS'),
          out('sda      8:0    0   50G  0 disk '),
          out('├─sda1   8:1    0   48G  0 part /'),
          out('└─sda2   8:2    0    2G  0 part [SWAP]'),
        ],
      };
    }

    case 'lsof': {
      const iIdx = args.indexOf('-i');
      const portArg = iIdx >= 0 ? args[iIdx + 1] : '';
      return {
        lines: [
          out('COMMAND   PID       USER   FD   TYPE DEVICE SIZE/OFF NODE NAME'),
          out('sshd      512       root    3u  IPv4  14210      0t0  TCP *:22 (LISTEN)'),
          ...(portArg.includes('3306') && state.services.mysql !== 'active'
            ? []
            : [out('mysqld    412      mysql   21u  IPv4  18902      0t0  TCP 127.0.0.1:3306 (LISTEN)')]),
        ],
      };
    }

    case 'df':
      return {
        lines: [
          out('S.ficheros     Tipo     Tamaño Usados  Disp Uso% Montado en'),
          out('/dev/sda1      ext4        48G    19G   29G  39% /'),
          out('tmpfs          tmpfs      2.0G   1.2M  2.0G   1% /run'),
        ],
      };

    case 'du': {
      const target = args.slice(1).find((a) => !a.startsWith('-')) || '.';
      return { lines: [out(`24K\t${target}`)] };
    }

    case 'free':
      return {
        lines: [
          out('               total        used        free      shared  buff/cache   available'),
          out('Mem:           3.8Gi       1.4Gi       1.1Gi        32Mi       1.3Gi       2.2Gi'),
          out('Swap:          2.0Gi          0B       2.0Gi'),
        ],
      };

    case 'systemctl': {
      const action = args[1];
      const service = (args[2] || '').replace(/\.service$/, '');
      if (!action) return err('systemctl: falta acción (status|start|stop|restart|reload|enable|disable|is-active|is-enabled|list-units)');

      const known: Record<string, { label: string; port?: number }> = {
        nginx: { label: 'A high performance web server', port: 80 },
        mysql: { label: 'MySQL Community Server', port: 3306 },
        ssh: { label: 'OpenBSD Secure Shell server', port: 22 },
        cron: { label: 'Regular background program processing daemon' },
        postfix: { label: 'Postfix Mail Transport Agent', port: 25 },
        dovecot: { label: 'Dovecot IMAP/POP3 mail server' },
      };

      if (action === 'list-units') {
        const lines: TerminalLine[] = [out('  UNIT                 LOAD   ACTIVE     SUB       DESCRIPTION')];
        for (const [name, meta] of Object.entries(known)) {
          const st = state.services[name as keyof ServiceState];
          const active = st === 'active' ? 'active' : st === 'failed' ? 'failed' : 'inactive';
          lines.push(out(`  ${(name + '.service').padEnd(20)} loaded ${active.padEnd(10)} ${(active === 'active' ? 'running' : 'dead').padEnd(9)} ${meta.label}`,
            active === 'active' ? 'success' : active === 'failed' ? 'error' : 'output'));
        }
        return { lines };
      }

      if (!service) return err('systemctl: falta el servicio');
      const meta = known[service];
      if (!meta) return err(`Failed to ${action} ${service}.service: Unit ${service}.service not found.`);
      const status = state.services[service as keyof ServiceState];

      if (action === 'is-active') {
        return { lines: [out(status === 'active' ? 'active' : status, status === 'active' ? 'success' : 'error')], error: status !== 'active' };
      }
      if (action === 'is-enabled') {
        return { lines: [out(status === 'active' ? 'enabled' : 'disabled', status === 'active' ? 'success' : 'warning')] };
      }

      if (action === 'status') {
        if (status === 'active') {
          return {
            lines: [
              out(`● ${service}.service - ${meta.label}`, 'info'),
              out('     Loaded: loaded (/lib/systemd/system/' + service + '.service; enabled)', 'output'),
              out('     Active: active (running) since Fri 2026-12-04 08:00:00 -04', 'success'),
              out(`   Main PID: ${service === 'mysql' ? 412 : service === 'nginx' ? 870 : 512} (${service})`, 'output'),
              out('      Tasks: 2 (limit: 4915)', 'output'),
              out(service === 'mysql' ? '     Memory: 412.0M' : '     Memory: 9.1M', 'output'),
              out('     CGroup: /system.slice/' + service + '.service', 'output'),
            ],
          };
        }
        if (status === 'failed') {
          const detail = service === 'mysql'
            ? [
              out('● mysql.service - MySQL Community Server', 'info'),
              out('     Loaded: loaded (/lib/systemd/system/mysql.service; disabled)', 'output'),
              out('     Active: failed (Result: exit-code) since Fri 2026-12-04 09:40:29 -04', 'error'),
              out('   Main PID: 412 (code=exited, status=1/FAILURE)', 'error'),
              out('', 'output'),
              out('dic 04 09:40:28 upta-terminal mysqld[412]: [ERROR] [MY-012681] [InnoDB] Cannot allocate memory for the buffer pool (requested 2048MB)', 'error'),
              out('dic 04 09:40:29 upta-terminal systemd[1]: mysql.service: Failed with result exit-code.', 'error'),
            ]
            : [
              out('● nginx.service - A high performance web server', 'info'),
              out('     Loaded: loaded (/lib/systemd/system/nginx.service; disabled)', 'output'),
              out('     Active: failed (Result: exit-code) since Fri 2026-01-10 14:30:00 -04', 'error'),
              out('   Main PID: 870 (code=exited, status=1/FAILURE)', 'error'),
              out('', 'output'),
              out('Ene 10 14:30:00 upta-terminal systemd[1]: nginx.service: Failed with result exit-code.', 'error'),
            ];
          return { lines: detail };
        }
        return {
          lines: [
            out(`● ${service}.service - ${meta.label}`, 'info'),
            out('     Loaded: loaded (/lib/systemd/system/' + service + '.service; static)', 'output'),
            out('     Active: inactive (dead)', 'output'),
          ],
        };
      }

      if (action === 'start' || action === 'restart' || action === 'reload') {
        state.services[service as keyof ServiceState] = 'active';
        return {
          lines: action === 'restart'
            ? [
              out(`Restarting ${service}.service...`, 'output'),
              out(`Active: active (running)`, 'success'),
            ]
            : action === 'reload'
              ? [out(`Reloaded ${service}.service`, 'success')]
              : [out(`Started ${service}.service`, 'success')],
        };
      }
      if (action === 'stop') {
        state.services[service as keyof ServiceState] = 'inactive';
        return { lines: [out(`Stopped ${service}.service`, 'output')] };
      }
      if (action === 'enable') {
        if (args.includes('--now')) state.services[service as keyof ServiceState] = 'active';
        return {
          lines: [
            out('Synchronizing state of ' + service + '.service with SysV service script...', 'output'),
            out(`Created symlink /etc/systemd/system/multi-user.target.wants/${service}.service → /lib/systemd/system/${service}.service.`, 'success'),
          ],
        };
      }
      if (action === 'disable') {
        return { lines: [out(`Removed /etc/systemd/system/multi-user.target.wants/${service}.service.`, 'output')] };
      }
      return err(`Unknown operation ${action}`);
    }

    case 'tar': {
      const flags = args[1] || '';
      const archive = args[2];
      const targets = args.slice(3);
      if (!archive || targets.length === 0) return err('tar: falta nombre de fichero o directorio');

      const listed: string[] = [];
      for (const target of targets) {
        const targetNode = resolvePath(state.vfs, ctx.cwd, target).node;
        if (!targetNode) return err(`tar: ${target}: No se puede efectuar stat: No existe el fichero o el directorio`);

        const walk = (n: VFSNode, p: string) => {
          listed.push(p);
          if (n.type === 'directory' && n.children) {
            for (const [name, child] of n.children) walk(child, `${p}/${name}`);
          }
        };
        walk(targetNode, target.replace(/\/$/, ''));
      }

      const parentPath = archive.includes('/') ? archive.split('/').slice(0, -1).join('/') || '/' : '.';
      const archiveName = archive.split('/').pop()!;
      const parent = parentPath === '.' ? findNode(state.vfs, ctx.cwd) : resolvePath(state.vfs, ctx.cwd, parentPath).node;
      if (parent && parent.type === 'directory') {
        parent.children!.set(archiveName, {
          type: 'file', name: archiveName, permissions: '-rw-r--r--',
          owner: 'estudiante', group: 'estudiante',
          size: 45 * 1024 + Math.floor(Math.random() * 2048),
          content: '[tarball gzip]', modified: new Date(), userCreated: true,
        });
      }

      const verbose = flags.includes('v');
      return { lines: verbose ? listed.map((p) => out(p)) : [] };
    }

    case 'history': {
      return {
        lines: state.commandHistory.map((c, i) =>
          out(`  ${String(i + 1).padStart(4)}  ${c}`)),
      };
    }

    // ═══ GESTOR DE PAQUETES: apt / apt-get ═══════════
    case 'apt':
    case 'apt-get': {
      const pkgs = state.packages;
      const sub = args[1];
      const targets = args.slice(2).filter((a) => !a.startsWith('-'));
      const assumeYes = args.includes('-y') || args.includes('--yes');

      if (!sub) {
        return {
          lines: [
            out('apt 2.7.6 (amd64)', 'info'),
            out('Uso: apt [update|upgrade|install|remove|search|show|list] ...'),
          ],
        };
      }

      switch (sub) {
        case 'update': {
          pkgs.lastUpdate = Date.now();
          const total = Object.keys(pkgs.repo).length;
          return {
            lines: [
              out('Des:1 http://deb.upta.edu.ve/debian stable InRelease [142 kB]'),
              out('Des:2 http://deb.upta.edu.ve/debian stable/main amd64 Packages [8.2 MB]'),
              out('Des:3 http://security.upta.edu.ve/debian stable-security InRelease [48 kB]'),
              out('Descargados 8.390 kB en 2s (4.195 kB/s)'),
              out('Leyendo lista de paquetes... Hecho'),
              out('Creando árbol de dependencias... Hecho'),
              out(`Leyendo la información de estado... Hecho (${total} paquetes)`),
              pkgs.upgradable.length > 0
                ? out(`Se pueden actualizar ${pkgs.upgradable.length} paquetes. Ejecute «apt list --upgradable» para verlos.`, 'warning')
                : out('Todos los paquetes están actualizados.', 'success'),
            ],
          };
        }

        case 'upgrade': {
          if (pkgs.lastUpdate === null) {
            return err('E: No se encontró la lista de paquetes. Ejecute «apt update» primero.');
          }
          if (pkgs.upgradable.length === 0) {
            return {
              lines: [
                out('Leyendo lista de paquetes... Hecho'),
                out('0 actualizados, 0 nuevos se instalarán, 0 para eliminar.', 'success'),
              ],
            };
          }
          const list = [...pkgs.upgradable];
          pkgs.upgradable = [];
          return {
            lines: [
              out('Leyendo lista de paquetes... Hecho'),
              out('Creando árbol de dependencias... Hecho'),
              out('Se actualizarán los siguientes paquetes:', 'info'),
              out(`  ${list.join(' ')}`),
              out(`${list.length} actualizados, 0 nuevos se instalarán, 0 para eliminar.`),
              ...list.map((n) => out(`Desempaquetando ${n} ... Hecho`)),
              ...list.map((n) => out(`Configurando ${n} ... Hecho`)),
              out('✔ Actualización completada correctamente.', 'success'),
            ],
          };
        }

        case 'install': {
          if (targets.length === 0) {
            return err('E: Debe indicar al menos un paquete para instalar.');
          }
          if (pkgs.lastUpdate === null) {
            return err('E: No se pudo localizar el paquete. ¿Olvidó ejecutar «apt update»? ');
          }

          const unknown = targets.filter((t) => !pkgs.repo[t]);
          if (unknown.length > 0) {
            return {
              lines: unknown.map((u) => out(`E: No se ha podido localizar el paquete ${u}`, 'error')),
              error: true,
              exitCode: 1,
            };
          }

          const already = targets.filter((t) => pkgs.installed.has(t));
          const toInstall = targets.filter((t) => !pkgs.installed.has(t));

          if (toInstall.length === 0) {
            return {
              lines: [
                out('Leyendo lista de paquetes... Hecho'),
                ...already.map((a) => out(`${a} ya está en su versión más reciente (${pkgs.repo[a].version}).`)),
                out('0 actualizados, 0 nuevos se instalarán, 0 para eliminar.'),
              ],
            };
          }

          const deps = new Set<string>();
          for (const t of toInstall) {
            for (const d of resolveDependencies(pkgs, t)) deps.add(d);
          }
          const depList = [...deps];
          const allPkgs = [...depList, ...toInstall];
          const totalDownload = allPkgs.reduce((a, n) => a + pkgs.repo[n].size, 0);
          const totalDisk = allPkgs.reduce((a, n) => a + pkgs.repo[n].installedSize, 0);

          const lines: TerminalLine[] = [
            out('Leyendo lista de paquetes... Hecho'),
            out('Creando árbol de dependencias... Hecho'),
            out('Leyendo la información de estado... Hecho'),
          ];
          if (depList.length > 0) {
            lines.push(out('Se instalarán los siguientes paquetes adicionales:', 'info'));
            lines.push(out(`  ${depList.join(' ')}`));
          }
          lines.push(out('Se instalarán los siguientes paquetes NUEVOS:', 'info'));
          lines.push(out(`  ${allPkgs.join(' ')}`));
          lines.push(out(`0 actualizados, ${allPkgs.length} nuevos se instalarán, 0 para eliminar.`));
          lines.push(out(`Se necesita descargar ${formatSize(totalDownload)} de archivos.`));
          lines.push(out(`Se utilizarán ${formatSize(totalDisk)} de espacio de disco adicional.`));

          if (!assumeYes) {
            lines.push(out('¿Desea continuar? [S/n] S', 'warning'));
          }

          allPkgs.forEach((n, i) => {
            const p = pkgs.repo[n];
            lines.push(out(`Des:${i + 1} http://deb.upta.edu.ve/debian stable/${p.section} amd64 ${n} ${p.version} [${formatSize(p.size)}]`));
          });
          lines.push(out(`Descargados ${formatSize(totalDownload)} en 3s`));

          for (const n of allPkgs) {
            const p = pkgs.repo[n];
            lines.push(out(`Seleccionando el paquete ${n} previamente no seleccionado.`));
            lines.push(out(`Desempaquetando ${n} (${p.version}) ...`));
          }
          for (const n of allPkgs) {
            pkgs.installed.add(n);
            pkgs.repo[n].installed = true;
            const binDir = findNode(state.vfs, '/usr/bin')
              || (() => {
                const usr = state.vfs.children!.get('usr')!;
                const bin: VFSNode = {
                  type: 'directory', name: 'bin', permissions: 'drwxr-xr-x',
                  owner: 'root', group: 'root', size: 4096,
                  children: new Map(), modified: new Date(),
                };
                usr.children!.set('bin', bin);
                return bin;
              })();
            for (const b of pkgs.repo[n].binaries) {
              binDir.children!.set(b, {
                type: 'file', name: b, permissions: '-rwxr-xr-x',
                owner: 'root', group: 'root', size: 1024 * 40,
                content: `[binario ELF: ${b}]`, modified: new Date(),
                userCreated: true,
              });
            }
            lines.push(out(`Configurando ${n} (${pkgs.repo[n].version}) ...`));
          }
          lines.push(out(`✔ ${allPkgs.length} paquete(s) instalado(s) correctamente.`, 'success'));
          return { lines };
        }

        case 'remove':
        case 'purge': {
          if (targets.length === 0) {
            return err('E: Debe indicar al menos un paquete para eliminar.');
          }
          const notInstalled = targets.filter((t) => !pkgs.installed.has(t));
          if (notInstalled.length === targets.length) {
            return {
              lines: notInstalled.map((n) =>
                out(`El paquete «${n}» no está instalado, no se eliminará`, 'warning')),
            };
          }

          const lines: TerminalLine[] = [
            out('Leyendo lista de paquetes... Hecho'),
            out('Creando árbol de dependencias... Hecho'),
          ];
          const removed: string[] = [];
          for (const t of targets) {
            if (!pkgs.installed.has(t)) continue;
            const revDeps = findReverseDeps(pkgs, t).filter((r) => !targets.includes(r));
            if (revDeps.length > 0) {
              lines.push(out(`E: El paquete «${t}» es requerido por: ${revDeps.join(', ')}`, 'error'));
              return { lines, error: true, exitCode: 1 };
            }
            removed.push(t);
          }

          lines.push(out('Se ELIMINARÁN los siguientes paquetes:', 'warning'));
          lines.push(out(`  ${removed.join(' ')}`));
          const freed = removed.reduce((a, n) => a + pkgs.repo[n].installedSize, 0);
          lines.push(out(`0 actualizados, 0 nuevos se instalarán, ${removed.length} para eliminar.`));
          lines.push(out(`Se liberarán ${formatSize(freed)} de espacio de disco.`));

          for (const n of removed) {
            pkgs.installed.delete(n);
            pkgs.repo[n].installed = false;
            const binDir = findNode(state.vfs, '/usr/bin');
            if (binDir?.children) {
              for (const b of pkgs.repo[n].binaries) binDir.children.delete(b);
            }
            lines.push(out(`Desinstalando ${n} (${pkgs.repo[n].version}) ...`));
            if (sub === 'purge') {
              lines.push(out(`Purgando ficheros de configuración de ${n} ...`));
            }
          }
          lines.push(out(`✔ ${removed.length} paquete(s) eliminado(s).`, 'success'));
          return { lines };
        }

        case 'search': {
          const q = targets[0];
          if (!q) return err('E: Debe indicar un término de búsqueda.');
          const found = searchPackages(pkgs, q);
          if (found.length === 0) {
            return { lines: [out(`No se encontraron paquetes que coincidan con «${q}».`, 'warning')] };
          }
          const lines: TerminalLine[] = [out('Ordenando... Hecho'), out('Buscando en pantalla completa... Hecho'), out('')];
          for (const p of found) {
            lines.push(out(`${p.name}/stable ${p.version} amd64${pkgs.installed.has(p.name) ? ' [instalado]' : ''}`,
              pkgs.installed.has(p.name) ? 'success' : 'info'));
            lines.push(out(`  ${p.description}`));
            lines.push(out(''));
          }
          return { lines };
        }

        case 'show': {
          const name = targets[0];
          if (!name) return err('E: Debe indicar un paquete.');
          const p = pkgs.repo[name];
          if (!p) return err(`E: No se ha podido localizar el paquete ${name}`);
          return {
            lines: [
              out(`Package: ${p.name}`, 'info'),
              out(`Version: ${p.version}`),
              out(`Priority: optional`),
              out(`Section: ${p.section}`),
              out(`Installed-Size: ${formatSize(p.installedSize)}`),
              out(`Download-Size: ${formatSize(p.size)}`),
              out(`Depends: ${p.depends.length ? p.depends.join(', ') : '(ninguna)'}`),
              out(`Status: ${pkgs.installed.has(p.name) ? 'instalado' : 'no instalado'}`,
                pkgs.installed.has(p.name) ? 'success' : 'output'),
              out(`Description: ${p.description}`),
            ],
          };
        }

        case 'list': {
          const onlyUpgradable = args.includes('--upgradable');
          const onlyInstalled = args.includes('--installed');
          let list = Object.values(pkgs.repo);
          if (onlyUpgradable) list = list.filter((p) => pkgs.upgradable.includes(p.name));
          else if (onlyInstalled) list = list.filter((p) => pkgs.installed.has(p.name));

          const lines: TerminalLine[] = [out('Listando... Hecho')];
          for (const p of list.sort((a, b) => a.name.localeCompare(b.name))) {
            const inst = pkgs.installed.has(p.name);
            lines.push(out(
              `${p.name}/stable ${p.version} amd64${inst ? ' [instalado]' : ''}${onlyUpgradable ? ' [actualizable]' : ''}`,
              inst ? 'success' : 'output',
            ));
          }
          if (list.length === 0) lines.push(out('(sin resultados)', 'warning'));
          return { lines };
        }

        default:
          return err(`E: Operación «${sub}» no válida para apt.`);
      }
    }

    // ═══ dpkg ════════════════════════════════════════
    case 'dpkg': {
      const pkgs = state.packages;
      if (args.includes('-l') || args.includes('--list')) {
        const lines: TerminalLine[] = [
          out('Deseado=desconocido(U)/Instalar(I)/Eliminar(R)/Purgar(P)'),
          out('| Estado=No/Inst/Config/Desempaquetado/medio-conF/medio-Inst'),
          out('||/ Nombre               Versión          Arquitectura Descripción'),
          out('+++-====================-================-============-==============================='),
        ];
        for (const name of [...pkgs.installed].sort()) {
          const p = pkgs.repo[name];
          if (!p) continue;
          lines.push(out(`ii  ${p.name.padEnd(20)} ${p.version.padEnd(16)} amd64        ${p.description.slice(0, 31)}`));
        }
        lines.push(out(`\n${pkgs.installed.size} paquetes instalados.`, 'info'));
        return { lines };
      }

      const sIdx = args.findIndex((a) => a === '-s' || a === '--status');
      if (sIdx >= 0) {
        const name = args[sIdx + 1];
        const p = name ? pkgs.repo[name] : null;
        if (!p) return err(`dpkg-query: no se encontró ningún paquete que corresponda con ${name}`);
        if (!pkgs.installed.has(name)) {
          return { lines: [out(`dpkg-query: el paquete «${name}» no está instalado`, 'warning')] };
        }
        return {
          lines: [
            out(`Package: ${p.name}`, 'info'),
            out('Status: install ok installed', 'success'),
            out(`Priority: optional`),
            out(`Section: ${p.section}`),
            out(`Installed-Size: ${p.installedSize}`),
            out(`Version: ${p.version}`),
            out(`Depends: ${p.depends.join(', ') || '(ninguna)'}`),
            out(`Description: ${p.description}`),
          ],
        };
      }

      const lIdx = args.findIndex((a) => a === '-L' || a === '--listfiles');
      if (lIdx >= 0) {
        const name = args[lIdx + 1];
        const p = name ? pkgs.repo[name] : null;
        if (!p || !pkgs.installed.has(name)) {
          return err(`dpkg-query: el paquete «${name}» no está instalado`);
        }
        const lines = [out('/.'), out('/usr'), out('/usr/bin')];
        for (const b of p.binaries) lines.push(out(`/usr/bin/${b}`));
        lines.push(out('/usr/share/doc'), out(`/usr/share/doc/${p.name}`));
        return { lines };
      }

      return {
        lines: [
          out('Uso: dpkg -l           (listar instalados)'),
          out('     dpkg -s PAQUETE   (estado del paquete)'),
          out('     dpkg -L PAQUETE   (ficheros del paquete)'),
        ],
      };
    }

    default:
      return null;
  }
}

// ═══════════════════════════════════════════════════════════
// 🎯 EJECUCIÓN PRINCIPAL
// ═══════════════════════════════════════════════════════════

export function executeCommand(state: TerminalState, rawInput: string): CommandResult {
  const trimmed = rawInput.trim();
  const output: TerminalLine[] = [];
  let newCwd = state.cwd;
  const newServices = { ...state.services };
  const newKilled = [...state.killedPids];

  if (!trimmed) {
    output.push({ type: 'output', content: '' });
    return {
      output,
      newCwd,
      newVfs: state.vfs,
      services: newServices,
      killedPids: newKilled,
      failed: false,
      exitCode: 0,
    };
  }

  const { stages, redirect } = parsePipeline(trimmed);

  if (stages.length === 0) {
    return {
      output,
      newCwd,
      newVfs: state.vfs,
      services: newServices,
      killedPids: newKilled,
      failed: false,
      exitCode: 0,
    };
  }

  const shared = {
    state: {
      ...state,
      services: newServices,
      killedPids: newKilled,
    },
  };

  let stdin: string[] | null = null;
  let lastStageOutput: TerminalLine[] = [];
  let hadError = false;
  let lastExitCode = 0;
  let stageCwd = newCwd;

  for (let i = 0; i < stages.length; i++) {
    const args = stages[i];
    if (args.length === 0) continue;

    const ctx: ExecCtx = {
      state: shared.state,
      cwd: stageCwd,
      stdin: i === 0 ? null : stdin,
    };

    let result = execSystemCommand(args, ctx);

    if (result === null) {
      result = execStage(args, ctx);
    }

    if (result.error) {
      hadError = true;
      lastExitCode = result.exitCode ?? 1;
    } else {
      lastExitCode = 0;
    }
    if (result.newCwd) { stageCwd = result.newCwd; newCwd = result.newCwd; }

    lastStageOutput = result.lines;
    stdin = result.error ? [] : result.lines.map((l) => l.content);
  }

  // ─── Redirección de salida ─────────────────────────
  if (redirect && redirect.target) {
    const parentPath = redirect.target.includes('/')
      ? redirect.target.split('/').slice(0, -1).join('/') || '/'
      : '.';
    const fileName = redirect.target.split('/').pop()!;
    const parent = parentPath === '.'
      ? findNode(state.vfs, stageCwd)
      : resolveLabPath(state.vfs, stageCwd, parentPath).node;

    if (!parent || parent.type !== 'directory') {
      output.push({ type: 'error', content: `bash: ${redirect.target}: No existe el fichero o el directorio` });
      hadError = true;
      lastExitCode = 1;
    } else {
      const text = lastStageOutput.map((l) => l.content).join('\n');
      const existing = parent.children!.get(fileName);
      if (redirect.mode === '>>' && existing && existing.type === 'file') {
        existing.content = (existing.content || '') + '\n' + text;
        existing.size = existing.content.length;
        existing.modified = new Date();
        existing.userCreated = true;
      } else {
        parent.children!.set(fileName, {
          type: 'file', name: fileName, permissions: '-rw-r--r--',
          owner: 'estudiante', group: 'estudiante',
          size: text.length, content: text, modified: new Date(),
          userCreated: true,
        });
      }
      lastStageOutput = lastStageOutput.filter((l) => l.type === 'error');
    }
  }

  output.push(...lastStageOutput);

  return {
    output,
    newCwd,
    newVfs: state.vfs,
    services: newServices,
    killedPids: newKilled,
    failed: hadError,
    exitCode: hadError ? lastExitCode : 0,
  };
}
