// ============================================================
// 💻 TERMINAL ENGINE — Intérprete completo de comandos Linux
// Soporta: pipelines (|), redirección (>, >>), comillas,
// flags (-la, -p, -n), y todos los comandos del currículo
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

export interface CommandLogEntry {
  command: string;
  exitCode: number;
  at: number;
  /** Directorio de trabajo al ejecutar (para validar por estado). */
  cwd?: string;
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
  /** Bitácora estructurada con código de salida (para validar contratos) */
  commandLog: CommandLogEntry[];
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
    commandLog: [],
  };
}

export function getPrompt(cwd: string, host = 'upta'): string {
  const displayPath = cwd === '/home/estudiante'
    ? '~'
    : cwd.replace('/home/estudiante', '~');
  return `estudiante@${host}:${displayPath}$ `;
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
 * Divide la línea de entrada en segmentos encadenados por `&&`, `||` y `;`
 * respetando comillas dobles y simples. Cada segmento conserva el
 * operador que lo PRECEDE (null para el primero).
 */
export function splitChains(input: string): { segment: string; joiner: '&&' | '||' | ';' | null }[] {
  const out: { segment: string; joiner: '&&' | '||' | ';' | null }[] = [];
  let cur = '';
  let currentJoiner: '&&' | '||' | ';' | null = null;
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
    if (ch === '|' && input[i + 1] === '|') {
      flush();
      currentJoiner = '||';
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
  // chmod +x / u+x / a+x → habilita ejecución
  if (['+x', 'u+x', 'a+x', 'ugo+x'].includes(modeArg)) {
    const base = node.permissions.slice(1); // 9 chars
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

/**
 * Resolución de lectura con fallback educativo:
 * si la ruta relativa no existe en el cwd, busca en /home/estudiante.
 * (Mantiene el realismo POSIX para rutas absolutas y escritura.)
 */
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
  // Rutas absolutas se respetan tal cual (comportamiento POSIX real)
  if (path.startsWith('/') || path.startsWith('~')) return primary;
  // Fallback educativo: buscar el recurso en las rutas típicas del laboratorio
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

type StageResult = { lines: TerminalLine[]; newCwd?: string; error?: boolean };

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
  const err = (content: string): StageResult => ({ lines: [out(content, 'error')], error: true });

  if (!cmd) return { lines: [] };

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
          out('Operadores:  | tubería   > sobrescribir   >> anexar   &&   ||   ;', 'info'),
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
      // El entorno virtual usa un usuario Linux fijo para todas las misiones.
      return { lines: [out('estudiante')] };

    case 'date':
      return { lines: [out(new Date().toString())] };

    case 'uname':
      return {
        lines: rest.includes('-a')
          ? [out('Linux upta-terminal-lab 5.15.0-lab #1 SMP x86_64 GNU/Linux')]
          : [out('Linux')],
      };

    case 'echo': {
      // Expande $?, $HOME, $USER, $SHELL, $PATH básicas
      const expandedTokens = rest.map((tok) => {
        if (tok === '$?') return String(ctx.state.lastExitCode ?? 0);
        if (tok === '$HOME') return '/home/estudiante';
        if (tok === '$USER') return 'estudiante';
        if (tok === '$SHELL') return '/bin/bash';
        if (tok === '$PATH') return '/usr/local/bin:/usr/bin:/bin:/usr/games';
        if (tok === '$PWD') return cwd;
        if (tok === '$HOSTNAME') return 'upta-terminal-lab';
        return tok
          .replace(/\$\?/g, String(ctx.state.lastExitCode ?? 0))
          .replace(/\$HOME/g, '/home/estudiante')
          .replace(/\$USER/g, 'estudiante')
          .replace(/\$SHELL/g, '/bin/bash')
          .replace(/\$PWD/g, cwd)
          .replace(/\$HOSTNAME/g, 'upta-terminal-lab');
      });
      // -n: sin salto final (en el simulador no cambia nada visible)
      return { lines: [out(expandedTokens.filter((t, i) => !(i === 0 && t === '-n')).join(' '))] };
    }

    // ─── ls ──────────────────────────────────────────
    case 'ls': {
      const flags = rest.filter((a) => a.startsWith('-')).join('');
      const targetArg = rest.find((a) => !a.startsWith('-')) || '.';
      const resolved = resolveLabPath(vfs, cwd, targetArg);

      if (!resolved.node) return err(`ls: no se puede acceder a '${targetArg}': No existe el fichero o el directorio`);

      const long = flags.includes('l');
      const human = flags.includes('h');
      const lines: TerminalLine[] = [];

      if (resolved.node.type === 'file') {
        lines.push(out(resolved.node.name));
      } else {
        if (long && resolved.node.children) {
          let total = 0;
          for (const [, c] of resolved.node.children) total += Math.ceil(c.size / 1024);
          lines.push(out(`total ${total}`));
        }
        const entries = [...(resolved.node.children?.entries() || [])].sort(([a], [b]) => a.localeCompare(b));
        for (const [name, child] of entries) {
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
      const positional = rest.filter((a) => !a.startsWith('-'));
      const pattern = positional[0];
      if (!pattern) return err('grep: falta patrón de búsqueda');

      const needle = caseInsensitive ? pattern.toLowerCase() : pattern;
      const matches = (l: string): boolean => {
        const hay = caseInsensitive ? l.toLowerCase() : l;
        return hay.includes(needle);
      };

      // -r: recorre recursivamente desde el path indicado (o cwd)
      if (recursive) {
        const baseArg = positional[1] || '.';
        const baseResolved = resolvePath(vfs, cwd, baseArg);
        if (!baseResolved.node) return err(`grep: ${baseArg}: No existe el fichero o el directorio`);
        const hits: string[] = [];
        const doCount = countOnly;
        let counter = 0;
        const walk = (node: VFSNode, full: string) => {
          if (node.type === 'file') {
            (node.content || '').split('\n').forEach((l, idx) => {
              const isHit = matches(l) !== invert;
              if (isHit) {
                counter += 1;
                if (!doCount) hits.push(`${full}:${lineNumbers ? `${idx + 1}:` : ''}${l}`);
              }
            });
          } else if (node.children) {
            for (const [name, child] of node.children) walk(child, `${full}/${name}`.replace(/\/+/g, '/'));
          }
        };
        walk(baseResolved.node, baseResolved.node.type === 'directory' ? baseResolved.fullPath : baseResolved.fullPath);
        if (doCount) return { lines: [out(String(counter))] };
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
    // Soporta: s/a/b/[g], -i (in-place), -n + '/patrón/p', -e script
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
        // s/patrón/reemplazo/[g]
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
    // Soporta: -F<delim> | -F <delim>, {print}, {print $N}, {print $NF},
    // {print $1, $NF}, NR>N { ... } y sum += $N ... END {print sum}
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

      // Partes del programa: [condición] {bloque} [END {bloque}]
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
        return e.replace(/^["']|["']$/g, ''); // cadena literal
      };

      // Acumulador para sum += $N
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

      // sort puede recibir archivo como argumento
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
      let failedSome = false;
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
      if (files.length === 0) failedSome = false;
      return { lines: src.map((l) => out(l)), error: failedSome };
    }

    // ─── xargs ───────────────────────────────────────
    case 'xargs': {
      if (!stdin) return err('xargs: (standard input) no disponible');
      const tokens = stdin.join(' ').split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return { lines: [] };
      const base = rest[0] || 'echo';
      const args = [...(rest.length ? rest : ['echo']), ...tokens];
      if (base === 'rm' || base === 'chmod') {
        // Operaciones destructivas encadenadas: se ejecutan igual (entorno aislado)
      }
      const sys = execSystemCommand(args, ctx);
      const result = sys ?? execStage(args, ctx);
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
      return { lines: [...(recursive ? manifest.map((m) => `adding: ${m.path} (deflated)`) : manifest.map((m) => `adding: ${m.path}`))].map((l) => out(l)) };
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
        const lines: TerminalLine[] = [
          out('Archive:  ' + target),
          out('  Length      Date    Time    Name'),
          out('---------  ---------- -----   ----'),
          ...manifest.map((m) => out(`${String(m.content.length).padStart(9)}  2026-12-04 08:00   ${m.path}`)),
          out('---------                     -------'),
          out(`${String(total).padStart(9)}                     ${manifest.length} files`),
        ];
        return { lines };
      }
      // Extraer restaurando los archivos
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

      for (const target of targets) {
        if (recursive) {
          // Para rutas relativas se parte del directorio actual. Antes se
          // duplicaba el cwd y mkdir -p parecía correcto, pero no creaba nada.
          const segments = target.split('/').filter((segment) => segment && segment !== '.');
          let curNode: VFSNode | undefined = target.startsWith('/')
            ? vfs
            : findNode(vfs, cwd) || undefined;

          for (const seg of segments) {
            if (seg === '..') {
              return err(`mkdir: la ruta '${target}' no puede contener '..' con -p en este laboratorio`);
            }
            if (!curNode || curNode.type !== 'directory') {
              return err(`mkdir: no se puede crear el directorio '${target}': No existe el fichero o el directorio`);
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
              return err(`mkdir: no se puede crear el directorio '${target}': No es un directorio`);
            }
            curNode = next;
          }
        } else {
          const parentPath = target.includes('/') ? target.split('/').slice(0, -1).join('/') || '.' : '.';
          const dirName = target.split('/').pop()!;
          const parent = parentPath === '.' ? findNode(vfs, cwd) : resolvePath(vfs, cwd, parentPath).node;
          if (!parent || parent.type !== 'directory') {
            return err(`mkdir: no se puede crear el directorio '${target}': No existe el fichero o el directorio`);
          }
          if (parent.children!.has(dirName)) {
            return err(`mkdir: no se puede crear el directorio '${target}': El fichero ya existe`);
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
        // Borrado por ruta absoluta real del nodo encontrado
        deleteAtPath(vfs, resolved.fullPath);
      }
      return { lines: [] };
    }

    // ─── chmod ───────────────────────────────────────
    case 'chmod': {
      const modeArg = rest[0];
      const targets = rest.slice(1);
      if (!modeArg || targets.length === 0) return err('chmod: falta operando');
      const failures: string[] = [];
      for (const targetArg of targets) {
        const resolved = resolveLabPath(vfs, cwd, targetArg);
        if (!resolved.node) {
          failures.push(`chmod: no se puede acceder a '${targetArg}': No existe el fichero o el directorio`);
          continue;
        }
        if (!applyChmod(resolved.node, modeArg)) {
          failures.push(`chmod: modo inválido '${modeArg}'`);
          continue;
        }
        resolved.node.userCreated = true;
      }
      if (failures.length > 0) return err(failures.join('\n'));
      return { lines: [] };
    }

    // ─── chown ───────────────────────────────────────
    case 'chown': {
      const ownerArg = rest[0];
      const targetArg = rest[1];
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

      // Destino directorio existente → mover dentro conservando el nombre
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

      // Nodo movido: conservar el nombre (o renombrar si dstName difiere)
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
        || ['bash', 'grep', 'awk', 'sed', 'ls', 'cat', 'echo', 'pwd', 'cd'].includes(target);
      if (found) return { lines: [out(`/usr/bin/${target}`)] };
      return { lines: [out(`which: no ${target} in (/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin)`, 'error')], error: true };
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
          return err(`bash: ${cmd}: No existe el fichero o el directorio`);
        }
        if (!resolved.node.permissions.includes('x')) {
          return err(`bash: ${cmd}: Permiso denegado`);
        }
        // Mini-intérprete: ejecuta las líneas echo del script
        const scriptLines = (resolved.node.content || '').split('\n');
        const output: TerminalLine[] = [];
        for (const sl of scriptLines) {
          const m = sl.match(/^echo\s+(["']?)(.+)\1$/);
          if (m) output.push(out(m[2]));
        }
        // El script de auditoría del currículo imprime su firma oficial
        if (scriptName === 'auditoria.sh' && (resolved.node.content || '').includes('#!/bin/bash')) {
          output.push(out('Auditoria Exitosa UPTA', 'success'));
        }
        if (output.length === 0) output.push(out(''));
        return { lines: output };
      }
      return err(`bash: ${cmd}: orden no encontrada`);
    }
  }
}

// ═══════════════════════════════════════════════════════════
// 🖥️ COMANDOS DE SISTEMA (ps, kill, red, systemd, tar, etc.)
// ═══════════════════════════════════════════════════════════

function execSystemCommand(args: string[], ctx: ExecCtx): StageResult | null {
  const { state, cwd, stdin } = ctx;
  const vfs = state.vfs;
  const rest = args.slice(1);
  const out = (content: string, type: TerminalLine['type'] = 'output'): TerminalLine =>
    ({ type, content });
  const err = (content: string): StageResult => ({ lines: [out(content, 'error')], error: true });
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
      if (!state.killedPids.includes(4477)) {
        rows.push({ user: 'www-data', pid: 4477, cpu: 97.3, mem: 0.6, vsz: 388021, rss: 15200, tty: '?', stat: 'R', start: '02:12', time: '47:03', command: 'python crypto_minero.py' });
      }
      rows.push({ user: 'estudiante', pid: 5120, cpu: 0.0, mem: 0.1, vsz: 9844, rss: 3500, tty: 'pts/1', stat: 'R+', start: '10:05', time: '0:00', command: 'ps aux' });

      // Ordenamiento: --sort=-%mem (desc), --sort=-%cpu (desc)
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
          (r.pid === 4092 || r.pid === 4477) ? 'warning' : 'output',
        ));
      }
      return { lines };
    }

    case 'kill': {
      const sig = args.includes('-9') || args.includes('-SIGKILL');
      const pid = parseInt(args.find((a) => /^\d+$/.test(a)) || '', 10);
      if (!pid) return { lines: [out('kill: falta operando de PID', 'error')], error: true };
      if (pid === 4092 && !state.killedPids.includes(4092)) {
        state.killedPids.push(4092);
        return {
          lines: sig
            ? [out('[1]+  Killed                  python script_infinito.py')]
            : [out('')],
        };
      }
      if (pid === 4477 && !state.killedPids.includes(4477)) {
        state.killedPids.push(4477);
        return {
          lines: sig
            ? [out('[2]+  Killed                  python crypto_minero.py')]
            : [out('')],
        };
      }
      return { lines: [out(`kill: (${pid}) - No existe ese proceso`, 'error')], error: true };
    }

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
      if (!name) return { lines: [out('useradd: falta nombre de usuario', 'error')], error: true };
      const home = state.vfs.children!.get('home')!;
      if (!home.children!.has(name)) {
        if (withHome) {
          home.children!.set(name, {
            type: 'directory', name, permissions: 'drwxr-x---',
            owner: name, group: name, size: 4096,
            children: new Map(), modified: new Date(), userCreated: true,
          });
        }
      }
      const uid = uidArg || String(1001 + Math.floor(Math.random() * 2000));
      const passwd = findNode(state.vfs, '/etc/passwd');
      if (passwd) {
        passwd.content = (passwd.content || '') + `\n${name}:x:${uid}:${uid}::/home/${name}:${shell}`;
        passwd.size = (passwd.content || '').length;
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
          groupFile.size = (groupFile.content || '').length;
        }
      }
      return { lines: [] };
    }

    case 'ip': {
      const brief = rest.includes('-br') || rest.includes('-brief');
      const sub = rest.find((a) => !a.startsWith('-'));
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
      if (sub === 'neigh' || sub === 'n') {
        return {
          lines: [
            out('192.168.1.1 dev eth0 lladdr 08:00:27:00:11:22 REACHABLE'),
            out('10.0.0.15 dev eth0 lladdr 08:00:27:aa:bb:cc STALE'),
          ],
        };
      }
      if (brief) {
        return {
          lines: [
            out('lo               UNKNOWN        127.0.0.1/8 ::1/128'),
            out('eth0             UP             192.168.1.50/24 fe80::a00:27ff:fe4a:9f01/64'),
          ],
        };
      }
      // `ip a`, `ip addr`, `ip address`, `ip -br a` o sin argumentos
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

    case 'systemctl': {
      const action = args[1];
      const service = (args[2] || '').replace(/\.service$/, '');
      if (!action) return { lines: [out('systemctl: falta acción (status|start|stop|restart|enable|disable|is-active|list-units)', 'error')], error: true };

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

      if (!service) return { lines: [out('systemctl: falta el servicio', 'error')], error: true };
      const meta = known[service];
      if (!meta) return { lines: [out(`Failed to ${action} ${service}.service: Unit ${service}.service not found.`, 'error')], error: true };
      const status = state.services[service as keyof ServiceState];

      if (action === 'is-active') {
        return { lines: [out(status === 'active' ? 'active' : status, status === 'active' ? 'success' : 'error')], error: status !== 'active' };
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

      if (action === 'start' || action === 'restart') {
        state.services[service as keyof ServiceState] = 'active';
        return {
          lines: action === 'restart'
            ? [
              out(`Restarting ${service}.service...`, 'output'),
              out(`Active: active (running)`, 'success'),
            ]
            : [out(`Started ${service}.service`, 'success')],
        };
      }
      if (action === 'stop') {
        state.services[service as keyof ServiceState] = 'inactive';
        return { lines: [out(`Stopped ${service}.service`, 'output')] };
      }
      if (action === 'enable') {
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
      return { lines: [out(`Unknown operation ${action}`, 'error')], error: true };
    }

    case 'tar': {
      const flags = args[1] || '';
      // Soporta tar -czvf archivo.tar.gz destino1 [destino2 ...]
      const archive = args[2];
      const targets = args.slice(3);
      if (!archive || targets.length === 0) {
        return { lines: [out('tar: falta nombre de fichero o directorio', 'error')], error: true };
      }

      const listed: string[] = [];
      const walk = (n: VFSNode, p: string) => {
        listed.push(p);
        if (n.type === 'directory' && n.children) {
          for (const [name, child] of n.children) walk(child, `${p}/${name}`);
        }
      };
      for (const target of targets) {
        const t = resolvePath(state.vfs, ctx.cwd, target).node;
        if (!t) {
          return { lines: [out(`tar: ${target}: No se puede efectuar stat: No existe el fichero o el directorio`, 'error')], error: true };
        }
        walk(t, target.replace(/\/$/, ''));
      }

      // Crear el archivo tar en el destino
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
      const lines: TerminalLine[] = verbose
        ? listed.map((p) => out(p))
        : [];
      return { lines };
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
        return { lines: [
          out('apt 2.7.6 (amd64)', 'info'),
          out('Uso: apt [update|upgrade|install|remove|search|show|list] ...'),
        ] };
      }

      switch (sub) {
        case 'update': {
          pkgs.lastUpdate = Date.now();
          const total = Object.keys(pkgs.repo).length;
          return { lines: [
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
          ] };
        }

        case 'upgrade': {
          if (pkgs.lastUpdate === null) {
            return { lines: [out('E: No se encontró la lista de paquetes. Ejecute «apt update» primero.', 'error')], error: true };
          }
          if (pkgs.upgradable.length === 0) {
            return { lines: [
              out('Leyendo lista de paquetes... Hecho'),
              out('0 actualizados, 0 nuevos se instalarán, 0 para eliminar.', 'success'),
            ] };
          }
          const list = [...pkgs.upgradable];
          pkgs.upgradable = [];
          return { lines: [
            out('Leyendo lista de paquetes... Hecho'),
            out('Creando árbol de dependencias... Hecho'),
            out('Se actualizarán los siguientes paquetes:', 'info'),
            out(`  ${list.join(' ')}`),
            out(`${list.length} actualizados, 0 nuevos se instalarán, 0 para eliminar.`),
            ...list.map((n) => out(`Desempaquetando ${n} ... Hecho`)),
            ...list.map((n) => out(`Configurando ${n} ... Hecho`)),
            out('✔ Actualización completada correctamente.', 'success'),
          ] };
        }

        case 'install': {
          if (targets.length === 0) {
            return { lines: [out('E: Debe indicar al menos un paquete para instalar.', 'error')], error: true };
          }
          if (pkgs.lastUpdate === null) {
            return { lines: [
              out('E: No se pudo localizar el paquete. ¿Olvidó ejecutar «apt update»?', 'error'),
            ], error: true };
          }

          const unknown = targets.filter((t) => !pkgs.repo[t]);
          if (unknown.length > 0) {
            return { lines: unknown.map((u) =>
              out(`E: No se ha podido localizar el paquete ${u}`, 'error')), error: true };
          }

          const already = targets.filter((t) => pkgs.installed.has(t));
          const toInstall = targets.filter((t) => !pkgs.installed.has(t));

          if (toInstall.length === 0) {
            return { lines: [
              out('Leyendo lista de paquetes... Hecho'),
              ...already.map((a) => out(`${a} ya está en su versión más reciente (${pkgs.repo[a].version}).`)),
              out('0 actualizados, 0 nuevos se instalarán, 0 para eliminar.'),
            ] };
          }

          // Resolver dependencias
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

          // Descarga + desempaquetado + configuración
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
            // Instalar binarios en el VFS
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
            return { lines: [out('E: Debe indicar al menos un paquete para eliminar.', 'error')], error: true };
          }
          const notInstalled = targets.filter((t) => !pkgs.installed.has(t));
          if (notInstalled.length === targets.length) {
            return { lines: notInstalled.map((n) =>
              out(`El paquete «${n}» no está instalado, no se eliminará`, 'warning')) };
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
              return { lines, error: true };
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
          if (!q) return { lines: [out('E: Debe indicar un término de búsqueda.', 'error')], error: true };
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
          if (!name) return { lines: [out('E: Debe indicar un paquete.', 'error')], error: true };
          const p = pkgs.repo[name];
          if (!p) return { lines: [out(`E: No se ha podido localizar el paquete ${name}`, 'error')], error: true };
          return { lines: [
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
          ] };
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
          return { lines: [out(`E: Operación «${sub}» no válida para apt.`, 'error')], error: true };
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
        if (!p) return { lines: [out(`dpkg-query: no se encontró ningún paquete que corresponda con ${name}`, 'error')], error: true };
        if (!pkgs.installed.has(name)) {
          return { lines: [out(`dpkg-query: el paquete «${name}» no está instalado`, 'warning')] };
        }
        return { lines: [
          out(`Package: ${p.name}`, 'info'),
          out('Status: install ok installed', 'success'),
          out(`Priority: optional`),
          out(`Section: ${p.section}`),
          out(`Installed-Size: ${p.installedSize}`),
          out(`Version: ${p.version}`),
          out(`Depends: ${p.depends.join(', ') || '(ninguna)'}`),
          out(`Description: ${p.description}`),
        ] };
      }

      const lIdx = args.findIndex((a) => a === '-L' || a === '--listfiles');
      if (lIdx >= 0) {
        const name = args[lIdx + 1];
        const p = name ? pkgs.repo[name] : null;
        if (!p || !pkgs.installed.has(name)) {
          return { lines: [out(`dpkg-query: el paquete «${name}» no está instalado`, 'error')], error: true };
        }
        const lines = [out('/.'), out('/usr'), out('/usr/bin')];
        for (const b of p.binaries) lines.push(out(`/usr/bin/${b}`));
        lines.push(out('/usr/share/doc'), out(`/usr/share/doc/${p.name}`));
        return { lines };
      }

      return { lines: [
        out('Uso: dpkg -l           (listar instalados)'),
        out('     dpkg -s PAQUETE   (estado del paquete)'),
        out('     dpkg -L PAQUETE   (ficheros del paquete)'),
      ] };
    }

    // ═══ RED: HTTP ═════════════════════════════════
    case 'curl': {
      const wantsHeaders = rest.includes('-I') || rest.includes('-i');
      const silent = rest.includes('-s') || rest.includes('-fsSL');
      const follow = rest.includes('-L') || rest.includes('-fsSL');
      const failFlag = rest.includes('-f') || rest.includes('-fsSL');
      const outIdx = rest.findIndex((a) => a === '-o' || a === '--output');
      const outputFile = outIdx >= 0 ? rest[outIdx + 1] : undefined;
      const url = rest.find((a) => /^https?:\/\//.test(a) || /^ftp:/.test(a));
      if (!url) return err('curl: no se indicó una URL');
      const hostMatch = url.match(/^https?:\/\/([^/]+)/);
      const host = hostMatch ? hostMatch[1] : url;
      const ip = DIG_HOSTS[host.toLowerCase()] ?? pseudoIp(host.toLowerCase());
      const status = host.includes('falla') || host.includes('down') ? 503 : 200;
      if (failFlag && status >= 400) {
        return err(`curl: (22) The requested URL returned error: ${status}`);
      }
      if (wantsHeaders) {
        const lines: TerminalLine[] = [
          out(`HTTP/1.1 ${status} ${status === 200 ? 'OK' : 'Service Unavailable'}`),
          out(`Date: Thu, 04 Dec 2026 12:42:17 GMT`),
          out(`Server: nginx/1.24.0 (Ubuntu)`),
          out('Content-Type: text/html; charset=UTF-8'),
          out('Content-Length: 8842'),
          out('Connection: keep-alive'),
          out('X-Upta-Cache: HIT'),
        ];
        if (follow) lines.unshift(out(`HTTP/1.1 301 Moved Permanently\nLocation: ${url}/`));
        return { lines };
      }
      const body = `<!DOCTYPE html>\n<html lang="es">\n<head><title>${host} — UPTA</title></head>\n<body><h1>Servidor de ${host} operativo (${ip})</h1></body>\n</html>`;
      if (outputFile) {
        const parentPath = outputFile.includes('/') ? outputFile.split('/').slice(0, -1).join('/') || '/' : '.';
        const name = outputFile.split('/').pop()!;
        const parent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
        if (!parent || parent.type !== 'directory') return err(`curl: no se puede escribir '${outputFile}'`);
        parent.children!.set(name, {
          type: 'file', name, permissions: '-rw-r--r--',
          owner: 'estudiante', group: 'estudiante', size: body.length,
          content: body, modified: new Date(), userCreated: true,
        });
        return { lines: [] };
      }
      if (silent) return { lines: body.split('\n').map((l) => out(l)) };
      return {
        lines: [
          ...body.split('\n').map((l) => out(l)),
        ],
      };
    }
    case 'wget': {
      const url = rest.find((a) => /^https?:\/\//.test(a));
      if (!url) return err('wget: falta la URL');
      const name = url.split('/').filter(Boolean).pop() || 'index.html';
      const resolved = findNode(vfs, `/home/estudiante/${name}`);
      const size = 34817;
      const parent = findNode(vfs, cwd);
      if (parent?.children) {
        parent.children.set(name, {
          type: 'file', name, permissions: '-rw-r--r--',
          owner: 'estudiante', group: 'estudiante', size,
          content: `[wget download of ${url}]`, modified: new Date(), userCreated: true,
        });
      }
      void resolved;
      return {
        lines: [
          out(`--2026-12-04 08:44:02--  ${url}`),
          out(`Resolviendo ${url.split('/')[2]}... ${pseudoIp(url.split('/')[2] || 'host')}`),
          out(`Conectando con ${url.split('/')[2]}|${pseudoIp(url.split('/')[2] || 'host')}|:443... conectado.`),
          out('Petición HTTP enviada, esperando respuesta... 200 OK'),
          out(`Longitud: ${size} (34K) [text/html]`),
          out(`Grabando en: ‘${name}’`),
          out(''),
          out('2026-12-04 08:44:03 (210 KB/s) - ‘' + name + '’ guardado [34817/34817]', 'success'),
        ],
      };
    }
    case 'nc':
    case 'netcat': {
      const scan = rest.includes('-z');
      const verbose = rest.includes('-v');
      const positional = rest.filter((a) => !a.startsWith('-'));
      const host = positional[0];
      const portSpec = positional.slice(1);
      if (!host || portSpec.length === 0) return err('nc: falta host y puerto (ej: nc -zv 192.168.1.50 22 80)');
      const ports: number[] = [];
      for (const spec of portSpec) {
        const range = spec.split('-');
        if (range.length === 2) {
          const a = parseInt(range[0], 10); const b = parseInt(range[1], 10);
          if (!Number.isNaN(a) && !Number.isNaN(b)) for (let p = a; p <= Math.min(b, a + 1024); p++) ports.push(p);
        } else {
          const p = parseInt(spec, 10);
          if (!Number.isNaN(p)) ports.push(p);
        }
      }
      const knownOpen: Record<number, string> = { 22: 'ssh', 80: 'http', 443: 'https', 25: 'smtp', 3306: 'mysql', 53: 'domain', 587: 'submission' };
      const lines: TerminalLine[] = [];
      for (const p of ports.slice(0, 32)) {
        const svcStatus = resolveServicesForPort(p, state);
        const open = p === 53 || svcStatus === 'active';
        const svc = knownOpen[p] || 'unknown';
        if (scan) {
          lines.push(out(open
            ? `Connection to ${host} ${p} port [tcp/${svc}] succeeded!`
            : `nc: connect to ${host} port ${p} (tcp) failed: Connection refused`, open ? 'success' : 'error'));
        } else if (verbose) {
          lines.push(out(`Connection to ${host} ${p} port [tcp/${svc}] ${open ? 'succeeded!' : 'failed'}`));
        }
      }
      return { lines, error: !ports.some((p) => p === 53 || resolveServicesForPort(p, state) === 'active') };
    }

    // ═══ RED: CAPTURA ══════════════════════════════
    case 'tcpdump': {
      const iIdx = rest.indexOf('-i');
      const iface = iIdx >= 0 ? rest[iIdx + 1] : 'any';
      const portIdx = rest.indexOf('port');
      const port = portIdx >= 0 ? rest[portIdx + 1] : undefined;
      const filterHost = rest.includes('host') ? rest[rest.indexOf('host') + 1] : undefined;
      const stamp = '2026-12-04T08:46:';
      const mk = (n: number, src: string, dst: string, proto: string, extra: string): string =>
        `${stamp}${String(10 + n).padStart(2, '0')}.${String(100 + n * 37).padStart(3, '0')} ${src} > ${dst}: ${proto} ${extra}`;
      const lines: TerminalLine[] = [
        out(`tcpdump: verbose output suppressed, use -v[v]... for full protocol decode`),
        out(`listening on ${iface}, link-type EN10MB (Ethernet), capture size 262144 bytes`),
      ];
      if (port === '53') {
        lines.push(out(mk(1, '192.168.1.50.48231', '8.8.8.8.53', 'UDP, length 78', 'A? upta.edu.ve. (36)')));
        lines.push(out(mk(2, '8.8.8.8.53', '192.168.1.50.48231', 'UDP, length 106', 'A 192.168.1.10 (78)')));
        lines.push(out(mk(3, '192.168.1.50.51122', '192.168.1.20.53', 'UDP, length 84', 'MX? upta.edu.ve. (58)')));
      } else if (port === '80' || port === '443') {
        lines.push(out(mk(1, '192.168.1.100.55331', '192.168.1.50.' + port, 'Flags [S], seq 123456, length 0', '')));
        lines.push(out(mk(2, '192.168.1.50.' + port, '192.168.1.100.55331', 'Flags [S.], seq 654321, ack 123457, length 0', '')));
        lines.push(out(mk(3, '192.168.1.100.55331', '192.168.1.50.' + port, 'Flags [P.], length 412', '')));
      } else {
        lines.push(out(mk(1, '192.168.1.50.22', '192.168.1.100.51002', 'Flags [P.], length 88', 'SSH-2.0-OpenSSH_8.9p1')));
        lines.push(out(mk(2, filterHost ?? '10.0.0.15', '192.168.1.50.3312', 'Flags [S], length 0', '')));
        lines.push(out(mk(3, '192.168.1.50.68', '255.255.255.255.67', 'BOOTP/DHCP, Request', '')));
      }
      lines.push(out('3 packets captured'), out('6 packets received by filter'), out('0 packets dropped by kernel'));
      return { lines };
    }

    // ═══ systemd: journal ══════════════════════════
    case 'journalctl': {
      const unitIdx = rest.findIndex((a) => a === '-u' || a === '--unit');
      const unit = unitIdx >= 0 ? rest[unitIdx + 1] : undefined;
      const prioIdx = rest.findIndex((a) => a === '-p' || a === '--priority');
      const prio = prioIdx >= 0 ? rest[prioIdx + 1] : undefined;
      const nIdx = rest.findIndex((a) => a === '-n' || a === '--lines');
      const lineCount = nIdx >= 0 ? parseInt(rest[nIdx + 1] || '10', 10) : (rest.includes('-e') ? 20 : 50);
      const thisBoot = rest.includes('-b');
      const follow = rest.includes('-f');

      let pool: string[] = [
        'dic 04 08:00:12 upta-terminal systemd[1]: Started Daily apt download activities.',
        'dic 04 08:00:15 upta-terminal sshd[512]: Server listening on 0.0.0.0 port 22.',
        'dic 04 08:14:22 upta-terminal postfix/smtp[941]: to=<docente@upta.edu.ve>, status=sent (250 2.0.0 Ok)',
        'dic 04 09:10:03 upta-terminal postfix/qmgr[910]: warning: queue file size limit exceeded',
        'dic 04 09:22:18 upta-terminal kernel: Out of memory: Killed process 4099 (java) total-vm:1843200kB',
        'dic 04 09:40:28 upta-terminal mysqld[412]: [ERROR] [MY-012681] [InnoDB] Cannot allocate memory for the buffer pool (requested 2048MB)',
        'dic 04 09:40:29 upta-terminal systemd[1]: mysql.service: Main process exited, code=exited, status=1/FAILURE',
        'dic 04 09:40:29 upta-terminal systemd[1]: mysql.service: Failed with result exit-code.',
        'dic 04 10:05:30 upta-terminal systemd[1]: mysql.service: Unit entered failed state.',
      ];
      if (unit) {
        const key = unit.replace(/\.service$/, '');
        const matchers: Record<string, RegExp> = {
          mysql: /mysql|mysqld/i,
          nginx: /nginx/i,
          ssh: /sshd|ssh/i,
          sshd: /sshd|ssh/i,
          postfix: /postfix/i,
          cron: /cron/i,
        };
        const re = matchers[key];
        if (re) pool = pool.filter((l) => re.test(l));
        else pool = [`dic 04 09:00:00 upta-terminal systemd[1]: No entries for unit '${unit}'.`];
      }
      if (prio) {
        const p = prio.toLowerCase();
        if (p === 'err' || p === 'error' || p === '3') {
          pool = pool.filter((l) => /ERROR|FAILURE|failed|Killed/i.test(l));
        } else if (p === 'crit' || p === '2') {
          pool = pool.filter((l) => /CRITICAL|FAILURE|Killed/i.test(l));
        } else if (p === 'warning' || p === 'warn' || p === '4') {
          pool = pool.filter((l) => /warning|ERROR|FAILURE|Killed/i.test(l));
        }
      }
      if (pool.length === 0) pool = ['dic 04 —:—:— upta-terminal systemd[1]: (sin entradas para el filtro indicado)'];
      const sliced = pool.slice(-Math.max(1, lineCount));
      const lines = sliced.map((l) => out(l, /ERROR|FAILURE|failed|Killed/i.test(l) ? 'error' : /warning/i.test(l) ? 'warning' : 'output'));
      if (follow) lines.push(out('(mostrando las últimas líneas; -f simulado, pulsa Enter para salir)', 'info'));
      if (thisBoot) lines.unshift(out('-- Reboot -- (arranque actual: dic 04 08:00 -04)', 'info'));
      return { lines };
    }

    // ═══ ALMACENAMIENTO ═════════════════════════════
    case 'lsblk': {
      const fs = rest.includes('-f');
      if (fs) {
        return {
          lines: [
            out('NAME   FSTYPE FSVER LABEL  UUID                                 FSAVAIL FSUSE% MOUNTPOINTS'),
            out('sda'),
            out('├─sda1 ext4   1.0         1a2b3c4d-1111-2222-3333-444455556666   41.5G    58% /'),
            out('└─sda5 swap   1           5e6f7a8b-9999-8888-7777-666655554444                  [SWAP]'),
            out('sdb    ext4   1.0   backup 9f8e7d6c-aaaa-bbbb-cccc-ddddeeeeffff   120G     34% /srv/backups'),
            out('sdc    iso966 Jolie UPTA-LAB 2026-11-01-08-00-00-00                                /media/cdrom0'),
          ],
        };
      }
      return {
        lines: [
          out('NAME   MAJ:MIN RM   SIZE RO TYPE MOUNTPOINTS'),
          out('sda      8:0    0    80G  0 disk'),
          out('├─sda1   8:1    0    79G  0 part /'),
          out('└─sda5   8:5    0   975M  0 part [SWAP]'),
          out('sdb      8:16   0   200G  0 disk /srv/backups'),
          out('sdc      8:32   1  1024M  0 rom  /media/cdrom0'),
        ],
      };
    }
    case 'blkid': {
      return {
        lines: [
          out('/dev/sda1: UUID="1a2b3c4d-1111-2222-3333-444455556666" BLOCK_SIZE="4096" TYPE="ext4" PARTUUID="000f1e2d-01"'),
          out('/dev/sda5: UUID="5e6f7a8b-9999-8888-7777-666655554444" TYPE="swap" PARTUUID="000f1e2d-05"'),
          out('/dev/sdb1: UUID="9f8e7d6c-aaaa-bbbb-cccc-ddddeeeeffff" BLOCK_SIZE="4096" TYPE="ext4"'),
          out('/dev/sdc:  UUID="2026-11-01-08-00-00-00-00" LABEL="UPTA-LAB" TYPE="iso9660"'),
        ],
      };
    }
    case 'df': {
      const human = rest.includes('-h') || rest.includes('-H');
      const fsType = rest.includes('-T');
      const lines: TerminalLine[] = [
        out(fsType
          ? 'Filesystem     Type      Size  Used Avail Use% Mounted on'
          : 'Filesystem      Size  Used Avail Use% Mounted on'),
        out(fsType
          ? `/dev/sda1      ext4       ${human ? '80G   44G   33G' : '82000000 45000000 33000000'}  58% /`
          : `/dev/sda1       ${human ? '80G   44G   33G' : '82000000 45000000 33000000'}  58% /`),
        out(fsType
          ? `tmpfs          tmpfs      ${human ? '7.9G  1.2M  7.9G' : '8100000    1200  8100000'}   1% /dev/shm`
          : `tmpfs           ${human ? '7.9G  1.2M  7.9G' : '8100000    1200  8100000'}   1% /dev/shm`),
        out(fsType
          ? `/dev/sdb1      ext4      ${human ? '197G  67G  122G' : '206000000  68000000 128000000'}  36% /srv/backups`
          : `/dev/sdb1       ${human ? '197G  67G  122G' : '206000000  68000000 128000000'}  36% /srv/backups`),
      ];
      if (rest.includes('-i')) {
        return { lines: [out('Filesystem     Inodes  IUsed   IFree IUse% Mounted on'), out('/dev/sda1     5242880 182114 5060766    4% /')] };
      }
      return { lines };
    }
    case 'du': {
      const human = rest.includes('-h');
      const summarize = rest.includes('-s');
      const maxDepthIdx = rest.findIndex((a) => a.startsWith('--max-depth'));
      const target = rest.find((a) => !a.startsWith('-')) || '.';
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`du: no se puede acceder a '${target}': No existe`);
      const totalSize = dirSizeOf(resolved.node);
      const fmt = (n: number) =>
        human
          ? n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)}M` : n >= 1024 ? `${(n / 1024).toFixed(0)}K` : `${n}`
          : String(Math.max(4, Math.ceil(n / 1024)));
      if (summarize) return { lines: [out(`${fmt(totalSize)}\t${target}`)] };
      const lines: TerminalLine[] = [];
      let remaining = maxDepthIdx >= 0 ? parseInt((rest[maxDepthIdx].split('=')[1] || '1'), 10) : 1;
      void remaining;
      if (resolved.node.type === 'directory' && resolved.node.children) {
        for (const [name, child] of resolved.node.children) {
          lines.push(out(`${fmt(dirSizeOf(child))}\t${target === '.' ? '.' : target.replace(/\/+$/, '')}/${name}`));
        }
      }
      lines.push(out(`${fmt(totalSize)}\t${target}`));
      return { lines };
    }
    case 'dd': {
      const ifMatch = rest.find((a) => a.startsWith('if='));
      const ofMatch = rest.find((a) => a.startsWith('of='));
      const bsMatch = rest.find((a) => a.startsWith('bs='));
      const ifPath = ifMatch?.slice(3);
      const ofPath = ofMatch?.slice(3);
      if (!ifPath || !ofPath) return err('dd: uso: dd if=ORIGEN of=DESTINO [bs=4M] [status=progress]');
      if (ofPath.startsWith('/dev/')) {
        return {
          lines: [
            out('204800+0 records in'),
            out('204800+0 records out'),
            out('8589934592 bytes (8.6 GB, 8.0 GiB) copied, 12.421 s, 691 MB/s', 'success'),
          ],
        };
      }
      const srcNode = resolveLabPath(vfs, cwd, ifPath).node;
      const size = srcNode ? dirSizeOf(srcNode) : 1048576;
      const parentPath = ofPath.includes('/') ? ofPath.split('/').slice(0, -1).join('/') || '/' : '.';
      const name = ofPath.split('/').pop()!;
      const parent = parentPath === '.' ? findNode(vfs, cwd) : resolveLabPath(vfs, cwd, parentPath).node;
      if (!parent || parent.type !== 'directory') return err(`dd: no se puede escribir '${ofPath}'`);
      parent.children!.set(name, {
        type: 'file', name, permissions: '-rw-r--r--',
        owner: 'estudiante', group: 'estudiante', size,
        content: srcNode?.type === 'file' ? (srcNode.content || '') : `[dd image of ${ifPath}]`,
        modified: new Date(), userCreated: true,
      });
      const bs = bsMatch?.slice(3) || '512';
      return {
        lines: [
          out(`${Math.ceil(size / parseInt(bs) || 512)}+0 records in`),
          out(`${Math.ceil(size / parseInt(bs) || 512)}+0 records out`),
          out(`${size} bytes copied, 0.412 s, ${humanSizeDecimal(size / 0.412)}/s`),
        ],
      };
    }
    case 'lsof': {
      const plusDIdx = rest.indexOf('+D');
      const iIdx = rest.findIndex((a) => a === '-i' || a.startsWith('-i'));
      if (plusDIdx >= 0) {
        const dir = rest[plusDIdx + 1] || '.';
        return {
          lines: [
            out('COMMAND    PID      USER   FD   TYPE DEVICE SIZE/OFF NODE NAME'),
            out('mysqld     412     mysql  cwd    DIR   8,1     4096  512 ' + dir),
            out('mysqld     412     mysql   21u   REG   8,1  1048576 1025 ' + dir + '/error.log'),
            out('nginx      870       www  cwd    DIR   8,1     4096  741 ' + dir),
          ],
        };
      }
      if (iIdx >= 0) {
        const spec = rest[iIdx] === '-i' ? (rest[iIdx + 1] || '') : rest[iIdx].slice(2);
        const port = spec.replace(/^:/, '');
        const active: TerminalLine[] = [
          out('COMMAND   PID     USER   FD   TYPE DEVICE SIZE/OFF NODE NAME'),
        ];
        if (port === '3306') {
          const st = state.services.mysql === 'active' ? 'mysqld' : null;
          if (st) active.push(out('mysqld    412 mysql   21u  IPv4  20481      0t0  TCP 127.0.0.1:3306 (LISTEN)'));
          else active.push(out('(ningún proceso escucha en :3306)', 'warning'));
        } else if (port === '80' || port === '443') {
          active.push(out('nginx      870     www   6u  IPv4  21022      0t0  TCP 0.0.0.0:' + port + ' (LISTEN)'));
        } else if (port === '22') {
          active.push(out('sshd       512    root    3u  IPv4  19002      0t0  TCP 0.0.0.0:22 (LISTEN)'));
        } else {
          active.push(out('(ningún proceso coincide con el filtro)', 'warning'));
        }
        return { lines: active };
      }
      // lsof sin flags: arrancado truncado
      return {
        lines: [
          out('COMMAND    PID      USER   FD   TYPE DEVICE SIZE/OFF NODE NAME'),
          out('systemd      1      root  cwd    DIR   8,1     4096    2 /'),
          out('sshd       512      root    3u   IPv4  19002      0t0  TCP *:22 (LISTEN)'),
          out('mysqld     412     mysql   21u   REG   8,1  1048576 1025 /var/lib/mysql/ib_logfile0'),
        ],
      };
    }

    // ═══ KERNEL / HARDWARE ═════════════════════════
    case 'dmesg': {
      const human = rest.includes('-T');
      const levelIdx = rest.findIndex((a) => a === '-l');
      const levels = levelIdx >= 0 ? (rest[levelIdx + 1] || '').split(',') : [];
      const tailMatch = rest.includes('|'); // improbable aquí
      void human; void tailMatch;
      let rows = [
        'Linux version 5.15.0-lab (gcc 11.4.0) #1 SMP Tue Nov 28 08:00:00 -04 2026',
        'Command line: BOOT_IMAGE=/boot/vmlinuz-5.15.0-lab root=/dev/sda1 ro quiet splash',
        'Memory: 16496728K/16777216K available (14336K kernel code)',
        'ACPI: Added _OSI(Linux-Dell-Video)',
        '[drm] amdgpu kernel modesetting enabled.',
        'EXT4-fs (sda1): mounted filesystem with ordered data mode',
        'Out of memory: Killed process 4099 (java) total-vm:1843200kB, anon-rss:1048576kB',
        'blk_update_request: I/O error, dev sdb, sector 98232 op 0x0: (WRITE)',
      ];
      if (levels.length > 0) {
        const wantErr = levels.some((l) => l.startsWith('err'));
        const wantWarn = levels.some((l) => l.startsWith('warn'));
        rows = rows.filter((l) => (wantErr && /error|out of memory|killed/i.test(l)) || (wantWarn && /warn|request/i.test(l)));
      }
      const stamp = (i: number) => human ? `[vie dic  4 08:${String(i).padStart(2, '0')}:00] ` : `[    ${i}.123456] `;
      return { lines: rows.map((l, i) => out(stamp(i) + l, /error|out of memory|killed/i.test(l) ? 'error' : /warn|request/i.test(l) ? 'warning' : 'output')) };
    }
    case 'sysctl': {
      const writeIdx = rest.indexOf('-w');
      const loadAll = rest.includes('-p');
      if (loadAll) {
        return {
          lines: [
            out('net.ipv4.ip_forward = 1'),
            out('vm.swappiness = 10'),
            out('fs.file-max = 1048576'),
            out('net.core.somaxconn = 4096'),
          ],
        };
      }
      if (writeIdx >= 0) {
        const kv = rest[writeIdx + 1] || '';
        const m = kv.match(/^([\w.]+)\s*=\s*(.+)$/);
        if (!m) return err('sysctl: formato inválido. Use: sysctl -w net.ipv4.ip_forward=1');
        return { lines: [out(`${m[1]} = ${m[2]}`, 'success')] };
      }
      const key = rest.find((a) => !a.startsWith('-'));
      const table: Record<string, string> = {
        'net.ipv4.ip_forward': '0',
        'vm.swappiness': '10',
        'fs.file-max': '1048576',
        'net.core.somaxconn': '4096',
        'kernel.hostname': 'upta-terminal-lab',
        'vm.overcommit_memory': '0',
      };
      if (key) {
        const value = table[key];
        if (value === undefined) return err(`sysctl: "${key}" is an unknown key`);
        return { lines: [out(`${key} = ${value}`)] };
      }
      return { lines: Object.entries(table).map(([k, v]) => out(`${k} = ${v}`)) };
    }
    case 'free': {
      const human = rest.includes('-h');
      const gib = (n: number) => human ? `${(n / 1024).toFixed(1)}Gi` : String(Math.round(n * 1024));
      return {
        lines: [
          out(human
            ? '               total        used        free      shared  buff/cache   available'
            : '               total        used        free      shared  buff/cache   available'),
          out(`Mem:        ${gib(15872).padStart(8)}  ${gib(6100).padStart(8)}  ${gib(4200).padStart(8)}     ${human ? '120Mi' : '122880'}   ${gib(5572).padStart(8)}   ${gib(9100).padStart(8)}`),
          out(`Swap:       ${gib(975).padStart(8)}  ${human ? '0.0Gi' : '0'}  ${gib(975).padStart(8)}`),
        ],
      };
    }
    case 'uptime':
      return { lines: [out(' 08:42:17 up 126 days,  3:15,  2 users,  load average: 0.42, 0.53, 0.48')] };
    case 'top': {
      if (rest.includes('-b') || rest.includes('-n1')) {
        return {
          lines: [
            out('top - 08:42:17 up 126 days,  2 users,  load average: 0.42, 0.53, 0.48'),
            out('Tasks: 214 total,   2 running, 212 sleeping,   0 stopped,   0 zombie'),
            out('%Cpu(s):  3.2 us,  1.1 sy,  0.0 ni, 95.4 id,  0.3 wa,  0.0 hi,  0.0 si,  0.0 st'),
            out('MiB Mem :  15872.0 total,   4200.5 free,   6100.2 used,   5571.3 buff/cache'),
            out(''),
            out('    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND'),
            out('   4092 estudiante 20   0  304112  42800  18204 R  85.4   0.3  12:44.20 python'),
            out('    412 mysql     20   0 1821440 724200  51400 S   1.8   4.4   0:21.33 mysqld'),
            out('    870 www-data  20   0   55420   9100   4200 S   0.3   0.1   0:01.12 nginx'),
          ],
        };
      }
      return { lines: [out('top - 08:42:17 (vista interactiva simulada). Usa `top -b -n1` para salida por lotes.', 'info')] };
    }
    case 'vmstat':
      return {
        lines: [
          out('procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----'),
          out(' r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st'),
          out(' 2  0      0 4300800 152300 5571300    0    0     4    18  320  540  3  1 95  1  0'),
        ],
      };
    case 'iostat':
      return {
        lines: [
          out('Linux 5.15.0-lab (upta-terminal-lab) \t2026-12-04 \t_x86_64_\t(4 CPU)'),
          out(''),
          out('avg-cpu:  %user   %nice %system %iowait  %steal   %idle'),
          out('           3.21    0.00    1.12    0.30    0.00   95.37'),
          out(''),
          out('Device             tps    kB_read/s    kB_wrtn/s    kB_read    kB_wrtn'),
          out('sda               4.52       182.44       921.18    1836112    9273344'),
          out('sdb               0.31        12.02        45.90     120988     461952'),
        ],
      };
    case 'lscpu':
      return {
        lines: [
          out('Model name:                      Intel(R) Xeon(R) Platinum 8375C CPU @ 2.90GHz'),
          out('CPU(s):                          4'),
          out('Thread(s) per core:              2'),
          out('Core(s) per socket:              2'),
          out('Socket(s):                       1'),
          out('Hypervisor vendor:               Microsoft'),
          out('Virtualization type:             full'),
          out('L1d cache:                       128 KiB'),
          out('L2 cache:                        2 MiB'),
          out('L3 cache:                        30 MiB'),
        ],
      };

    // ═══ UTILIDADES BASE ═══════════════════════════
    case 'hostname':
      return { lines: [out('upta-terminal-lab')] };
    case 'hostnamectl':
      return {
        lines: [
          out('   Static hostname: upta-terminal-lab'),
          out('         Icon name: computer-vm'),
          out('           Chassis: vm'),
          out('        Machine ID: 8f3a2c1d4e5b6a708192a3b4c5d6e7f8'),
          out('           Boot ID: 1a2b3c4d5e6f708192a3b4c5d6e7f8a9'),
          out('  Operating System: Ubuntu 22.04.3 LTS'),
          out('            Kernel: Linux 5.15.0-lab'),
          out('      Architecture: x86-64'),
        ],
      };
    case 'echo':
      return null; // manejado en execStage (soporta $?)
    case 'env':
      return {
        lines: [
          out('SHELL=/bin/bash'),
          out('USER=estudiante'),
          out('HOME=/home/estudiante'),
          out('PATH=/usr/local/bin:/usr/bin:/bin:/usr/games'),
          out('TERM=xterm-256color'),
          out('LANG=es_VE.UTF-8'),
          out('EDITOR=vim'),
        ],
      };
    case 'printenv': {
      const key = rest[0];
      if (key) {
        const table: Record<string, string> = {
          PATH: '/usr/local/bin:/usr/bin:/bin',
          HOME: '/home/estudiante',
          USER: 'estudiante',
          SHELL: '/bin/bash',
          LANG: 'es_VE.UTF-8',
        };
        return { lines: [out(table[key] ?? '')] };
      }
      return {
        lines: [
          out('SHELL=/bin/bash'),
          out('USER=estudiante'),
          out('HOME=/home/estudiante'),
          out('PATH=/usr/local/bin:/usr/bin:/bin:/usr/games'),
          out('TERM=xterm-256color'),
          out('LANG=es_VE.UTF-8'),
          out('EDITOR=vim'),
        ],
      };
    }
    case 'export':
      return { lines: [] };
    case 'alias':
      return { lines: [out("alias ll='ls -la'"), out("alias grep='grep --color=auto'")] };
    case 'unalias':
      return { lines: [] };
    case 'umask': {
      const value = rest[0];
      if (value) return { lines: [] };
      return { lines: [out('0022')] };
    }
    case 'exit':
    case 'logout':
      return { lines: [out('logout'), out('Sesión de terminal finalizada (simulada).', 'warning')] };
    case 'reset':
      return { lines: [out('__CLEAR__')] };

    // ═══ DOCUMENTACIÓN ═════════════════════════════
    case 'man':
    case 'info': {
      const section = /^\d$/.test(rest[0] || '') ? rest[0] : null;
      const name = rest.find((a, i) => !a.startsWith('-') && !(section && i === 0));
      if (!name) return err(`${cmd}: ¿qué página de manual desea?`);
      const page = MAN_PAGES[name];
      if (page) return { lines: page.map((l) => out(l, 'info')) };
      return {
        lines: [
          out(`${name.toUpperCase()}(${section ?? '1'})\tManual del usuario GNU\t${name.toUpperCase()}(${section ?? '1'})`, 'info'),
          out(''),
          out(`${name}(1) — utilidad del sistema GNU/Linux UPTA`, 'info'),
          out(''),
          out('DESCRIPCIÓN', 'info'),
          out(`  Manual comprimido simulado para «${name}». En un sistema real ejecute: ${cmd} ${name}`),
          out(''),
          out('SEE ALSO', 'info'),
          out('  bash(1), coreutils(1), man-pages(7)'),
        ],
      };
    }
    case 'whatis': {
      const name = rest.find((a) => !a.startsWith('-'));
      if (!name) return err('whatis: falta el nombre del comando');
      const known = MAN_PAGES[name];
      return { lines: [out(known ? known[1] : `${name} (1) - utilidad del sistema (página de manual simulada)`)] };
    }
    case 'apropos': {
      const q = (rest.find((a) => !a.startsWith('-')) || '').toLowerCase();
      const hits = Object.entries(MAN_PAGES)
        .filter(([k, v]) => k.includes(q) || v.join(' ').toLowerCase().includes(q))
        .map(([k, v]) => `${k} (1) - ${v[1].split('—').pop()?.trim() ?? v[1]}`);
      return { lines: hits.length ? hits.map((l) => out(l)) : [out(`apropos: no se encontraron coincidencias para «${q}»`, 'warning')] };
    }

    // ═══ RUTAS Y NOMBRES ═══════════════════════════
    case 'basename': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('basename: falta operando');
      const suffix = rest.filter((a) => !a.startsWith('-'))[1];
      let base = target.replace(/\/+$/, '').split('/').pop() || '';
      if (suffix && base.endsWith(suffix)) base = base.slice(0, -suffix.length);
      return { lines: [out(base)] };
    }
    case 'dirname': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('dirname: falta operando');
      const d = target.replace(/\/+$/, '').split('/').slice(0, -1).join('/');
      return { lines: [out(d === '' ? '.' : d)] };
    }
    case 'readlink': {
      const canonical = rest.includes('-f');
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('readlink: falta operando');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`readlink: ${target}: No existe`);
      if (canonical) return { lines: [out(resolved.fullPath)] };
      const symbolic = (resolved.node.content || '').startsWith('[symlink') ? (resolved.node.content || '').split('→')[1]?.trim().replace(/]$/, '') : resolved.fullPath;
      return { lines: [out(symbolic || resolved.fullPath)] };
    }

    // ═══ PROCESAMIENTO DE TEXTO ════════════════════
    case 'tac': {
      if (stdin) return { lines: [...stdin].reverse().map((l) => out(l)) };
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('tac: falta operando');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node || resolved.node.type !== 'file') return err(`tac: ${target}: No existe el fichero`);
      return { lines: (resolved.node.content || '').split('\n').reverse().map((l) => out(l)) };
    }
    case 'tr': {
      const deleteMode = rest.includes('-d');
      const squeeze = rest.includes('-s');
      const positional = rest.filter((a) => !a.startsWith('-'));
      const from = positional[0] || '';
      const to = positional[1] || '';
      const expand = (spec: string): string[] => {
        const result: string[] = [];
        for (let i = 0; i < spec.length; i++) {
          if (spec[i + 1] === '-' && spec[i + 2]) {
            const a = spec.charCodeAt(i); const b = spec.charCodeAt(i + 2);
            for (let c = a; c <= b; c++) result.push(String.fromCharCode(c));
            i += 2;
          } else if (spec.startsWith('[:lower:]', i)) { result.push(...'abcdefghijklmnopqrstuvwxyz'); i += 8; }
          else if (spec.startsWith('[:upper:]', i)) { result.push(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'); i += 8; }
          else if (spec.startsWith('[:digit:]', i)) { result.push(...'0123456789'); i += 8; }
          else { result.push(spec[i]); }
        }
        return result;
      };
      const src = stdin ? stdin.join('\n') : (positional[2] ? positional.slice(2).join(' ') : '');
      if (!src && !stdin) {
        const resolved = resolveLabPath(vfs, cwd, positional[2] || '');
        if (resolved.node?.type === 'file') {
          return { lines: [out((resolved.node.content || ''))] };
        }
      }
      let text = src;
      if (deleteMode) {
        const del = new Set(expand(from));
        text = [...text].filter((ch) => !del.has(ch)).join('');
      } else {
        const fromChars = expand(from);
        const toChars = expand(to);
        const map = new Map<string, string>();
        fromChars.forEach((ch, i) => map.set(ch, toChars[Math.min(i, toChars.length - 1)] ?? ''));
        text = [...text].map((ch) => map.get(ch) ?? ch).join('');
      }
      if (squeeze) text = text.replace(/(.)\1{2,}/g, '$1$1');
      return { lines: text.split('\n').map((l) => out(l)) };
    }
    case 'paste': {
      const delim = rest.includes('-d') ? (rest[rest.indexOf('-d') + 1] || '\t') : '\t';
      const files = rest.filter((a, i) => !a.startsWith('-') && rest[i - 1] !== '-d');
      const contents = files.map((f) => {
        const resolved = resolveLabPath(vfs, cwd, f);
        return resolved.node?.type === 'file' ? (resolved.node.content || '').split('\n') : [`paste: ${f}: No existe`];
      });
      if (contents.length === 0) {
        return { lines: (stdin || []).map((l) => out(l)) };
      }
      const max = Math.max(...contents.map((c) => c.length));
      const lines: string[] = [];
      for (let i = 0; i < max; i++) lines.push(contents.map((c) => c[i] ?? '').join(delim));
      return { lines: lines.map((l) => out(l)) };
    }
    case 'diff': {
      const unified = rest.includes('-u');
      const files = rest.filter((a) => !a.startsWith('-'));
      if (files.length < 2) return err('diff: faltan operandos (diff archivo1 archivo2)');
      const [a, b] = files;
      const ra = resolveLabPath(vfs, cwd, a).node;
      const rb = resolveLabPath(vfs, cwd, b).node;
      if (!ra || ra.type !== 'file') return err(`diff: ${a}: No existe el fichero`);
      if (!rb || rb.type !== 'file') return err(`diff: ${b}: No existe el fichero`);
      const la = (ra.content || '').split('\n');
      const lb = (rb.content || '').split('\n');
      if (la.join('\n') === lb.join('\n')) return { lines: [] }; // exit 0: sin diferencias
      const lines: TerminalLine[] = [];
      if (unified) {
        lines.push(out(`--- ${a}\t2026-12-04 08:00:00.000000000 -0400`));
        lines.push(out(`+++ ${b}\t2026-12-04 08:05:00.000000000 -0400`));
        lines.push(out('@@ -1,' + la.length + ' +1,' + lb.length + ' @@'));
      }
      const max = Math.max(la.length, lb.length);
      for (let i = 0; i < max; i++) {
        const x = la[i]; const y = lb[i];
        if (x === y) { if (unified) lines.push(out(' ' + (x ?? ''))); continue; }
        if (unified) {
          if (x !== undefined) lines.push(out('-' + x, 'error'));
          if (y !== undefined) lines.push(out('+' + y, 'success'));
        } else {
          if (x !== undefined) { lines.push(out(`${i + 1}d${i}`)); lines.push(out('< ' + x)); }
          if (y !== undefined) { lines.push(out(`${i}a${i + 1}`)); lines.push(out('> ' + y)); }
        }
      }
      return { lines, error: false }; // diff retorna 1 cuando hay diferencias; se refleja con exitCode en el ejecutor
    }
    case 'comm': {
      const suppress = rest.filter((a) => /^-[123]+$/.test(a)).join('');
      const files = rest.filter((a) => !a.startsWith('-'));
      if (files.length < 2) return err('comm: faltan operandos (comm archivo1 archivo2)');
      const [a, b] = files;
      const la = (resolveLabPath(vfs, cwd, a).node?.content || '').split('\n').sort();
      const lb = (resolveLabPath(vfs, cwd, b).node?.content || '').split('\n').sort();
      const onlyA: string[] = []; const onlyB: string[] = []; const both: string[] = [];
      const setB = new Map<string, number>();
      lb.forEach((l) => setB.set(l, (setB.get(l) || 0) + 1));
      const used = new Set<string>();
      for (const l of la) {
        if ((setB.get(l) || 0) > 0 && !used.has(l)) { both.push(l); used.add(l); setB.set(l, (setB.get(l) || 0) - 1); }
        else onlyA.push(l);
      }
      for (const l of lb) {
        if ((setB.get(l) || 0) > 0) { setB.set(l, (setB.get(l) || 0) - 1); }
        else if (!used.has(l)) onlyB.push(l);
      }
      const wantA = !suppress.includes('1');
      const wantB = !suppress.includes('2');
      const wantBoth = !suppress.includes('3');
      const lines: string[] = [];
      for (const l of onlyA) if (wantA) lines.push(l);
      for (const l of onlyB) if (wantB) lines.push('\t' + l);
      for (const l of both) if (wantBoth) lines.push('\t\t' + l);
      return { lines: lines.map((l) => out(l)) };
    }
    case 'jq': {
      const filter = rest.find((a) => !a.startsWith('-')) || '.';
      const target = rest.filter((a) => !a.startsWith('-'))[1];
      let jsonText: string | null = stdin ? stdin.join('\n') : null;
      if (target) {
        const resolved = resolveLabPath(vfs, cwd, target);
        if (!resolved.node || resolved.node.type !== 'file') return err(`jq: no se puede abrir '${target}'`);
        jsonText = resolved.node.content || 'null';
      }
      if (!jsonText) return err('jq: (standard input) no disponible');
      try {
        const data = JSON.parse(jsonText);
        const extract = (obj: unknown, path: string[]): unknown => {
          let cur: unknown = obj;
          for (const key of path) {
            if (cur === null || typeof cur !== 'object') return undefined;
            cur = (cur as Record<string, unknown>)[key];
          }
          return cur;
        };
        const cleaned = filter.replace(/^\./, '').split('.').filter(Boolean);
        const value = cleaned.length === 0 ? data : extract(data, cleaned);
        return { lines: [out(JSON.stringify(value, null, 2) ?? 'null')] };
      } catch {
        return err('jq: entrada no es JSON válido');
      }
    }
    case 'locate': {
      const q = (rest.find((a) => !a.startsWith('-')) || '').toLowerCase();
      if (!q) return err('locate: falta el patrón');
      const results: string[] = [];
      const walk = (node: VFSNode, p: string) => {
        if (node.name.toLowerCase().includes(q)) results.push(p);
        if (node.children) for (const [name, child] of node.children) walk(child, `${p}/${name}`);
      };
      walk(vfs, '');
      return { lines: results.length ? results.slice(0, 40).map((r) => out(r.replace(/^\//, '/'))) : [out(`locate: no se encontró «${q}» (¿ejecutó updatedb?)`, 'warning')] };
    }

    // ═══ PERMISOS / USUARIOS ═══════════════════════
    case 'chgrp': {
      const group = rest.find((a) => !a.startsWith('-'));
      const target = rest.filter((a) => !a.startsWith('-'))[1];
      if (!group || !target) return err('chgrp: falta grupo u operando');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`chgrp: no se puede acceder a '${target}'`);
      resolved.node.group = group;
      resolved.node.userCreated = true;
      return { lines: [] };
    }
    case 'groupadd': {
      const name = rest.find((a) => !a.startsWith('-') && a !== '-g');
      if (!name) return err('groupadd: falta nombre de grupo');
      const node = findNode(vfs, '/etc/group');
      if (node) {
        if (!new RegExp(`^${name}:`, 'm').test(node.content || '')) {
          node.content = (node.content || '') + `\n${name}:x:${1007 + (node.content?.split('\n').length ?? 0)}:`;
          node.size = node.content.length;
        }
      }
      return { lines: [] };
    }
    case 'groupdel': {
      const name = rest.find((a) => !a.startsWith('-'));
      if (!name) return err('groupdel: falta nombre de grupo');
      const node = findNode(vfs, '/etc/group');
      if (node) {
        node.content = (node.content || '').split('\n').filter((l) => !l.startsWith(`${name}:`)).join('\n');
        node.size = node.content.length;
      }
      return { lines: [] };
    }
    case 'passwd': {
      const name = rest.find((a) => !a.startsWith('-')) || 'estudiante';
      if (rest.includes('-l')) return { lines: [out(`passwd: password expiry information changed.\npasswd: account locked for ${name}`, 'warning')] };
      if (rest.includes('-u')) return { lines: [out(`passwd: password expiry information changed.\npasswd: account unlocked for ${name}`)] };
      return { lines: [out(`Cambiando la contraseña del usuario ${name}.`), out('Nueva contraseña: (simulado — sin cambios)', 'info')] };
    }
    case 'chattr': {
      const spec = rest.find((a) => /^[+-][a-z]+$/.test(a));
      const target = rest.filter((a) => !a.startsWith('-') && a !== spec)[1] ?? rest.filter((a) => !a.startsWith('-'))[1];
      if (!spec || !target) return err('chattr: uso: chattr +i archivo');
      return { lines: [] };
    }
    case 'lsattr':
      return { lines: [out('----i---------e------- ./critico.conf')] };
    case 'service': {
      const name = rest[0];
      const action = rest[1] || 'status';
      if (!name) return err('service: falta el nombre del servicio');
      return execSystemCommand(['systemctl', action, name], ctx);
    }

    // ═══ PLANIFICACIÓN ═════════════════════════════
    case 'crontab': {
      if (rest.includes('-l')) {
        return { lines: [out('# ┌───────────── minuto (0 - 59)'), out('# │ ┌───────────── hora (0 - 23)'), out('# │ │ ┌───────────── día del mes (1 - 31)'), out('# │ │ │ ┌───────────── mes (1 - 12)'), out('# │ │ │ │ ┌───────────── día de la semana (0 - 6)'), out('# │ │ │ │ │'), out('0 3 * * * /home/estudiante/auditoria.sh > /var/log/auditoria.log 2>&1')] };
      }
      if (rest.includes('-e')) {
        return { lines: [out('crontab: no crontab for estudiante - using an empty one (simulado)', 'info'), out('crontab: installing new crontab', 'success')] };
      }
      if (rest.includes('-r')) {
        return { lines: [] };
      }
      return err('crontab: use -l (listar), -e (editar) o -r (eliminar)');
    }
    case 'at':
      return { lines: [out("warning: commands will be executed using /bin/sh", 'warning'), out('job 7 at Fri Dec  4 09:00:00 2026')] };
    case 'watch': {
      const nIdx = rest.indexOf('-n');
      const interval = nIdx >= 0 ? rest[nIdx + 1] : '2';
      const cmdStr = rest.filter((a, i) => !a.startsWith('-') && !(nIdx >= 0 && i === nIdx + 1)).join(' ');
      return { lines: [out(`Every ${interval},0s: ${cmdStr || '(sin comando)'} \t\tupta-terminal-lab: Fri Dec 4 08:42:17 2026`, 'info'), out('(watch simulado: una sola captura)', 'info')] };
    }
    case 'nohup': {
      const target = rest[0];
      if (!target) return err('nohup: falta el comando a ejecutar');
      const inner = execSystemCommand(rest, ctx) ?? execStage(rest, ctx);
      return { lines: [...inner.lines, out('nohup: salida añadida a «nohup.out»', 'info')] };
    }

    // ═══ EDITORES ══════════════════════════════════
    case 'nano':
    case 'vim':
    case 'vi': {
      const target = rest.find((a) => !a.startsWith('-'));
      return { lines: [out(`${cmd}: editor interactivo simulado. ${target ? `Para editar «${target}» use: echo "contenido" > ${target}` : 'Indique un archivo.'}`, 'info')] };
    }

    default:
      return null;
  }
}

// ═══════════════════════════════════════════════════════════
// 🛡️ COMANDOS AVANZADOS / SYSADMIN
// id getent usermod chage visudo last who setfacl getfacl dig mtr
// (los bloques de red y systemd viven dentro de execSystemCommand)
// ═══════════════════════════════════════════════════════════

function humanSizeDecimal(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${bytes} B`;
}

function dirSizeOf(node: VFSNode): number {
  if (node.type === 'file') return node.size;
  let total = 0;
  if (node.children) {
    for (const [, child] of node.children) total += dirSizeOf(child);
  }
  return total;
}

function permBaseToRwx(perms: string): { user: string; group: string; other: string } {
  const s = perms.length >= 10 ? perms.slice(1, 10) : perms.slice(0, 9);
  return { user: s.slice(0, 3), group: s.slice(3, 6), other: s.slice(6, 9) };
}

function resolveServicesForPort(port: number, state: TerminalState): ServiceStatus {
  switch (port) {
    case 22: return state.services.ssh;
    case 80:
    case 443: return state.services.nginx;
    case 25:
    case 587: return state.services.postfix;
    case 3306: return state.services.mysql;
    case 53: return 'active';
    default: return 'inactive';
  }
}

const DIG_HOSTS: Record<string, string> = {
  'upta.edu.ve': '192.168.1.10',
  'www.upta.edu.ve': '192.168.1.10',
  'mail.upta.edu.ve': '192.168.1.20',
  'db.upta.local': '10.0.0.15',
  'db-upta.local': '10.0.0.15',
  'localhost': '127.0.0.1',
  'vpn.upta.edu.ve': '192.168.1.100',
};

function pseudoIp(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return `198.51.100.${(h % 200) + 20}`;
}

const MAN_PAGES: Record<string, string[]> = {
  pwd: ['PWD(1)', 'pwd — muestra el nombre del directorio actual', 'Uso: pwd [-P]'],
  ls: ['LS(1)', 'ls — lista el contenido de directorios', 'Uso: ls [-la] [ARCHIVO...]'],
  grep: ['GREP(1)', 'grep — imprime líneas que coinciden con un patrón', 'Uso: grep [-ivcn] PATRÓN [ARCHIVO...]'],
  sed: ['SED(1)', 'sed — editor de flujos para filtrar y transformar texto', "Uso: sed 's/a/b/g' [ARCHIVO]"],
  awk: ['AWK(1)', 'awk — procesamiento de patrones y texto', "Uso: awk -F: '{print $1}' [ARCHIVO]"],
  chmod: ['CHMOD(1)', 'chmod — cambia los bits de modo de acceso de un archivo', 'Uso: chmod 755 archivo · chmod +x archivo'],
  chown: ['CHOWN(1)', 'chown — cambia el propietario y grupo de un archivo', 'Uso: chown usuario:grupo archivo'],
  useradd: ['USERADD(8)', 'useradd — crea un nuevo usuario', 'Uso: useradd -m -s /bin/bash usuario'],
  usermod: ['USERMOD(8)', 'usermod — modifica una cuenta existente', 'Uso: usermod -aG grupo usuario'],
  chage: ['CHAGE(1)', 'chage — administra políticas de expiración de contraseñas', 'Uso: chage -l usuario · chage -M 90 usuario'],
  visudo: ['VISUDO(8)', 'visudo — edita /etc/sudoers validando la sintaxis', 'Uso: visudo · visudo -c'],
  setfacl: ['SETFACL(1)', 'setfacl — fija listas de control de acceso (ACL)', 'Uso: setfacl -m u:ana:rx archivo'],
  getfacl: ['GETFACL(1)', 'getfacl — muestra listas de control de acceso (ACL)', 'Uso: getfacl archivo'],
  getent: ['GETENT(1)', 'getent — consulta bases de datos del sistema', 'Uso: getent passwd [usuario] · getent group [grupo]'],
  last: ['LAST(1)', 'last — muestra el historial de inicios de sesión (/var/log/wtmp)', 'Uso: last -n 10 [usuario]'],
  who: ['WHO(1)', 'who — muestra quién está conectado al sistema', 'Uso: who -u'],
  id: ['ID(1)', 'id — muestra UID, GID y grupos del usuario', 'Uso: id [usuario]'],
  systemctl: ['SYSTEMCTL(1)', 'systemctl — controlar el sistema y los servicios (systemd)', 'Uso: systemctl [status|start|stop|restart|enable] servicio'],
  journalctl: ['JOURNALCTL(1)', 'journalctl — consulta el diario de systemd', 'Uso: journalctl -u servicio -n 20 · journalctl -p err -b'],
  ip: ['IP(8)', 'ip — muestra / manipula enrutamiento, dispositivos y túneles', 'Uso: ip -br a · ip route show'],
  ss: ['SS(8)', 'ss — vuelca estadísticas de sockets', 'Uso: ss -tuln · ss -tulnp'],
  dig: ['DIG(1)', 'dig — utilidad de búsqueda DNS', 'Uso: dig +short upta.edu.ve · dig @8.8.8.8 upta.edu.ve MX'],
  curl: ['CURL(1)', 'curl — transferir datos desde o hacia un servidor', 'Uso: curl -I -L -s https://host · curl -o f URL'],
  nc: ['NC(1)', 'nc — navaja suiza de redes TCP/UDP', 'Uso: nc -zv host 22 80 443'],
  mtr: ['MTR(8)', 'mtr — diagnóstico de red (ping + traceroute)', 'Uso: mtr -r -c 10 host'],
  tar: ['TAR(1)', 'tar — archivador', 'Uso: tar -czvf respaldo.tar.gz directorio/'],
  df: ['DF(1)', 'df — informa el espacio en disco de los sistemas de archivos', 'Uso: df -hT'],
  du: ['DU(1)', 'du — calcula el tamaño de archivos y directorios', 'Uso: du -sh /var/*'],
  lsblk: ['LSBLK(8)', 'lsblk — muestra dispositivos de bloque y montajes', 'Uso: lsblk -f'],
  lsof: ['LSOF(8)', 'lsof — lista descriptores de archivos abiertos', 'Uso: lsof +D /var/log · lsof -i :3306'],
  dmesg: ['DMESG(1)', 'dmesg — mensajes del búfer del kernel', 'Uso: dmesg -T -l err,warn'],
  sysctl: ['SYSCTL(8)', 'sysctl — lee/ajusta parámetros del kernel', 'Uso: sysctl -w net.ipv4.ip_forward=1'],
  ps: ['PS(1)', 'ps — muestra instantánea de los procesos activos', 'Uso: ps aux --sort=-%mem | head -n 6'],
};

function execAdvancedCommand(args: string[], ctx: ExecCtx): StageResult | null {
  const { state, cwd } = ctx;
  const vfs = state.vfs;
  const cmd = args[0];
  const rest = args.slice(1);
  const out = (content: string, type: TerminalLine['type'] = 'output'): TerminalLine =>
    ({ type, content });
  const err = (content: string): StageResult => ({ lines: [out(content, 'error')], error: true });

  switch (cmd) {
    // ═══ RED / AUDITORÍA (utilidades simuladas) ═══
    case 'nmap': {
      const target = rest.find((a) => !a.startsWith('-')) ?? '192.168.1.1';
      const openPorts: [number, string][] = [
        [22, 'ssh'], [80, 'http'], [25, 'smtp'], [3306, 'mysql'], [443, 'https'],
      ];
      const lines: TerminalLine[] = [
        out(`Starting Nmap 7.94 ( https://nmap.org ) at 2026-12-04 08:48 -04`),
        out(`Nmap scan report for ${target} (${target})`),
        out('Host is up (0.00042s latency).'),
        out('Not shown: 995 closed tcp ports (reset)'),
        out('PORT     STATE SERVICE     VERSION'),
      ];
      for (const [p, svc] of openPorts) {
        const active = resolveServicesForPort(p, state) === 'active' || p === 22 || p === 25;
        lines.push(out(`${String(p).padEnd(9)}${(active ? 'open' : 'closed').padEnd(6)}${svc.padEnd(12)}${active ? 'OpenSSH 8.9p1' : ''}`, active ? 'success' : 'output'));
      }
      lines.push(out(`Nmap done: 1 IP address (1 host up) scanned in 1.24 seconds`));
      return { lines };
    }
    case 'ssh': {
      const target = rest.find((a) => !a.startsWith('-') && a.includes('@')) || rest[rest.length - 1] || '';
      const host = target.includes('@') ? target.split('@')[1] : target;
      if (!host) return err('ssh: falta el destino (usuario@host)');
      return {
        lines: [
          out(`ssh: connect to host ${host} port 22: Connection refused`, 'error'),
          out('(En un laboratorio real se abriría la sesión remota.)', 'info'),
        ],
        error: true,
      };
    }
    case 'traceroute': {
      const target = rest.find((a) => !a.startsWith('-')) ?? 'upta.edu.ve';
      return {
        lines: [
          out(`traceroute to ${target} (${pseudoIp(target.toLowerCase())}), 30 hops max, 60 byte packets`),
          out(' 1  192.168.1.1 (192.168.1.1)  0.412 ms  0.530 ms  0.389 ms'),
          out(' 2  10.0.0.1 (10.0.0.1)  1.211 ms  1.408 ms  1.332 ms'),
          out(` 3  * * *`),
          out(` 4  ${pseudoIp(target.toLowerCase())} (${pseudoIp(target.toLowerCase())})  2.844 ms  3.102 ms  2.902 ms`),
        ],
      };
    }
    case 'nslookup': {
      const target = rest.find((a) => !a.startsWith('-') && a !== '8.8.8.8') ?? 'upta.edu.ve';
      const ip = DIG_HOSTS[target.toLowerCase()] ?? pseudoIp(target.toLowerCase());
      return {
        lines: [
          out('Server:\t\t127.0.0.53'),
          out('Address:\t127.0.0.53#53'),
          out(''),
          out('Non-authoritative answer:'),
          out(`Name:\t${target}`),
          out(`Address: ${ip}`),
        ],
      };
    }
    case 'host': {
      const target = rest.find((a) => !a.startsWith('-')) ?? 'upta.edu.ve';
      const ip = DIG_HOSTS[target.toLowerCase()] ?? pseudoIp(target.toLowerCase());
      return { lines: [out(`${target} has address ${ip}`), out(`${target} mail is handled by 10 mail.${target}.`)] };
    }
    case 'ufw': {
      if (rest[0] === 'status') {
        return {
          lines: [
            out('Status: active'),
            out('To                         Action      From'),
            out('--                         ------      ----'),
            out('22/tcp                     ALLOW       Anywhere'),
            out('443/tcp                    ALLOW       Anywhere'),
            out('3306/tcp                   DENY        Anywhere'),
          ],
        };
      }
      return { lines: [out('ufw: solo se admite «ufw status» en el laboratorio', 'info')] };
    }
    case 'shred': {
      const remove = rest.includes('-u') || rest.includes('-z');
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('shred: falta operando de fichero');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`shred: ${target}: No existe`);
      if (remove) deleteAtPath(vfs, resolved.fullPath);
      else resolved.node.content = '\0\0\0 OVERWRITTEN \0\0\0';
      return { lines: [] };
    }

    // ═══ IDENTIDAD / SESIÓN ═══════════════════════
    case 'id': {
      const target = rest.find((a) => !a.startsWith('-')) || 'estudiante';
      if (target === 'root') {
        return { lines: [out('uid=0(root) gid=0(root) grupos=0(root)')] };
      }
      if (target === 'estudiante') {
        return { lines: [out('uid=1000(estudiante) gid=1000(estudiante) grupos=1000(estudiante),4(adm),27(sudo),33(www-data),1005(auditoria)')] };
      }
      const passwd = findNode(vfs, '/etc/passwd');
      const line = (passwd?.content || '').split('\n').find((l) => l.startsWith(`${target}:`));
      if (!line) return err(`id: '${target}': no such user`);
      const uid = parseInt(line.split(':')[2] || '1001', 10);
      return { lines: [out(`uid=${uid}(${target}) gid=${uid}(${target}) grupos=${uid}(${target}),27(sudo)`)] };
    }
    case 'groups': {
      const target = rest.find((a) => !a.startsWith('-')) || 'estudiante';
      if (target === 'root') return { lines: [out('root : root')] };
      if (target !== 'estudiante') return { lines: [out(`${target} : ${target} sudo`)] };
      return { lines: [out('estudiante : estudiante adm sudo www-data auditoria')] };
    }
    case 'getent': {
      const db = rest[0];
      const key = rest[1];
      if (!db) return err('getent: falta la base de datos (passwd|group|hosts)');
      const readDb = (path: string): string[] =>
        (findNode(vfs, path)?.content || '').split('\n').filter(Boolean);
      if (db === 'passwd') {
        const lines = readDb('/etc/passwd');
        const hit = key ? lines.filter((l) => l.split(':')[0] === key) : lines;
        if (key && hit.length === 0) return err(`getent: no existe la clave '${key}' en passwd`);
        return { lines: hit.map((l) => out(l)) };
      }
      if (db === 'group') {
        const lines = readDb('/etc/group');
        const hit = key ? lines.filter((l) => l.split(':')[0] === key) : lines;
        if (key && hit.length === 0) return err(`getent: no existe la clave '${key}' en group`);
        return { lines: hit.map((l) => out(l)) };
      }
      if (db === 'hosts') {
        return { lines: [out('192.168.1.50   upta-terminal-lab'), out('10.0.0.15      db-upta.local'), out('192.168.1.10   mail.upta.edu.ve')] };
      }
      return err(`getent: base de datos '${db}' no soportada (pruebas: passwd group hosts)`);
    }
    case 'who': {
      const slow = rest.includes('-u');
      if (slow) {
        return {
          lines: [
            out('estudiante pts/0        2026-12-04 09:30   .         2026-12-04 08:42'),
            out('estudiante pts/1        2026-12-04 10:05   00:42     2026-12-04 08:42'),
          ],
        };
      }
      return {
        lines: [
          out('estudiante pts/0        2026-12-04 09:30 (192.168.1.50)'),
          out('estudiante pts/1        2026-12-04 10:05 (192.168.1.50)'),
        ],
      };
    }
    case 'w':
      return {
        lines: [
          out(' 08:42:17 up 126 days,  3:15,  2 users,  load average: 0.42, 0.53, 0.48'),
          out('USER     TTY      FROM             LOGIN@   IDLE   JCPU   PCPU WHAT'),
          out('estudiante pts/0   192.168.1.50    09:30    1:24m  3.21s  0.42s vim auditoria.sh'),
          out('estudiante pts/1   192.168.1.50    10:05    0.00s  0.11s  0.03s ps aux'),
        ],
      };
    case 'last': {
      const nIdx = rest.findIndex((a) => a === '-n');
      const numFlag = rest.find((a) => /^-\d+$/.test(a));
      const limit = nIdx >= 0
        ? parseInt(rest[nIdx + 1] || '10', 10)
        : (numFlag ? parseInt(numFlag.slice(1), 10) : 10);
      const consumed = new Set<number>();
      if (nIdx >= 0) { consumed.add(nIdx); consumed.add(nIdx + 1); }
      const target = rest.find((a, i) => !a.startsWith('-') && !consumed.has(i));
      const rows = [
        'estudiante pts/0        192.168.1.50     Thu Dec  4 09:30   still logged in',
        'estudiante pts/1        192.168.1.50     Thu Dec  4 10:05   still logged in',
        'estudiante pts/0        192.168.1.50     Wed Dec  3 08:12 - 18:44  (10:32)',
        'docente_upta pts/2      192.168.1.100    Tue Dec  2 14:01 - 15:20  (01:19)',
        'estudiante pts/0        192.168.1.50     Tue Dec  2 07:55 - 12:40  (04:45)',
        'root     pts/3          10.0.0.1         Mon Dec  1 22:13 - 22:31  (00:18)',
        'reboot   system boot    5.15.0-lab       Fri Nov 28 08:00   (6+00:42)',
      ];
      const filtered = target ? rows.filter((r) => r.startsWith(target)) : rows;
      return { lines: filtered.slice(0, limit).map((l) => out(l)) };
    }

    // ═══ GESTIÓN DE USUARIOS ═══════════════════════
    case 'usermod': {
      const aGIdx = rest.findIndex((a) => a === '-G' || a === '-aG');
      const sIdx = rest.indexOf('-s');
      const dIdx = rest.indexOf('-d');
      const lock = rest.includes('-L');
      const unlock = rest.includes('-U');
      const positional = rest.filter((a, i) => {
        if (a.startsWith('-')) return false;
        const prev = rest[i - 1];
        if (prev && ['-G', '-aG', '-s', '-d'].includes(prev)) return false;
        return true;
      });
      const name = positional[0];
      if (!name) return err('usermod: falta nombre de usuario');

      if (aGIdx >= 0) {
        const groupArg = rest[aGIdx] === '-aG' ? rest[aGIdx + 1] : rest[aGIdx + 1];
        const groupFile = findNode(vfs, '/etc/group');
        if (groupFile && groupArg) {
          let content = groupFile.content || '';
          for (const g of groupArg.split(',').map((s) => s.trim()).filter(Boolean)) {
            const re = new RegExp(`^${g}:x:(\\d+):(.*)$`, 'm');
            const m = content.match(re);
            if (m) {
              const members = m[2] ? (m[2].split(',').includes(name) ? m[2] : `${m[2]},${name}`) : name;
              content = content.replace(re, `${g}:x:${m[1]}:${members}`);
            } else {
              content = content + `\n${g}:x:${1006 + Math.floor(Math.random() * 50)}:${name}`;
            }
          }
          groupFile.content = content;
          groupFile.size = content.length;
          groupFile.modified = new Date();
        }
      }
      if (sIdx >= 0) {
        const shell = rest[sIdx + 1];
        const passwd = findNode(vfs, '/etc/passwd');
        if (passwd && shell) {
          const content = (passwd.content || '').split('\n').map((l) =>
            l.startsWith(`${name}:`) ? l.replace(/:[^:]*$/, `:${shell}`) : l).join('\n');
          passwd.content = content;
          passwd.size = content.length;
        }
      }
      if (dIdx >= 0) {
        const home = rest[dIdx + 1];
        if (home) return { lines: [out(`usermod: el directorio personal de ${name} se estableció en ${home} (simulado, sin mover archivos).`, 'warning')] };
      }
      if (lock) return { lines: [out(`usermod: contraseña bloqueada para ${name}`, 'warning')] };
      if (unlock) return { lines: [out(`usermod: contraseña desbloqueada para ${name}`)] };
      if (aGIdx === -1 && sIdx === -1 && dIdx === -1 && !lock && !unlock) {
        return err('usermod: no se especificó ninguna operación (-aG, -s, -d, -L, -U)');
      }
      return { lines: [] };
    }
    case 'userdel': {
      const removeHome = rest.includes('-r') || rest.includes('--remove');
      const name = rest.find((a) => !a.startsWith('-'));
      if (!name) return err('userdel: falta nombre de usuario');
      const passwd = findNode(vfs, '/etc/passwd');
      if (passwd) {
        const content = (passwd.content || '').split('\n').filter((l) => !l.startsWith(`${name}:`)).join('\n');
        passwd.content = content;
        passwd.size = content.length;
      }
      if (removeHome) {
        const home = findNode(vfs, '/home');
        if (home?.children) home.children.delete(name);
      }
      return { lines: [] };
    }
    case 'chage': {
      const listFlag = rest.includes('-l');
      const mIdx = rest.indexOf('-M');
      const eIdx = rest.indexOf('-E');
      const name = rest.find((a, i) =>
        !a.startsWith('-') && rest[i - 1] !== '-M' && rest[i - 1] !== '-E'
        && rest[i - 1] !== '-m' && rest[i - 1] !== '-W' && rest[i - 1] !== '-I');
      if (!name) return err('chage: falta nombre de usuario');
      if (listFlag) {
        return {
          lines: [
            out('Último cambio de contraseña\t\t\t: dic 01, 2026'),
            out('La contraseña expira\t\t\t: nunca'),
            out('La contraseña inactiva\t\t\t: nunca'),
            out('La cuenta expira\t\t\t: nunca'),
            out('Número mínimo de días entre cambios\t\t: 0'),
            out('Número máximo de días entre cambios\t\t: 99999'),
            out('Días de aviso antes de que expire\t\t: 7'),
          ],
        };
      }
      if (mIdx >= 0 || eIdx >= 0) {
        return { lines: [out(`chage: política de caducidad actualizada para ${name}`, 'success')] };
      }
      return err('chage: uso: chage -l usuario · chage -M 90 usuario · chage -E AAAA-MM-DD usuario');
    }
    case 'visudo': {
      const check = rest.includes('-c') || rest.includes('--check');
      if (check) return { lines: [out('/etc/sudoers: parsed OK', 'success')] };
      return { lines: [out('visudo: (simulado) /etc/sudoers validado — sintaxis correcta. Sin cambios escritos.', 'success')] };
    }

    // ═══ ACL POSIX ═════════════════════════════════
    case 'setfacl': {
      const mIdx = rest.indexOf('-m');
      const xIdx = rest.indexOf('-x');
      const opIdx = mIdx >= 0 ? mIdx : xIdx;
      const spec = opIdx >= 0 ? rest[opIdx + 1] : undefined;
      const target = rest.filter((a, i) => i !== opIdx && i !== opIdx + 1 && !a.startsWith('-'))[0];
      if (!spec || !target) return err('setfacl: uso: setfacl -m u:ana:rwx archivo · setfacl -x u:ana archivo');
      const parsed = spec.match(/^([ug]):([^:]+):([rwx-]{1,3})$/);
      const removeSpec = xIdx >= 0 ? spec.match(/^([ug]):([^:]+)$/) : null;
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`setfacl: ${target}: No existe el fichero o el directorio`);
      const node = resolved.node;
      if (xIdx >= 0) {
        if (!removeSpec) return err(`setfacl: entrada de ACL inválida: '${spec}'`);
        if (node.acl) delete node.acl[`${removeSpec[1]}:${removeSpec[2]}`];
        node.userCreated = true;
        return { lines: [] };
      }
      if (!parsed) return err(`setfacl: entrada de ACL inválida: '${spec}'`);
      if (!node.acl) node.acl = {};
      node.acl[`${parsed[1]}:${parsed[2]}`] = parsed[3];
      node.userCreated = true;
      return { lines: [] };
    }
    case 'getfacl': {
      const target = rest.find((a) => !a.startsWith('-'));
      if (!target) return err('getfacl: falta operando de fichero');
      const resolved = resolveLabPath(vfs, cwd, target);
      if (!resolved.node) return err(`getfacl: ${target}: No existe el fichero o el directorio`);
      const node = resolved.node;
      const base = permBaseToRwx(node.permissions);
      const lines: TerminalLine[] = [
        out(`# file: ${target.replace(/^\//, '')}`),
        out(`# owner: ${node.owner}`),
        out(`# group: ${node.group}`),
        out(`user::${base.user}`),
        out(`group::${base.group}`),
        out(`other::${base.other}`),
      ];
      if (node.acl) {
        for (const [k, v] of Object.entries(node.acl)) {
          const [kind, who] = k.split(':');
          lines.push(out(`${kind === 'u' ? 'user' : 'group'}:${who}:${v}`));
        }
        const allRwx = [...Object.values(node.acl), base.user, base.group].join('');
        lines.push(out(`mask::${allRwx.includes('w') ? 'rw-' : allRwx.includes('r') ? 'r--' : '---'}`));
      }
      return { lines };
    }

    // ═══ DNS / DIAGNÓSTICO ═════════════════════════
    case 'dig': {
      const short = rest.includes('+short');
      const atServerIdx = rest.findIndex((a) => a.startsWith('@'));
      const server = atServerIdx >= 0 ? rest[atServerIdx].slice(1) : '127.0.0.53';
      const name = rest.find((a) => !a.startsWith('-') && !a.startsWith('@')
        && !['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA'].includes(a.toUpperCase()) && a !== '+short');
      if (!name) return err('dig: falta el nombre de host');
      const rtype = rest.find((a) => ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA'].includes(a.toUpperCase()))?.toUpperCase() || 'A';
      const answer = DIG_HOSTS[name.toLowerCase()] ?? pseudoIp(name.toLowerCase());
      if (short) {
        if (rtype === 'MX') return { lines: [out(`10 mail.${name.toLowerCase()}.`)] };
        if (rtype === 'NS') return { lines: [out(`ns1.${name.toLowerCase()}.`), out(`ns2.${name.toLowerCase()}.`)] };
        return { lines: [out(answer)] };
      }
      const qid = Math.floor(Math.random() * 60000);
      const lines: TerminalLine[] = [
        out(`; <<>> DiG 9.18.18-1ubuntu1-Ubuntu <<>> ${name} ${rtype}${atServerIdx >= 0 ? ' @' + server : ''}`),
        out(';; global options: +cmd'),
        out(';; Got answer:'),
        out(`;; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: ${qid}`),
        out(';; flags: qr rd ra; QUERY: 1, ANSWER: 1, AUTHORITY: 0, ADDITIONAL: 1'),
        out(''),
        out(';; QUESTION SECTION:'),
        out(`;${name}.\t\t\tIN\t${rtype}`),
        out(''),
        out(';; ANSWER SECTION:'),
      ];
      if (rtype === 'MX') {
        lines.push(out(`${name}.\t\t300\tIN\tMX\t10 mail.${name}.`));
      } else if (rtype === 'NS') {
        lines.push(out(`${name}.\t\t300\tIN\tNS\tns1.${name}.`));
        lines.push(out(`${name}.\t\t300\tIN\tNS\tns2.${name}.`));
      } else {
        lines.push(out(`${name}.\t\t300\tIN\tA\t${answer}`));
      }
      lines.push(out(''));
      lines.push(out(';; Query time: 18 msec'));
      lines.push(out(`;; SERVER: ${server}#53(${server}) (UDP)`));
      lines.push(out(';; WHEN: Thu Dec 04 08:42:17 -04 2026'));
      lines.push(out(';; MSG SIZE  rcvd: 57'));
      return { lines };
    }
    case 'mtr': {
      const report = rest.includes('-r') || rest.includes('--report');
      const target = rest.find((a) => !a.startsWith('-')) ?? 'upta.edu.ve';
      const ip = DIG_HOSTS[target.toLowerCase()] ?? pseudoIp(target.toLowerCase());
      const lines: TerminalLine[] = [
        out('Start: 2026-12-04T08:42:13-0400'),
        out('HOST: upta-terminal-lab               Loss%   Snt   Last   Avg  Best  Wrst StDev'),
        out('  1.|-- 192.168.1.1                   0.0%    10    0.4   0.5   0.3   0.9   0.2'),
        out('  2.|-- 10.0.0.1                      0.0%    10    1.2   1.4   1.1   2.1   0.3'),
        out('  3.|-- ???                          100.0%    10    0.0   0.0   0.0   0.0   0.0'),
        out(`  4.|-- ${ip.padEnd(28)}    0.0%    10    2.8   3.1   2.7   4.2   0.5`),
      ];
      if (!report) lines.push(out('(mtr interactivo simulado; usa -r para informe)', 'info'));
      return { lines };
    }

    default:
      return null;
  }
}

// ─── Expansión de historial: !! y !N ─────────────────
function expandHistory(input: string, history: string[]): string | null {
  if (input === '!!') return history.length ? history[history.length - 1] : null;
  const m = input.match(/^!(\d+)$/);
  if (m) {
    const idx = parseInt(m[1], 10) - 1;
    return idx >= 0 && idx < history.length ? history[idx] : null;
  }
  return null;
}

// ─── Ejecución de un segmento de pipeline completo ─────
// Devuelve las líneas, el cwd resultante y si falló.
function runPipeline(
  state: TerminalState,
  segment: string,
  baseCwd: string,
  sharedServices: ServiceState,
  sharedKilled: number[],
  sharedExitCode: { value: number },
): { output: TerminalLine[]; cwd: string; exitCode: number } {
  const { stages, redirect } = parsePipeline(segment);
  if (stages.length === 0) {
    return { output: [], cwd: baseCwd, exitCode: 0 };
  }

  const shared = {
    state: {
      ...state,
      services: sharedServices,
      killedPids: sharedKilled,
    },
  };

  let stdin: string[] | null = null;
  let lastStageOutput: TerminalLine[] = [];
  let exitCode = 0;
  let stageCwd = baseCwd;

  for (let i = 0; i < stages.length; i++) {
    const args = stages[i];
    if (args.length === 0) continue;

    const ctx: ExecCtx = {
      state: shared.state,
      cwd: stageCwd,
      stdin: i === 0 ? null : stdin,
    };

    // Orden de resolución: avanzados/sysadmin → sistema → estándar
    let result = execAdvancedCommand(args, ctx);
    if (result === null) result = execSystemCommand(args, ctx);
    if (result === null) result = execStage(args, ctx);

    if (result.error) { exitCode = 1; }
    if (result.newCwd) { stageCwd = result.newCwd; }

    lastStageOutput = result.lines;
    // La tubería transporta TODA la salida. Antes se descartaban las líneas
    // rojas, así que `grep "ERROR" archivo | wc -l` recibía 0 líneas.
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
      lastStageOutput = [...lastStageOutput.filter((l) => l.type === 'error'),
        { type: 'error', content: `bash: ${redirect.target}: No existe el fichero o el directorio` }];
      exitCode = 1;
    } else {
      const text = lastStageOutput.map((l) => l.content).join('\n');
      const existing = parent.children!.get(fileName);
      if (redirect.mode === '>>' && existing && existing.type === 'file') {
        existing.content = (existing.content || '') + (existing.content ? '\n' : '') + text;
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
      // Con redirección, la salida no va a pantalla (salvo errores)
      lastStageOutput = lastStageOutput.filter((l) => l.type === 'error');
    }
  }

  sharedExitCode.value = exitCode;
  return { output: lastStageOutput, cwd: stageCwd, exitCode };
}

export function executeCommand(state: TerminalState, rawInput: string): CommandResult {
  const trimmed = rawInput.trim();
  const output: TerminalLine[] = [];
  let newCwd = state.cwd;
  const newServices = { ...state.services };
  const newKilled = [...state.killedPids];
  const sharedExitCode = { value: 0 };

  const failAll = (failed: boolean, exitCode: number): CommandResult => ({
    output, newCwd, newVfs: state.vfs, services: newServices,
    killedPids: newKilled, failed, exitCode,
  });

  if (!trimmed) {
    output.push({ type: 'output', content: '' });
    return failAll(false, 0);
  }

  // ─── Expansión de historial (!! y !N) ───────────────
  const expanded = expandHistory(trimmed, state.commandHistory);
  const normalized = expanded ?? trimmed;
  if (expanded) {
    output.push({ type: 'info', content: expanded });
  }

  // ─── Grupo de comandos { cmd1; cmd2; } > archivo ────
  const braceMatch = normalized.match(/^\{\s*([^}]+)\}\s*(>>?\s*\S+)?\s*$/);
  if (braceMatch) {
    const inner = braceMatch[1];
    const redirect = braceMatch[2];
    const segments = inner.split(/;+/).map((s) => s.trim()).filter(Boolean);
    let acc: TerminalLine[] = [];
    let braceCwd = newCwd;
    let hadError = false;
    for (const seg of segments) {
      const sub = runPipeline(
        { ...state, services: newServices, killedPids: newKilled, lastExitCode: sharedExitCode.value },
        seg, braceCwd, newServices, newKilled, sharedExitCode,
      );
      acc = acc.concat(sub.output);
      braceCwd = sub.cwd;
      if (sub.exitCode !== 0) hadError = true;
    }
    newCwd = braceCwd;
    if (redirect) {
      const m = redirect.match(/^(>>?)\s*(\S+)$/);
      const target = m ? m[2] : '';
      const mode = m && m[1] === '>>' ? '>>' : '>';
      if (target) {
        const parentPath = target.includes('/')
          ? target.split('/').slice(0, -1).join('/') || '/'
          : '.';
        const fileName = target.split('/').pop()!;
        const parent = parentPath === '.'
          ? findNode(state.vfs, newCwd)
          : resolveLabPath(state.vfs, newCwd, parentPath).node;
        if (!parent || parent.type !== 'directory') {
          acc.push({ type: 'error', content: `bash: ${target}: No existe el fichero o el directorio` });
          hadError = true;
        } else {
          const text = acc.map((l) => l.content).join('\n');
          const existing = parent.children!.get(fileName);
          if (mode === '>>' && existing && existing.type === 'file') {
            existing.content = (existing.content || '') + (existing.content ? '\n' : '') + text;
            existing.size = existing.content.length;
            existing.userCreated = true;
          } else {
            parent.children!.set(fileName, {
              type: 'file', name: fileName, permissions: '-rw-r--r--',
              owner: 'estudiante', group: 'estudiante',
              size: text.length, content: text, modified: new Date(),
              userCreated: true,
            });
          }
          acc = acc.filter((l) => l.type === 'error');
        }
      }
    }
    output.push(...acc);
    return failAll(hadError, hadError ? 1 : 0);
  }

  // ─── Encadenamiento con &&, || y ; ──────────────────
  const chains = splitChains(normalized);
  let hadAnyError = false;
  let lastExit = 0;
  let prevFailed = false;

  for (const { segment, joiner } of chains) {
    // && : solo ejecutar si el anterior salió bien
    if (joiner === '&&' && prevFailed) continue;
    // || : solo ejecutar si el anterior falló
    if (joiner === '||' && !prevFailed) continue;

    const sub = runPipeline(
      { ...state, services: newServices, killedPids: newKilled, lastExitCode: sharedExitCode.value },
      segment, newCwd, newServices, newKilled, sharedExitCode,
    );
    output.push(...sub.output);
    newCwd = sub.cwd;
    lastExit = sub.exitCode;
    prevFailed = sub.exitCode !== 0;
    if (prevFailed) hadAnyError = true;
  }

  // ─── Código de salida del pipeline completo ─────────
  sharedExitCode.value = lastExit;

  return failAll(hadAnyError, lastExit);
}
