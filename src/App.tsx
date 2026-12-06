// ============================================================
// 🐧 Simulador Linux — UPTA Terminal Lab
// Auth (RBAC) → Dashboard / Supervisión / Admin → Máquina Virtual
// ============================================================

import { useState, useEffect, useCallback, useRef } from 'react';
import AuthPage from './components/AuthPage';
import Topbar, { TopbarView } from './components/Topbar';
import DashboardView from './components/DashboardView';
import ProfileView from './components/ProfileView';
import SimulatorView, { resetMachineCache } from './components/SimulatorView';
import BootScreen from './components/BootScreen';
import LessonsView from './components/LessonsView';
import TeacherDashboard from './components/TeacherDashboard';
import SuperAdminPanel from './components/SuperAdminPanel';
import InboxView from './components/InboxView';
import MessagesPanel from './components/MessagesPanel';
import CommandSearch from './components/CommandSearch';
import ErrorBoundary from './components/ErrorBoundary';
import { ThemeProvider } from './contexts/ThemeContext';
import { MissionLevel, createDefaultLevels, calculateProgress, mergeWithDefaultLevels } from './engine/progressEngine';
import { api } from './services/api';
import { initAudio, playSound } from './utils/soundSynth';
import {
  RegisteredUser, getCurrentSession, logoutUser, updateUserProfile,
  getUsersDb, endSession, hasPermission, countUnread,
  countPendingTeachers,
} from './engine/authEngine';

function getProgressKey(email: string): string {
  return `upta_progress_v4_${email.trim().toLowerCase()}`;
}

function extractCompletedSteps(levels: MissionLevel[]): string[] {
  const done: string[] = [];
  for (const lvl of levels) {
    if (lvl.completed) done.push(`level_${lvl.id}`);
    for (const step of lvl.steps || []) {
      if (step.completed) done.push(`${lvl.id}:${step.id}`);
    }
  }
  return done;
}

function hydrateLevelsFromServer(
  baseLevels: MissionLevel[],
  completedSteps: string[] | null | undefined,
  currentLevelFromServer?: number | null,
): MissionLevel[] {
  const stepSet = new Set(Array.isArray(completedSteps) ? completedSteps : []);
  const maxUnlockedLevel = typeof currentLevelFromServer === 'number' && currentLevelFromServer > 0
    ? currentLevelFromServer
    : 1;

  return baseLevels.map((lvl, idx) => {
    const updatedSteps = (lvl.steps || []).map((st) => ({
      ...st,
      completed: st.completed || stepSet.has(`${lvl.id}:${st.id}`),
    }));
    const allStepsDone = updatedSteps.length > 0 && updatedSteps.every((st) => st.completed);
    const isCompleted = lvl.completed || stepSet.has(`level_${lvl.id}`) || allStepsDone;
    const isUnlocked = lvl.unlocked || isCompleted || idx + 1 <= maxUnlockedLevel;

    return {
      ...lvl,
      unlocked: isUnlocked,
      completed: isCompleted,
      steps: updatedSteps,
    };
  });
}

function AppShell() {
  const [authed, setAuthed] = useState(false);
  const [user, setUser] = useState<RegisteredUser | null>(null);
  const [view, setView] = useState<TopbarView>('dashboard');
  const [searchOpen, setSearchOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  const [levels, setLevels] = useState<MissionLevel[]>(createDefaultLevels);
  const [totalCommands, setTotalCommands] = useState(0);
  const [sessions, setSessions] = useState(0);
  const [machine, setMachine] = useState<'off' | 'booting' | 'on'>('off');

  const isHydratingRef = useRef(false);

  // ─── Carga de progreso individual (local + Neon) ──
  const loadStudentProgress = useCallback(async (email: string) => {
    isHydratingRef.current = true;
    let localLevels = createDefaultLevels();
    let localCommands = 0;
    let localSessions = 0;

    try {
      const prog = localStorage.getItem(getProgressKey(email));
      if (prog) {
        const p = JSON.parse(prog);
        const valid = Array.isArray(p.levels) && p.levels.length > 0
          && typeof p.levels[0].trayectoId === 'number';
        localLevels = valid ? mergeWithDefaultLevels(p.levels) : createDefaultLevels();
        localCommands = typeof p.totalCommands === 'number' ? p.totalCommands : 0;
        localSessions = typeof p.sessions === 'number' ? p.sessions : 0;
      }
    } catch { /* ignore */ }

    setLevels(localLevels);
    setTotalCommands(localCommands);
    setSessions(localSessions);

    try {
      const remote = await api.getProgressByEmail(email);
      if (remote) {
        const remotePercent = Number(remote.progress_percent ?? 0);
        const localPercent = calculateProgress(localLevels);
        const remoteSteps = Array.isArray(remote.completed_steps) ? remote.completed_steps : [];
        const localSteps = extractCompletedSteps(localLevels);

        if (remotePercent > localPercent || remoteSteps.length > localSteps.length) {
          const mergedLevels = hydrateLevelsFromServer(
            localLevels,
            remoteSteps,
            remote.current_level,
          );
          setLevels(mergedLevels);
        } else if (localPercent > 0 || localSteps.length > 0) {
          const currentLvl = Math.max(
            1,
            localLevels.findIndex((l) => !l.completed) + 1 || localLevels.length,
          );
          await api.saveProgress({
            user_id: remote.user_id,
            email,
            completed_steps: localSteps,
            progress_percent: localPercent,
            current_level: currentLvl,
          });
        }
      }
    } catch {
      // Si el backend no responde, mantiene el progreso local sin interrumpir
    } finally {
      setTimeout(() => {
        isHydratingRef.current = false;
      }, 150);
    }
  }, []);

  // ─── Sesión activa al iniciar ──────────────────────
  useEffect(() => {
    initAudio();
    const active = getCurrentSession();
    if (active?.email) {
      setUser(active);
      setAuthed(true);
      void loadStudentProgress(active.email);
    }
  }, [loadStudentProgress]);

  // ─── Persistencia de progreso (local + Neon) ───────
  useEffect(() => {
    if (!authed || !user) return;
    try {
      localStorage.setItem(
        getProgressKey(user.email),
        JSON.stringify({ levels, totalCommands, sessions }),
      );
    } catch { /* ignore */ }

    if (isHydratingRef.current) return;

    const completedSteps = extractCompletedSteps(levels);
    const progressPercent = calculateProgress(levels);
    const nextLevelIndex = levels.findIndex((l) => !l.completed);
    const currentLevel = nextLevelIndex === -1 ? levels.length : nextLevelIndex + 1;

    void api.saveProgress({
      user_id: user.id,
      email: user.email,
      completed_steps: completedSteps,
      progress_percent: progressPercent,
      current_level: currentLevel,
    });
  }, [levels, totalCommands, sessions, authed, user]);

  // ─── Contadores: mensajes sin leer (y solicitudes, para el admin) ──
  const [msgUnread, setMsgUnread] = useState(0);
  const refreshUnread = useCallback(() => {
    if (!user) { setUnread(0); setMsgUnread(0); return; }
    if (user.role === 'administrador') {
      // El chip muestra solicitudes de docente pendientes; el badge del
      // item «Mensajes» muestra solo mensajes sin leer.
      setUnread(countPendingTeachers());
      setMsgUnread(countUnread(user.email));
    } else {
      // Estudiante y docente: el mismo contador de mensajes sin leer
      const c = countUnread(user.email);
      setUnread(c);
      setMsgUnread(c);
    }
  }, [user]);

  useEffect(() => {
    refreshUnread();
    const id = setInterval(refreshUnread, 8000);
    return () => clearInterval(id);
  }, [refreshUnread, view]);

  // ─── Atajo global Ctrl/Cmd + K ─────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ─── Acceso libre a niveles (siempre activo para docentes y admin) ──
  const unlockAll = user ? hasPermission(user.role, 'levels:unlock-all') : false;
  const effectiveLevels = unlockAll
    ? levels.map((l) => ({ ...l, unlocked: true }))
    : levels;

  // Sin etiquetas de privilegio visibles: el acceso es permanente y silencioso
  const accessLabel = null;

  const handleAuthSuccess = useCallback((u: RegisteredUser) => {
    setUser(u);
    setAuthed(true);
    setView(u.role === 'profesor' ? 'supervision'
      : u.role === 'administrador' ? 'admin' : 'dashboard');
    void loadStudentProgress(u.email);
  }, [loadStudentProgress]);

  const handleNavigate = useCallback((v: TopbarView) => {
    if (v === 'logout') {
      if (user) endSession(user.email);
      logoutUser();
      resetMachineCache();
      setAuthed(false); setUser(null); setMachine('off');
      playSound('click');
      return;
    }
    if (v === 'simulador') { setView('dashboard'); return; }
    setView(v);
  }, [user]);

  const startPractice = useCallback(() => {
    setSessions((s) => s + 1);
    setMachine('booting');
  }, []);

  const resetLevels = useCallback(() => {
    resetMachineCache();
    setLevels(createDefaultLevels());
    setTotalCommands(0);
  }, []);

  const saveProfile = useCallback((updates: RegisteredUser) => {
    if (!user) return;
    const res = updateUserProfile(user.email, updates);
    if (res.success && res.user) setUser(res.user);
    else {
      const current = getUsersDb()[user.email.toLowerCase()];
      if (current) setUser(current);
    }
  }, [user]);

  // ─── Acceso no autenticado ─────────────────────────
  if (!authed || !user) return <AuthPage onAuthSuccess={handleAuthSuccess} />;

  const canSupervise = hasPermission(user.role, 'analytics:read');
  const canAdmin = hasPermission(user.role, 'users:manage');

  // ─── Arranque de la VM ─────────────────────────────
  if (machine === 'booting') {
    return (
      <div className="fixed inset-0 z-50 bg-[#07080c] flex items-center justify-center p-3 sm:p-6">
        <div className="monitor-frame w-full h-full max-w-[1500px]">
          <div className="monitor-screen crt-overlay relative">
            <BootScreen studentName={user.nombre} onComplete={() => setMachine('on')} />
          </div>
          <div className="monitor-led">
            <span className="led-dot" />
            <span className="text-[9px] text-[#475569] font-ui tracking-[0.25em]">UPTA LAB</span>
          </div>
        </div>
      </div>
    );
  }

  // ─── VM encendida ──────────────────────────────────
  if (machine === 'on') {
    return (
      <SimulatorView
        studentName={user.nombre}
        studentEmail={user.email}
        mascotSpecies={user.mascotSpecies}
        mascotGender={user.mascotGender}
        levels={effectiveLevels}
        accessLabel={accessLabel}
        onLevelsChange={setLevels}
        onCommandRun={() => setTotalCommands((c) => c + 1)}
        onExit={() => setMachine('off')}
        onReset={resetLevels}
      />
    );
  }

  // ─── Interfaz principal ────────────────────────────
  return (
    <div className="h-screen flex flex-col bg-[#0d0f14]">
      <Topbar
        studentName={`${user.nombre} ${user.apellido}`.trim()}
        studentEmail={user.email}
        role={user.role}
        accessLabel={accessLabel}
        unreadCount={unread}
        messagesUnread={msgUnread}
        currentView={view}
        onNavigate={handleNavigate}
        onOpenSearch={() => setSearchOpen(true)}
      />

      {(view === 'dashboard' || view === 'simulador') && (
        <DashboardView
          studentName={user.nombre}
          trayecto={user.trayecto}
          mascotSpecies={user.mascotSpecies}
          mascotGender={user.mascotGender}
          levels={effectiveLevels}
          totalCommands={totalCommands}
          sessions={sessions}
          accessLabel={accessLabel}
          onStartPractice={startPractice}
          onGoLessons={() => setView('lecciones')}
        />
      )}

      {view === 'perfil' && <ProfileView user={user} onSave={saveProfile} />}
      {view === 'lecciones' && <LessonsView onStartPractice={startPractice} />}
      {view === 'mensajes' && user.role === 'estudiante' && (
        <InboxView email={user.email} onChanged={refreshUnread} />
      )}
      {view === 'mensajes' && (user.role === 'profesor' || user.role === 'administrador') && (
        <MessagesPanel user={user} onChanged={refreshUnread} />
      )}
      {view === 'supervision' && canSupervise && <TeacherDashboard teacher={user} />}
      {view === 'admin' && canAdmin && (
        <SuperAdminPanel
          currentEmail={user.email}
        />
      )}

      {/* Acceso denegado por RBAC */}
      {((view === 'supervision' && !canSupervise) || (view === 'admin' && !canAdmin)) && (
        <div className="flex-1 flex items-center justify-center halo-both">
          <div className="text-center">
            <span className="text-4xl">🔒</span>
            <h2 className="text-lg font-bold text-white font-ui mt-3">Acceso restringido</h2>
            <p className="text-sm text-[#94a3b8] font-body mt-1">
              Tu rol no tiene permisos para acceder a esta sección.
            </p>
          </div>
        </div>
      )}

      <CommandSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        levels={effectiveLevels}
        onNavigate={(v) => setView(v)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppShell />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
