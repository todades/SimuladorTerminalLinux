// ============================================================
// 📚 CENSO PRÁCTICO DE COMANDOS
// Catálogo interactivo: búsqueda + dificultad + categoría
// Tarjetas con ejemplo real, explicación técnica y pista de mascota
// ============================================================

import { useMemo, useState } from 'react';
import {
  CENSO_PRACTICO, CENSUS_DIFFICULTIES, CENSUS_CATEGORIES,
  CensusDifficulty, filterCensus, censusCoverage,
} from '../engine/mascotEngine';
import { playSound } from '../utils/soundSynth';

interface CensoPanelProps {
  onInsertCommand: (cmd: string) => void;
}

const DIFF_STYLE: Record<CensusDifficulty, { dot: string; text: string; bg: string; border: string }> = {
  'Básico':     { dot: '#22c55e', text: '#4ade80', bg: 'rgba(34,197,94,0.12)', border: 'rgba(34,197,94,0.35)' },
  'Intermedio': { dot: '#f59e0b', text: '#fbbf24', bg: 'rgba(245,158,11,0.12)', border: 'rgba(245,158,11,0.35)' },
  'Avanzado':   { dot: '#ef4444', text: '#f87171', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.35)' },
};

export default function CensoPanel({ onInsertCommand }: CensoPanelProps) {
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState<'Todos' | CensusDifficulty>('Todos');
  const [category, setCategory] = useState<string>('Todas');
  const [expanded, setExpanded] = useState<string | null>(null);

  const coverage = useMemo(() => censusCoverage(), []);
  const results = useMemo(
    () => filterCensus(query, difficulty, category),
    [query, difficulty, category],
  );

  return (
    <div className="flex flex-col h-full">
      {/* ─── Cabecera + contadores ─── */}
      <div className="p-3 border-b border-[#1f2430] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-white font-ui">📚 Censo Práctico</h3>
            <p className="text-[9px] text-[#64748b] font-body mt-0.5">
              {CENSO_PRACTICO.length} comandos catalogados
            </p>
          </div>
          <div className="flex gap-1 text-[8px] font-terminal" title="Cobertura por nivel">
            <span className="px-1.5 py-0.5 rounded bg-[#22c55e]/10 text-[#4ade80]">{coverage['Básico']}</span>
            <span className="px-1.5 py-0.5 rounded bg-[#f59e0b]/10 text-[#fbbf24]">{coverage['Intermedio']}</span>
            <span className="px-1.5 py-0.5 rounded bg-[#ef4444]/10 text-[#f87171]">{coverage['Avanzado']}</span>
          </div>
        </div>

        {/* Buscador */}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="🔍 Buscar comando, ejemplo o explicación…"
          aria-label="Buscar en el censo de comandos"
          className="w-full h-8 px-2.5 rounded-lg bg-[#13161f] border border-[#1f2430] text-[11px] text-[#e2e8f0] placeholder-[#475569] focus:outline-none focus:border-[#7c3aed]/50 font-body"
        />

        {/* Chips de dificultad */}
        <div className="flex gap-1">
          {CENSUS_DIFFICULTIES.map((d) => (
            <button
              key={d}
              onClick={() => { setDifficulty(d); playSound('click'); }}
              className={`flex-1 h-6 rounded-md text-[9px] font-ui font-semibold smooth-transition border ${
                difficulty === d
                  ? 'bg-[#7c3aed] border-[#7c3aed] text-white'
                  : 'bg-[#13161f] border-[#1f2430] text-[#94a3b8] hover:text-white'
              }`}
            >
              {d}
            </button>
          ))}
        </div>

        {/* Select de categoría */}
        <select
          value={category}
          onChange={(e) => { setCategory(e.target.value); playSound('click'); }}
          aria-label="Filtrar por categoría"
          className="w-full h-7 px-2 rounded-lg bg-[#13161f] border border-[#1f2430] text-[10px] text-[#cbd5e1] focus:outline-none focus:border-[#7c3aed]/50 font-body"
        >
          {CENSUS_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* ─── Resultados ─── */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {results.length === 0 ? (
          <div className="text-center py-6">
            <span className="text-xl opacity-50">🕵️</span>
            <p className="text-[10px] text-[#64748b] font-body mt-1">
              Ningún comando coincide con «{query}».<br />Prueba con otra búsqueda o categoría.
            </p>
          </div>
        ) : results.map((entry) => {
          const style = DIFF_STYLE[entry.difficulty];
          const isOpen = expanded === entry.id;
          return (
            <div
              key={entry.id}
              className="rounded-lg border border-[#1f2430] bg-[#111420] overflow-hidden smooth-transition hover:border-[#7c3aed]/40"
            >
              <button
                className="w-full text-left px-2.5 py-2 flex items-center gap-2"
                onClick={() => { setExpanded(isOpen ? null : entry.id); playSound('click'); }}
                aria-expanded={isOpen}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: style.dot }}
                  aria-hidden="true"
                />
                <code className="text-[11px] font-terminal text-[#c4b5fd] font-bold truncate">
                  {entry.command}
                </code>
                <span
                  className="ml-auto text-[8px] px-1.5 py-0.5 rounded-full font-ui font-semibold shrink-0"
                  style={{ background: style.bg, color: style.text, border: `1px solid ${style.border}` }}
                >
                  {entry.difficulty}
                </span>
              </button>

              {isOpen && (
                <div className="px-2.5 pb-2.5 pt-0 border-t border-[#1f2430] space-y-1.5">
                  <div className="text-[8px] text-[#64748b] font-ui uppercase tracking-wider pt-1">
                    {entry.category}
                  </div>
                  <button
                    className="w-full text-left group"
                    title="Clic para cargar el ejemplo en la terminal"
                    onClick={() => { onInsertCommand(entry.example); playSound('click'); }}
                  >
                    <code className="block text-[9px] font-terminal text-[#67e8f9] bg-[#0d0f14] border border-[#1f2430] group-hover:border-[#22d3ee]/40 rounded px-2 py-1.5 break-all leading-snug">
                      $ {entry.example}
                    </code>
                  </button>
                  <p className="text-[10px] text-[#cbd5e1] font-body leading-snug">
                    {entry.explanation}
                  </p>
                  <p className="text-[9px] text-[#fbbf24] font-body leading-snug flex gap-1">
                    <span aria-hidden="true">🐾</span>
                    <span>{entry.mascotTip}</span>
                  </p>
                  {entry.contract && (
                    <p className="text-[8px] text-[#a5b4fc] font-ui">
                      📜 Contexto: {entry.contract}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pie con total filtrado */}
      <div className="px-3 py-1.5 border-t border-[#1f2430] text-[8px] text-[#64748b] font-terminal shrink-0">
        Mostrando {results.length} de {CENSO_PRACTICO.length} · clic en ejemplo = precarga terminal
      </div>
    </div>
  );
}
