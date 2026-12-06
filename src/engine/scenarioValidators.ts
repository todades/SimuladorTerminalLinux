// ============================================================
// 🛡️ VALIDADORES DE ESCENARIO — evaluación por ESTADO, no por cadena
// Los pasos del examen de evaluación (TAREA 101 · UPTA-SRV-AUDIT)
// no muestran el comando al estudiante. Su aprobación se decide
// consultando el VFS real y la bitácora de comandos (commandLog),
// sin importar si el estudiante usó rutas relativas o absolutas.
// ============================================================

import { VFSNode, findNode, permissionsToOctal } from './vfs';
import type { CommandLogEntry } from './terminalEngine';

/** Contexto vivo de la máquina en el momento de evaluar un paso. */
export interface StepValidationContext {
  vfs: VFSNode;
  cwd: string;
  commandHistory: string[];
  commandLog: CommandLogEntry[];
}

const nonEmptyLines = (content?: string): string[] =>
  (content || '')
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim().length > 0);

const criticalLines = (content?: string): string[] =>
  nonEmptyLines(content).filter((l) => /critical/i.test(l));

/** ¿Hay en la bitácora un comando exitoso (exit 0) que cumpla `pred`? */
const ranOk = (ctx: StepValidationContext, pred: (e: CommandLogEntry) => boolean): boolean =>
  ctx.commandLog.some((e) => e.exitCode === 0 && pred(e));

const normalizeCmd = (c: string): string => c.trim().replace(/\s+/g, ' ').toLowerCase();

const tokensOf = (c: string): string[] => normalizeCmd(c).split(' ');

/** Ruta objetivo de un argumento: '.'/undefined → cwd; si no, normalizada. */
const targetOk = (target: string | undefined, cwd: string, wanted: string): boolean => {
  if (target === undefined || target === '.' || target === './') return cwd === wanted;
  const clean = target.replace(/\/+$/, '');
  return clean === wanted || clean.endsWith(wanted);
};

const getFile = (ctx: StepValidationContext, path: string): VFSNode | null => {
  const node = findNode(ctx.vfs, path);
  return node && node.type === 'file' ? node : null;
};

const getDir = (ctx: StepValidationContext, path: string): VFSNode | null => {
  const node = findNode(ctx.vfs, path);
  return node && node.type === 'directory' ? node : null;
};

// ─── Paso 1 · Reconocimiento: identidad + ubicación ──────────
const audit_whoami_pwd = (ctx: StepValidationContext): boolean => {
  const whoamiOk = ranOk(ctx, (e) => tokensOf(e.command)[0] === 'whoami');
  const pwdOk = ranOk(ctx, (e) => tokensOf(e.command)[0] === 'pwd');
  return whoamiOk && pwdOk;
};

// ─── Paso 2 · Exploración: listado completo de /var/log ─────
// Acepta `ls -la /var/log`, `ls -la` ejecutado DENTRO de /var/log,
// banderas separadas (-l -a) y sufijo de barra (/var/log/).
const audit_ls_varlog = (ctx: StepValidationContext): boolean =>
  ranOk(ctx, (e) => {
    const tokens = tokensOf(e.command);
    if (tokens[0] !== 'ls') return false;
    const flagTokens = tokens.slice(1).filter((t) => t.startsWith('-'));
    const flags = flagTokens.join('');
    // Debe incluir listado largo (l) y archivos ocultos (a / all)
    const hasLong = flags.includes('l');
    const hasAll = flags.includes('a') || flagTokens.includes('--all');
    if (!hasLong || !hasAll) return false;
    const target = tokens.slice(1).find((t) => !t.startsWith('-'));
    const cwdHere = e.cwd ?? '/home/estudiante';
    return targetOk(target, cwdHere, '/var/log');
  });

// ─── Paso 3 · Aislamiento: los 5 CRITICAL → criticos.txt ────
const audit_criticos_file = (ctx: StepValidationContext): boolean => {
  const serverLog = getFile(ctx, '/var/log/server.log');
  if (!serverLog) return false;
  const expected = criticalLines(serverLog.content);
  if (expected.length === 0) return false;
  const criticos = getFile(ctx, '/home/estudiante/criticos.txt');
  if (!criticos) return false;
  const lines = nonEmptyLines(criticos.content);
  if (lines.length !== expected.length) return false;
  if (!lines.every((l) => /critical/i.test(l))) return false;
  return expected.every((l) => lines.includes(l));
};

// ─── Paso 4 · Depuración: orden + sin duplicados ────────────
// El resultado debe coincidir con sort|uniq del motor (minúsculas).
const audit_accesos_limpios = (ctx: StepValidationContext): boolean => {
  const raw = getFile(ctx, '/home/estudiante/accesos_raw.txt');
  const limpio = getFile(ctx, '/home/estudiante/accesos_limpios.txt');
  if (!raw || !limpio) return false;
  const rawLines = nonEmptyLines(raw.content);
  if (rawLines.length === 0) return false;
  const expected = [...new Set(rawLines)].sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase()),
  );
  const lines = nonEmptyLines(limpio.content);
  return lines.length === expected.length && expected.every((l, i) => lines[i] === l);
};

// ─── Paso 5 · Resguardo: copia con permisos 600 ──────────────
const audit_evidencia_final = (ctx: StepValidationContext): boolean => {
  if (!getDir(ctx, '/home/estudiante/evidencia')) return false;
  if (!getDir(ctx, '/home/estudiante/evidencia/final')) return false;
  for (const name of ['criticos.txt', 'accesos_limpios.txt']) {
    const file = getFile(ctx, `/home/estudiante/evidencia/final/${name}`);
    if (!file) return false;
    if (permissionsToOctal(file.permissions) !== '600') return false;
  }
  return true;
};

// ─── Paso 6 · Firma: agrega al final sin sobrescribir ───────
const audit_firma = (ctx: StepValidationContext): boolean => {
  const serverLog = getFile(ctx, '/var/log/server.log');
  if (!serverLog) return false;
  const expected = criticalLines(serverLog.content);
  const firma = getFile(ctx, '/home/estudiante/evidencia/final/criticos.txt');
  if (!firma) return false;
  const lines = nonEmptyLines(firma.content);
  if (lines.length < expected.length + 1) return false;
  if (lines[lines.length - 1].trim() !== 'Verificado por estudiante') return false;
  return expected.every((l) => lines.slice(0, -1).includes(l));
};

export const SCENARIO_VALIDATORS: Record<string, (ctx: StepValidationContext) => boolean> = {
  audit_whoami_pwd,
  audit_ls_varlog,
  audit_criticos_file,
  audit_accesos_limpios,
  audit_evidencia_final,
  audit_firma,
};

export function runScenarioValidator(key: string, ctx: StepValidationContext): boolean {
  const validator = SCENARIO_VALIDATORS[key];
  return validator ? Boolean(validator(ctx)) : false;
}
