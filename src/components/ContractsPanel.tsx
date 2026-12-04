// ============================================================
// 📜 CONTRATOS PROFESIONALES + MISIÓN INTEGRADORA
// Encargos freelance (Contratos 1–6) con validación automática real:
//  · Pasos: historial de comandos (exacto, exitCode = 0)
//  · Validaciones: VFS vs permisos/contenido + checks personalizados
//  · Progreso guardado por estudiante en localStorage
// ============================================================

import { useEffect, useState } from 'react';
import {
  ALL_PRACTICAS, evaluateContract, firstPendingStep, loadContractProgress,
  markContractsCompleted, summarizeContracts,
  ContractDefinition, ContractDifficulty, ContractEvaluation,
} from '../engine/progressEngine';
import { VFSNode } from '../engine/vfs';
import { CommandLogEntry } from '../engine/terminalEngine';
import { playSound } from '../utils/soundSynth';

interface ContractsPanelProps {
  vfs: VFSNode;
  commandLog: CommandLogEntry[];
  studentEmail?: string | null;
  onInsertCommand: (cmd: string) => void;
  /** Se dispara cuando un contrato se completa por primera vez esta sesión */
  onContractCompleted?: (def: ContractDefinition) => void;
}

const DIFF_STYLE: Record<ContractDifficulty, { bg: string; text: string; border: string }> = {
  'Básico':     { bg: 'rgba(34,197,94,0.12)', text: '#4ade80', border: 'rgba(34,197,94,0.4)' },
  'Intermedio': { bg: 'rgba(245,158,11,0.12)', text: '#fbbf24', border: 'rgba(245,158,11,0.4)' },
  'Avanzado':   { bg: 'rgba(239,68,68,0.12)', text: '#f87171', border: 'rgba(239,68,68,0.4)' },
};

function statusBadge(def: ContractDefinition, persisted: string[], evaluation: ContractEvaluation) {
  const done = persisted.includes(def.id) || evaluation.completed;
  if (done) {
    return <span className="text-[9px] px-1.5 py-0.5 rounded-full font-ui font-bold bg-[#22c55e]/20 text-[#4ade80] border border-[#22c55e]/40">✅ CUMPLIDO</span>;
  }
  const stepsDone = evaluation.steps.filter((s) => s.done).length;
  if (stepsDone > 0 || evaluation.checks.some((c) => c.passed)) {
    return <span className="text-[9px] px-1.5 py-0.5 rounded-full font-ui font-bold bg-[#f59e0b]/15 text-[#fbbf24] border border-[#f59e0b]/40">🔧 EN CURSO</span>;
  }
  return <span className="text-[9px] px-1.5 py-0.5 rounded-full font-ui font-bold bg-[#334155]/40 text-[#94a3b8] border border-[#334155]">📄 PENDIENTE</span>;
}

export default function ContractsPanel({
  vfs, commandLog, studentEmail, onInsertCommand, onContractCompleted,
}: ContractsPanelProps) {
  const [expanded, setExpanded] = useState<string | null>('contrato-1');
  const [persisted, setPersisted] = useState(() => loadContractProgress(studentEmail));

  // Revalida contratos con cada comando ejecutado y persiste los cumplidos
  useEffect(() => {
    const email = studentEmail ?? null;
    if (!email) {
      setPersisted(loadContractProgress(null));
      return;
    }
    const evaluations = ALL_PRACTICAS.map((def) => evaluateContract(def, vfs, commandLog));
    const { progress, newlyCompleted } = markContractsCompleted(email, evaluations);
    setPersisted(progress);
    for (const def of newlyCompleted) onContractCompleted?.(def);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vfs, commandLog, studentEmail]);

  const summary = summarizeContracts(persisted);

  return (
    <div className="flex flex-col h-full">
      {/* ─── Resumen global ─── */}
      <div className="p-3 border-b border-[#1f2430]">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-white font-ui">📜 Contratos Profesionales</h3>
          <span className="text-[10px] font-bold text-[#7c3aed] font-terminal">
            {summary.completed}/{summary.total}
          </span>
        </div>
        <div className="w-full h-1.5 bg-[#1f2430] rounded-full overflow-hidden mt-2">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#f59e0b] to-[#f97316] smooth-transition"
            style={{ width: `${summary.percent}%` }}
          />
        </div>
        <p className="text-[9px] text-[#64748b] font-body mt-1.5 leading-snug">
          6 encargos freelance + 1 Misión Integradora. Se validan con el <span className="text-[#94a3b8]">estado real del VFS</span> y tu <span className="text-[#94a3b8]">historial de comandos</span>.
        </p>
      </div>

      {/* ─── Tarjetas de contrato ─── */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {ALL_PRACTICAS.map((def) => {
          const evaluation = evaluateContract(def, vfs, commandLog);
          const diffStyle = DIFF_STYLE[def.difficulty];
          const isMission = Boolean(def.isMission);
          const isOpen = expanded === def.id;
          const stepsDone = evaluation.steps.filter((s) => s.done).length;
          const checksPassed = evaluation.checks.filter((c) => c.passed).length;
          const pendingStep = firstPendingStep(evaluation);

          return (
            <div
              key={def.id}
              className={`rounded-lg border overflow-hidden smooth-transition ${
                isMission
                  ? 'border-[#f59e0b]/50 bg-gradient-to-br from-[#f59e0b]/10 to-[#7c3aed]/10'
                  : 'border-[#1f2430] bg-[#111420] hover:border-[#7c3aed]/40'
              }`}
            >
              <button
                className="w-full text-left px-2.5 py-2"
                onClick={() => { setExpanded(isOpen ? null : def.id); playSound('click'); }}
                aria-expanded={isOpen}
              >
                <div className="flex items-center gap-2">
                  <span className="text-base" aria-hidden="true">{isMission ? '👑' : '📄'}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold text-white font-ui leading-tight truncate">
                      {isMission ? 'MISIÓN INTEGRADORA' : `CONTRATO #${def.number}`}
                    </div>
                    <div className="text-[9px] text-[#94a3b8] font-body leading-tight">
                      {def.title}
                    </div>
                  </div>
                  {statusBadge(def, persisted.completedIds, evaluation)}
                </div>
                {/* Mini barra de progreso */}
                <div className="flex items-center gap-2 mt-1.5">
                  <div className="flex-1 h-1 bg-[#1f2430] rounded-full overflow-hidden">
                    <div
                      className={`h-full smooth-transition ${evaluation.completed ? 'bg-[#22c55e]' : 'bg-[#6366f1]'}`}
                      style={{ width: `${Math.round((evaluation.checks.filter((c) => c.passed).length / Math.max(1, evaluation.checks.length)) * 100)}%` }}
                    />
                  </div>
                  <span className="text-[8px] text-[#64748b] font-terminal">
                    {checksPassed}/{evaluation.checks.length} val · {stepsDone}/{evaluation.steps.length} pasos
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="px-2.5 pb-2.5 pt-0 border-t border-[#1f2430] space-y-2">
                  {/* Metadatos */}
                  <div className="flex flex-wrap items-center gap-1 pt-1.5 text-[8px] font-ui">
                    <span className="px-1.5 py-0.5 rounded font-semibold" style={{ background: diffStyle.bg, color: diffStyle.text, border: `1px solid ${diffStyle.border}` }}>
                      {def.difficulty}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#13161f] border border-[#1f2430] text-[#94a3b8]">🏢 {def.client}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#13161f] border border-[#1f2430] text-[#94a3b8]">🎭 {def.role}</span>
                  </div>

                  {/* Briefing */}
                  <p className="text-[9px] text-[#e2e8f0] font-body leading-snug bg-[#0d0f14] border border-[#1f2430] rounded-md px-2 py-1.5">
                    {def.briefing}
                  </p>

                  {/* Pistas de la mascota */}
                  <p className="text-[9px] text-[#fbbf24] font-body leading-snug flex gap-1">
                    <span aria-hidden="true">🐾</span>
                    <span>{def.mascotHint}</span>
                  </p>

                  {/* Secuencia de pasos + comando a precargar */}
                  <ol className="space-y-1">
                    {evaluation.steps.map((step) => (
                      <li key={step.id} className="flex items-start gap-1.5">
                        <span className={`text-[10px] shrink-0 mt-px ${step.done ? 'text-[#22c55e]' : 'text-[#475569]'}`} aria-hidden="true">
                          {step.done ? '✅' : '○'}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[9px] text-[#cbd5e1] font-ui leading-tight">{step.label}</div>
                          <code className="cmd-wrap block text-[8px] font-terminal text-[#818cf8] leading-snug">
                            {step.command}
                          </code>
                        </div>
                      </li>
                    ))}
                  </ol>

                  {/* Cargar el siguiente paso en la terminal */}
                  {pendingStep && !evaluation.completed && (
                    <button
                      onClick={() => { onInsertCommand(pendingStep.command); playSound('click'); }}
                      className="w-full h-7 rounded-md bg-[#7c3aed] hover:bg-[#8b5cf6] text-[10px] font-bold text-white smooth-transition font-ui"
                      title="Precargar el siguiente paso en la terminal"
                    >
                      ⌨ Cargar «{pendingStep.label}» en terminal
                    </button>
                  )}

                  {/* Validaciones (VFS + custom + historial) */}
                  <div className="space-y-1 border-t border-[#1f2430] pt-1.5">
                    <div className="text-[8px] text-[#64748b] font-ui uppercase tracking-wider">Validaciones</div>
                    {evaluation.checks.map((check, i) => (
                      <div key={i} className="flex items-start gap-1.5 text-[9px] font-body leading-snug">
                        <span className={check.passed ? 'text-[#22c55e]' : 'text-[#475569]'} aria-hidden="true">
                          {check.passed ? '✓' : '○'}
                        </span>
                        <span className={check.passed ? 'text-[#94a3b8]' : 'text-[#64748b]'}>{check.label}</span>
                      </div>
                    ))}
                  </div>

                  {/* Éxito */}
                  {evaluation.completed && (
                    <div className="rounded-md border border-[#22c55e]/40 bg-[#22c55e]/10 px-2 py-1.5 text-[10px] text-[#4ade80] font-body leading-snug">
                      🏆 {def.successMessage}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pie */}
      <div className="px-3 py-1.5 border-t border-[#1f2430] text-[8px] text-[#64748b] font-terminal shrink-0">
        Contract completion persisted per student · VFS + exit codes are the source of truth
      </div>
    </div>
  );
}
