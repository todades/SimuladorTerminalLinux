// ============================================================
// 📬 MENSAJES — Conversación con tu docente (envío y recepción)
// El estudiante recibe la retroalimentación y TAMBIÉN puede
// escribirle a su docente en cualquier momento.
// ============================================================

import { useState, useEffect, useMemo } from 'react';
import {
  getThread, sendMessage, deleteMessage, markAllRead,
  findUserByEmail,
} from '../engine/authEngine';
import { playSound } from '../utils/soundSynth';

interface InboxViewProps {
  email: string;
  onChanged?: () => void;
}

export default function InboxView({ email, onChanged }: InboxViewProps) {
  const [version, setVersion] = useState(0);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const me = useMemo(() => findUserByEmail(email), [email]);
  const teacherEmail = me?.teacherEmail ?? null;
  const teacher = useMemo(
    () => (teacherEmail ? findUserByEmail(teacherEmail) ?? null : null),
    [teacherEmail],
  );
  const teacherName = teacher ? `${teacher.nombre} ${teacher.apellido}`.trim() : null;

  // Hilo completo (docente → estudiante y estudiante → docente)
  const thread = useMemo(
    () => (teacherEmail ? getThread(teacherEmail, email) : []),
    [teacherEmail, email, version], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Marcar como leídos los mensajes recibidos al entrar
  useEffect(() => {
    markAllRead(email);
    onChanged?.();
  }, [email, onChanged]);

  const bump = () => setVersion((v) => v + 1);

  const handleDelete = (id: string) => {
    deleteMessage(id);
    playSound('click');
    bump();
    onChanged?.();
  };

  const handleSend = () => {
    setErr(null);
    if (!me) { setErr('No se encontró tu cuenta.'); return; }
    if (!teacherEmail) { setErr('Aún no tienes un docente asignado.'); return; }
    const text = draft.trim();
    if (!text) { setErr('Escribe un mensaje primero.'); return; }
    const lastSubject = [...thread].reverse().find((m) => m.subject)?.subject;
    const subject = lastSubject
      ? (lastSubject.toLowerCase().startsWith('re:') ? lastSubject : `Re: ${lastSubject}`)
      : 'Mensaje del estudiante';
    const res = sendMessage(me, teacherEmail, subject, text);
    if (!res.success) {
      setErr(res.error || 'No se pudo enviar el mensaje.');
      playSound('error');
      return;
    }
    playSound('success');
    setDraft('');
    bump();
    onChanged?.();
  };

  return (
    <div className="flex-1 overflow-y-auto halo-both">
      <div className="max-w-3xl mx-auto p-6 space-y-5">

        <div className="bg-[#13161f] rounded-3xl border border-[#1f2430] p-6 fade-up">
          <div className="flex items-center gap-3 mb-1.5">
            <span className="text-2xl">📬</span>
            <h2 className="text-xl font-extrabold text-white font-editorial">
              Mensajes de tu Docente
            </h2>
          </div>
          <p className="text-sm text-[#94a3b8] font-body">
            Retroalimentación, sugerencias y avisos de tu profesor. También puedes
            escribirle cuando lo necesites.
          </p>
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            {teacher ? (
              <span className="inline-flex items-center gap-2 text-[10px] px-2.5 py-1 rounded-full bg-[#22c55e]/10 text-[#4ade80] border border-[#22c55e]/30 font-ui">
                👨‍🏫 {teacherName} · {teacher.email}
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 text-[10px] px-2.5 py-1 rounded-full bg-[#fbbf24]/10 text-[#fbbf24] border border-[#fbbf24]/30 font-ui">
                ⚠️ Aún no tienes un docente asignado
              </span>
            )}
          </div>
        </div>

        {thread.length === 0 ? (
          <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] py-14 text-center">
            <span className="text-3xl opacity-40">📭</span>
            <p className="text-sm text-[#94a3b8] font-body mt-3">
              Todavía no hay mensajes en esta conversación.
            </p>
            <p className="text-xs text-[#64748b] font-body mt-1">
              Cuando tu docente te escriba aparecerá aquí — o escribe tú el primero.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {thread.map((m) => {
              const mine = me ? m.fromEmail === me.email.trim().toLowerCase() : false;
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl border px-4 py-3 ${
                    mine
                      ? 'bg-[#7c3aed]/15 border-[#7c3aed]/30'
                      : 'bg-[#13161f] border-[#1f2430]'
                  }`}>
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-xs shrink-0">{mine ? '🎓' : '👨‍🏫'}</span>
                      <p className="text-[11px] font-bold text-white font-ui">
                        {mine ? 'Tú' : (m.fromName || teacherName || 'Docente')}
                      </p>
                      <p className="text-[9px] text-[#64748b] font-body">
                        {new Date(m.sentAt).toLocaleString('es-VE', {
                          day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <p className="text-[13px] text-[#cbd5e1] font-body leading-relaxed whitespace-pre-wrap">
                      {m.body}
                    </p>
                    {!mine && (
                      <button
                        onClick={() => handleDelete(m.id)}
                        className="mt-2 px-2.5 py-1 rounded-lg text-[9px] font-ui bg-[#0e111a] border border-[#1f2430] text-[#64748b] hover:text-[#f87171] hover:border-[#f87171]/40 smooth-transition"
                      >
                        🗑️ Eliminar mensaje
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ═══ Escribir a tu docente (en cualquier momento) ═══ */}
        <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] p-4">
          <label
            htmlFor="student-message"
            className="block text-[10px] text-[#94a3b8] mb-1.5 font-body uppercase tracking-wider"
          >
            Escribe a tu docente
          </label>
          <textarea
            id="student-message"
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, 500))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); handleSend(); }
            }}
            rows={3}
            placeholder={teacher
              ? `Escríbele a ${teacherName}…`
              : 'Aún no tienes un docente asignado…'}
            disabled={!teacher}
            className="w-full bg-[#0e111a] border border-[#1f2430] rounded-xl px-4 py-2.5 text-white text-sm font-body outline-none focus:border-[#7c3aed]/50 smooth-transition resize-none placeholder:text-[#475569] disabled:opacity-50"
          />
          <div className="mt-2 flex items-center gap-3">
            <span className="text-[9px] text-[#475569] font-terminal">{draft.length}/500</span>
            <span className="text-[9px] text-[#475569] font-body hidden sm:inline">Ctrl+Enter para enviar</span>
            {err && <span className="text-[10px] text-[#f87171] font-body">{err}</span>}
            <button
              onClick={handleSend}
              disabled={!teacher || !draft.trim()}
              className="ml-auto flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold font-ui smooth-transition"
            >
              📨 Enviar mensaje
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
