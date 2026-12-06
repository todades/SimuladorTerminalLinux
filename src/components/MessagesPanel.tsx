// ============================================================
// 📬 CENTRO DE MENSAJES — Conversaciones del equipo docente
// · Docente      → conversaciones con SUS estudiantes asignados
// · Administrador → conversaciones con TODOS los docentes
// Mismo lenguaje visual que el buzón del estudiante.
// ============================================================

import { useState, useMemo, useEffect } from 'react';
import {
  RegisteredUser, getAllTeachers, getStudentsByTeacher,
  getThread, sendMessage, markThreadRead, deleteMessage,
} from '../engine/authEngine';
import { playSound } from '../utils/soundSynth';

interface MessagesPanelProps {
  user: RegisteredUser;
  onChanged?: () => void;
}

export default function MessagesPanel({ user, onChanged }: MessagesPanelProps) {
  const isAdmin = user.role === 'administrador';
  const MODE = isAdmin
    ? {
        emoji: '🛡️',
        title: 'Mensajes de la Administración',
        subtitle: 'Conversaciones con los docentes de la plataforma.',
        empty: 'Aún no hay docentes registrados.',
        fromLabel: 'Administración',
        contactIcon: '👨‍🏫',
      }
    : {
        emoji: '👨‍🏫',
        title: 'Mensajes de tu Sección',
        subtitle: 'Conversaciones con los estudiantes asignados a ti.',
        empty: 'Aún no tienes estudiantes asignados.',
        fromLabel: 'Docente',
        contactIcon: '🎓',
      };

  const contacts = useMemo(
    () => (isAdmin ? getAllTeachers() : getStudentsByTeacher(user.email)),
    [isAdmin, user.email],
  );

  const [query, setQuery] = useState('');
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) =>
      `${c.nombre} ${c.apellido}`.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q),
    );
  }, [contacts, query]);

  const selected = contacts.find(
    (c) => c.email.trim().toLowerCase() === selectedEmail,
  ) ?? null;

  // Marcar como leídos los mensajes del contacto al abrir el hilo
  useEffect(() => {
    if (!selected) return;
    markThreadRead(selected.email, user.email);
    onChanged?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEmail]);

  const thread = useMemo(
    () => (selected ? getThread(user.email, selected.email) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedEmail, user.email, version],
  );

  const unreadFrom = (contactEmail: string): number =>
    getThread(user.email, contactEmail)
      .filter((m) => m.toEmail === user.email.trim().toLowerCase() && !m.read)
      .length;

  const lastPreview = (contactEmail: string): { body: string; at: number } | null => {
    const t = getThread(user.email, contactEmail);
    if (t.length === 0) return null;
    const last = t[t.length - 1];
    return { body: last.body, at: last.sentAt };
  };

  const handleSend = () => {
    setErr(null);
    if (!selected) return;
    const text = draft.trim();
    if (!text) { setErr('Escribe un mensaje primero.'); return; }
    const lastSubject = [...thread].reverse().find((m) => m.subject)?.subject;
    const subject = lastSubject
      ? (lastSubject.toLowerCase().startsWith('re:') ? lastSubject : `Re: ${lastSubject}`)
      : `Mensaje de ${MODE.fromLabel}`;
    const res = sendMessage(user, selected.email, subject, text);
    if (!res.success) {
      setErr(res.error || 'No se pudo enviar el mensaje.');
      playSound('error');
      return;
    }
    playSound('success');
    setDraft('');
    setVersion((v) => v + 1);
    onChanged?.();
  };

  const myEmail = user.email.trim().toLowerCase();

  return (
    <div className="flex-1 overflow-y-auto halo-both">
      <div className="max-w-6xl mx-auto p-6 space-y-5">

        {/* Encabezado */}
        <div className="bg-[#13161f] rounded-3xl border border-[#1f2430] p-6 fade-up">
          <div className="flex items-center gap-3 mb-1.5">
            <span className="text-2xl">📬</span>
            <h2 className="text-xl font-extrabold text-white font-editorial">{MODE.title}</h2>
          </div>
          <p className="text-sm text-[#94a3b8] font-body">{MODE.subtitle}</p>
        </div>

        {contacts.length === 0 ? (
          <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] py-16 text-center">
            <span className="text-3xl opacity-40">📭</span>
            <p className="text-sm text-[#94a3b8] font-body mt-3">{MODE.empty}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-start">

            {/* ═══ Lista de contactos ═══ */}
            <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] overflow-hidden">
              <div className="p-3 border-b border-[#1f2430]">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar por nombre o correo…"
                  aria-label="Buscar contacto"
                  className="w-full bg-[#0e111a] border border-[#1f2430] rounded-xl px-3.5 py-2 text-sm text-white font-body outline-none focus:border-[#7c3aed]/50 smooth-transition placeholder:text-[#475569]"
                />
              </div>
              <div className="max-h-[560px] overflow-y-auto p-2 space-y-1">
                {filtered.length === 0 && (
                  <p className="text-[11px] text-[#64748b] font-body px-3 py-6 text-center">
                    Sin resultados para «{query}».
                  </p>
                )}
                {filtered.map((c) => {
                  const unread = unreadFrom(c.email);
                  const preview = lastPreview(c.email);
                  const active = selectedEmail === c.email.trim().toLowerCase();
                  return (
                    <button
                      key={c.email}
                      onClick={() => {
                        playSound('click');
                        setSelectedEmail(c.email.trim().toLowerCase());
                        setErr(null);
                        setDraft('');
                      }}
                      className={`w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-xl border smooth-transition ${
                        active
                          ? 'bg-[#7c3aed]/15 border-[#7c3aed]/40'
                          : 'hover:bg-[#171a23] border-transparent'
                      }`}
                    >
                      <span className="text-lg shrink-0">{MODE.contactIcon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-white font-ui truncate flex-1">
                            {c.nombre} {c.apellido}
                          </p>
                          {unread > 0 && (
                            <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-[#22c55e] text-white text-[9px] font-bold font-ui flex items-center justify-center shrink-0">
                              {unread}
                            </span>
                          )}
                        </div>
                        <p className="text-[9px] text-[#64748b] font-body truncate">{c.email}</p>
                        {preview && (
                          <p className="text-[9px] text-[#475569] font-body truncate mt-0.5">
                            {preview.body}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ═══ Hilo + compositor ═══ */}
            <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] overflow-hidden flex flex-col min-h-[420px]">
              {!selected ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-16 gap-2">
                  <span className="text-4xl opacity-30">💬</span>
                  <p className="text-sm text-[#94a3b8] font-body">
                    Elige una conversación de la izquierda.
                  </p>
                  <p className="text-xs text-[#64748b] font-body">
                    O escríbele primero tú — responderá cuando pueda.
                  </p>
                </div>
              ) : (
                <>
                  {/* Cabecera del hilo */}
                  <div className="flex items-center gap-3 px-5 py-3 border-b border-[#1f2430]">
                    <span className="text-xl">{MODE.contactIcon}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white font-ui truncate">
                        {selected.nombre} {selected.apellido}
                      </p>
                      <p className="text-[10px] text-[#64748b] font-body truncate">
                        {selected.email}
                      </p>
                    </div>
                  </div>

                  {/* Mensajes */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-[380px]">
                    {thread.length === 0 ? (
                      <p className="text-[11px] text-[#64748b] font-body text-center py-10">
                        Aún no hay mensajes. Escribe el primero abajo.
                      </p>
                    ) : thread.map((m) => {
                      const mine = m.fromEmail === myEmail;
                      return (
                        <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[80%] rounded-2xl border px-3.5 py-2 ${
                            mine
                              ? 'bg-[#7c3aed]/15 border-[#7c3aed]/30'
                              : 'bg-[#0e111a] border-[#1f2430]'
                          }`}>
                            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                              <p className="text-[10px] font-bold text-white font-ui">
                                {mine ? 'Tú' : `${selected.nombre} ${selected.apellido}`.trim()}
                              </p>
                              <p className="text-[8px] text-[#475569] font-body">
                                {new Date(m.sentAt).toLocaleString('es-VE', {
                                  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                              </p>
                            </div>
                            <p className="text-[12px] text-[#cbd5e1] font-body leading-relaxed whitespace-pre-wrap">
                              {m.body}
                            </p>
                            {!mine && (
                              <button
                                onClick={() => {
                                  deleteMessage(m.id);
                                  playSound('click');
                                  setVersion((v) => v + 1);
                                  onChanged?.();
                                }}
                                className="mt-1.5 px-2 py-0.5 rounded-md text-[8px] font-ui text-[#64748b] hover:text-[#f87171] smooth-transition"
                              >
                                🗑️ Eliminar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Compositor */}
                  <div className="p-3 border-t border-[#1f2430]">
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value.slice(0, 500))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      rows={2}
                      placeholder="Escribe tu mensaje…"
                      aria-label="Escribe un mensaje"
                      className="w-full bg-[#0e111a] border border-[#1f2430] rounded-xl px-3.5 py-2.5 text-white text-sm font-body outline-none focus:border-[#7c3aed]/50 smooth-transition resize-none placeholder:text-[#475569]"
                    />
                    <div className="mt-1.5 flex items-center gap-3">
                      <span className="text-[9px] text-[#475569] font-terminal">{draft.length}/500</span>
                      <span className="text-[9px] text-[#475569] font-body hidden sm:inline">
                        Ctrl+Enter para enviar
                      </span>
                      {err && <span className="text-[10px] text-[#f87171] font-body">{err}</span>}
                      <button
                        onClick={handleSend}
                        disabled={!draft.trim()}
                        className="ml-auto flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#6d28d9] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold font-ui smooth-transition"
                      >
                        📨 Enviar
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

          </div>
        )}
      </div>
    </div>
  );
}
