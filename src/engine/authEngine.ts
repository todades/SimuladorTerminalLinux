// ============================================================
// 🔐 AUTH ENGINE — Motor de Autenticación y Base de Datos de Usuarios
// Almacenamiento local persistente + sincronización con API / Neon
// ============================================================

import { MascotSpecies, MascotGender } from '../components/Mascot';
import { api, ApiUser } from '../services/api';

// ─── RBAC: niveles de acceso ──────────────────────────
export type UserRole = 'estudiante' | 'profesor' | 'administrador';

export const ROLE_META: Record<UserRole, {
  label: string; icon: string; color: string; description: string;
  permissions: string[];
}> = {
  estudiante: {
    label: 'Estudiante', icon: '🎓', color: '#6366f1',
    description: 'Trayecto de aprendizaje, retos CLI y retroalimentación de progreso',
    permissions: ['simulator:use', 'lessons:read', 'progress:own'],
  },
  profesor: {
    label: 'Docente', icon: '👨‍🏫', color: '#22c55e',
    description: 'Supervisión, mensajería y acceso libre a todos los niveles',
    permissions: [
      'simulator:use', 'lessons:read', 'progress:own',
      'progress:all', 'analytics:read', 'sessions:read',
      'messages:send', 'levels:unlock-all',
    ],
  },
  administrador: {
    label: 'SuperAdmin', icon: '🛡️', color: '#f97316',
    description: 'Control global, matriz de relaciones y Modo Dios Total',
    permissions: [
      'simulator:use', 'lessons:read', 'progress:own',
      'progress:all', 'analytics:read', 'sessions:read',
      'messages:send', 'levels:unlock-all',
      'users:manage', 'roles:assign', 'godmode',
      'teachers:assign', 'impersonate', 'metrics:global',
    ],
  },
};

export function hasPermission(role: UserRole, permission: string): boolean {
  return ROLE_META[role]?.permissions.includes(permission) ?? false;
}

// ─── Trayectos académicos ─────────────────────────────
export const TRAYECTOS = ['Trayecto I', 'Trayecto II', 'Trayecto III', 'Trayecto IV'] as const;
export type TrayectoName = typeof TRAYECTOS[number];

// ─── Prefijos telefónicos permitidos ──────────────────
export const PHONE_PREFIXES = ['0412', '0422', '0414', '0424', '0416', '0426'] as const;

export const PHONE_OPERATORS: Record<string, string> = {
  '0412': 'Digitel',
  '0422': 'Digitel',
  '0414': 'Movistar',
  '0424': 'Movistar',
  '0416': 'Movilnet',
  '0426': 'Movilnet',
};

/** 11 dígitos con prefijo válido. Ejemplo: 04120000000 */
export const PHONE_REGEX = /^(0412|0422|0414|0424|0416|0426)\d{7}$/;

export function isValidPhone(v: string): boolean {
  return PHONE_REGEX.test(v.trim());
}

/** Devuelve la operadora si el prefijo es válido */
export function getPhoneOperator(v: string): string | null {
  const p = v.trim().slice(0, 4);
  return PHONE_OPERATORS[p] ?? null;
}

export const PHONE_HINT = `11 dígitos. Prefijos válidos: ${PHONE_PREFIXES.join(' · ')}`;

export interface TrayectoMeta { short: string; color: string; icon: string }

export const TRAYECTO_META: Record<string, TrayectoMeta> = {
  'Trayecto I':   { short: 'T-I',   color: '#3B82F6', icon: '🔵' },
  'Trayecto II':  { short: 'T-II',  color: '#22C55E', icon: '🟢' },
  'Trayecto III': { short: 'T-III', color: '#EAB308', icon: '🟡' },
  'Trayecto IV':  { short: 'T-IV',  color: '#EF4444', icon: '🔴' },
};

/** Fallback seguro: los docentes pendientes sin trayecto definido muestran S/A. */
export const UNASSIGNED_TRAYECTO: TrayectoMeta = {
  short: 'S/A', color: '#64748b', icon: '⏳',
};

export function getTrayectoMeta(trayecto?: string | null): TrayectoMeta {
  if (!trayecto) return UNASSIGNED_TRAYECTO;
  return TRAYECTO_META[trayecto] ?? UNASSIGNED_TRAYECTO;
}

/** Estado de autorización de la cuenta (flujo de aprobación docente) */
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface RegisteredUser {
  id?: number;
  nombre: string;
  apellido: string;
  email: string;
  cedula: string;
  /** Trayecto académico del usuario */
  trayecto: string;
  sectionId?: number | null;
  genero: string;
  telefono: string;
  passwordHash: string;
  mascotSpecies: MascotSpecies;
  mascotGender: MascotGender;
  registeredAt: string;
  role: UserRole;
  active: boolean;
  lastLogin?: string;
  /** Los docentes nacen 'pending'; estudiantes y admin 'approved' */
  approvalStatus: ApprovalStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  /**
   * Relación 1-a-Muchos Docente → Estudiantes.
   * Solo aplica al rol estudiante.
   */
  teacherEmail?: string | null;
}

// ─── Telemetría pedagógica (para el panel del profesor) ──
export interface CommandLogEntry {
  email: string;
  command: string;
  success: boolean;
  stepCompleted: string | null;
  timestamp: number;
}

export interface StudentSession {
  email: string;
  startedAt: number;
  endedAt: number | null;
  commandCount: number;
  errorCount: number;
  stepsCompleted: number;
}

// ─── Mensajería Docente → Estudiante ──────────────────
export interface Message {
  id: string;
  fromEmail: string;
  fromName: string;
  toEmail: string;
  subject: string;
  body: string;
  sentAt: number;
  read: boolean;
}

const USERS_DB_KEY = 'upta_users_db_v3';
const SESSION_KEY = 'upta_current_session_v3';
const CMD_LOG_KEY = 'upta_command_log_v1';
const SESSIONS_KEY = 'upta_sessions_v1';
const MESSAGES_KEY = 'upta_messages_v1';

/** Correo del único administrador permitido en la plataforma */
export const ROOT_ADMIN_EMAIL = 'admin.upta@gmail.com';

export function isRootAdmin(email: string): boolean {
  return email.trim().toLowerCase() === ROOT_ADMIN_EMAIL;
}

function hashPassword(password: string): string {
  let hash = 0;
  const salted = `UPTA_SALT_${password}_2026`;
  for (let i = 0; i < salted.length; i++) {
    const char = salted.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `HASH_${Math.abs(hash).toString(16)}_${btoa(password).slice(0, 12)}`;
}

// ─── Cuentas de prueba: estudiante, docente y super admin ──
type SeedUser = Omit<RegisteredUser, 'approvalStatus'> & { approvalStatus?: ApprovalStatus };

const DEMO_USERS: RegisteredUser[] = ([
  {
    nombre: 'Estudiante',
    apellido: 'Prueba',
    email: 'estudiante.upta@gmail.com',
    cedula: '12345678',
    trayecto: 'Trayecto I',
    genero: 'masculino',
    telefono: '04121234567',
    passwordHash: hashPassword('Estudiante2026!#'),
    mascotSpecies: 'pinguino',
    mascotGender: 'masculino',
    registeredAt: new Date().toISOString(),
    role: 'estudiante',
    active: true,
    teacherEmail: 'profesor.upta@gmail.com',
  },
  {
    nombre: 'Docente',
    apellido: 'Prueba',
    email: 'profesor.upta@gmail.com',
    cedula: '87654321',
    trayecto: 'Trayecto I',
    genero: 'femenino',
    telefono: '04241234567',
    passwordHash: hashPassword('Profesor2026!#'),
    mascotSpecies: 'buho',
    mascotGender: 'femenino',
    registeredAt: new Date().toISOString(),
    role: 'profesor',
    active: true,
  },
  {
    nombre: 'Admin',
    apellido: 'Sistema',
    email: 'admin.upta@gmail.com',
    cedula: '11223344',
    trayecto: 'Trayecto IV',
    genero: 'masculino',
    telefono: '04161234567',
    passwordHash: hashPassword('Admin2026!#Root'),
    mascotSpecies: 'dragon',
    mascotGender: 'masculino',
    registeredAt: new Date().toISOString(),
    role: 'administrador',
    active: true,
  },
] as SeedUser[]).map((u) => ({ ...u, approvalStatus: u.approvalStatus ?? 'approved' }));

export const DEMO_CREDENTIALS: {
  role: UserRole;
  email: string;
  password: string;
}[] = [
  {
    role: 'estudiante',
    email: 'estudiante.upta@gmail.com',
    password: 'Estudiante2026!#',
  },
  {
    role: 'profesor',
    email: 'profesor.upta@gmail.com',
    password: 'Profesor2026!#',
  },
  {
    role: 'administrador',
    email: 'admin.upta@gmail.com',
    password: 'Admin2026!#Root',
  },
];

// ─── Helper para sincronizar aprobación con el backend (Neon) ──
function getApiBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string> }).env
      ? ((import.meta as { env?: Record<string, string> }).env?.VITE_API_URL || '').trim()
      : '';
  return envUrl.replace(/\/+$/, '');
}

async function syncApprovalWithApi(payload: {
  email: string;
  approval_status: ApprovalStatus;
  trayecto?: string | null;
  section_id?: number | null;
}): Promise<ApiUser | null> {
  const apiObj = api as unknown as {
    updateUserApproval?: (
      email: string,
      body: { approval_status: ApprovalStatus; trayecto?: string | null; section_id?: number | null },
    ) => Promise<ApiUser | { user?: ApiUser }>;
  };

  if (typeof apiObj.updateUserApproval === 'function') {
    const res = await apiObj.updateUserApproval(payload.email, {
      approval_status: payload.approval_status,
      trayecto: payload.trayecto,
      section_id: payload.section_id,
    });
    if (res && 'user' in res && res.user) return res.user;
    if (res && 'email' in res) return res as ApiUser;
  }

  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}/api/users/${encodeURIComponent(payload.email)}/approval`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      approval_status: payload.approval_status,
      trayecto: payload.trayecto,
      section_id: payload.section_id,
    }),
  });

  if (!resp.ok) {
    let msg = `Error ${resp.status} al sincronizar aprobación con la base de datos.`;
    try {
      const errData = await resp.json();
      if (errData?.error) msg = errData.error;
    } catch { /* ignore */ }
    throw new Error(msg);
  }

  const data = await resp.json();
  return (data?.user as ApiUser) ?? null;
}

// ═══ Telemetría: registro de comandos y sesiones ═══════

export function logCommand(entry: CommandLogEntry): void {
  try {
    const raw = localStorage.getItem(CMD_LOG_KEY);
    const log: CommandLogEntry[] = raw ? JSON.parse(raw) : [];
    log.push(entry);
    localStorage.setItem(CMD_LOG_KEY, JSON.stringify(log.slice(-2000)));
  } catch { /* ignore */ }
}

export function getCommandLog(email?: string): CommandLogEntry[] {
  try {
    const raw = localStorage.getItem(CMD_LOG_KEY);
    const log: CommandLogEntry[] = raw ? JSON.parse(raw) : [];
    return email ? log.filter((e) => e.email === email) : log;
  } catch { return []; }
}

export function startSession(email: string): void {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const sessions: StudentSession[] = raw ? JSON.parse(raw) : [];
    sessions.push({
      email, startedAt: Date.now(), endedAt: null,
      commandCount: 0, errorCount: 0, stepsCompleted: 0,
    });
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(-500)));
  } catch { /* ignore */ }
}

export function updateCurrentSession(
  email: string,
  delta: { commands?: number; errors?: number; steps?: number },
): void {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const sessions: StudentSession[] = raw ? JSON.parse(raw) : [];
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (sessions[i].email === email && sessions[i].endedAt === null) {
        sessions[i].commandCount += delta.commands ?? 0;
        sessions[i].errorCount += delta.errors ?? 0;
        sessions[i].stepsCompleted += delta.steps ?? 0;
        break;
      }
    }
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch { /* ignore */ }
}

export function endSession(email: string): void {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const sessions: StudentSession[] = raw ? JSON.parse(raw) : [];
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (sessions[i].email === email && sessions[i].endedAt === null) {
        sessions[i].endedAt = Date.now();
        break;
      }
    }
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch { /* ignore */ }
}

export function getSessions(email?: string): StudentSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const sessions: StudentSession[] = raw ? JSON.parse(raw) : [];
    return email ? sessions.filter((s) => s.email === email) : sessions;
  } catch { return []; }
}

// ═══ Mensajería Docente → Estudiante ══════════════════

export function getMessages(): Message[] {
  try {
    const raw = localStorage.getItem(MESSAGES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveMessages(list: Message[]): void {
  try {
    localStorage.setItem(MESSAGES_KEY, JSON.stringify(list.slice(-1000)));
  } catch { /* ignore */ }
}

export function sendMessage(
  from: RegisteredUser,
  toEmail: string,
  subject: string,
  body: string,
): AuthResult {
  if (!subject.trim()) return { success: false, error: 'El asunto no puede estar vacío.' };
  if (!body.trim()) return { success: false, error: 'El mensaje no puede estar vacío.' };
  const target = findUserByEmail(toEmail);
  if (!target) return { success: false, error: 'El destinatario no existe.' };

  const list = getMessages();
  list.push({
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fromEmail: from.email,
    fromName: `${from.nombre} ${from.apellido}`.trim(),
    toEmail: target.email,
    subject: subject.trim(),
    body: body.trim(),
    sentAt: Date.now(),
    read: false,
  });
  saveMessages(list);
  return { success: true };
}

export function getInbox(email: string): Message[] {
  const key = email.trim().toLowerCase();
  return getMessages()
    .filter((m) => m.toEmail === key)
    .sort((a, b) => b.sentAt - a.sentAt);
}

export function getThread(teacherEmail: string, studentEmail: string): Message[] {
  const t = teacherEmail.trim().toLowerCase();
  const s = studentEmail.trim().toLowerCase();
  return getMessages()
    .filter((m) => m.fromEmail === t && m.toEmail === s)
    .sort((a, b) => a.sentAt - b.sentAt);
}

export function countUnread(email: string): number {
  return getInbox(email).filter((m) => !m.read).length;
}

export function markAllRead(email: string): void {
  const key = email.trim().toLowerCase();
  const list = getMessages();
  let changed = false;
  for (const m of list) {
    if (m.toEmail === key && !m.read) { m.read = true; changed = true; }
  }
  if (changed) saveMessages(list);
}

export function deleteMessage(id: string): void {
  saveMessages(getMessages().filter((m) => m.id !== id));
}

// ═══ Notificaciones del sistema (bandeja SuperAdmin) ══

export interface SystemNotification {
  id: string;
  type: 'teacher_request' | 'teacher_approved' | 'teacher_rejected' | 'info';
  title: string;
  body: string;
  targetEmail: string;
  relatedEmail?: string;
  createdAt: number;
  read: boolean;
}

const NOTIFICATIONS_KEY = 'upta_notifications_v1';

function readNotifications(): SystemNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function writeNotifications(list: SystemNotification[]): void {
  try {
    localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(list.slice(-300)));
  } catch { /* ignore */ }
}

export function pushNotification(
  n: Omit<SystemNotification, 'id' | 'createdAt' | 'read'>,
): void {
  const list = readNotifications();
  list.push({
    ...n,
    id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    read: false,
  });
  writeNotifications(list);
}

export function getNotifications(email: string): SystemNotification[] {
  const key = email.trim().toLowerCase();
  return readNotifications()
    .filter((n) => n.targetEmail === key)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function countUnreadNotifications(email: string): number {
  return getNotifications(email).filter((n) => !n.read).length;
}

export function markNotificationsRead(email: string): void {
  const key = email.trim().toLowerCase();
  const list = readNotifications();
  let changed = false;
  for (const n of list) {
    if (n.targetEmail === key && !n.read) { n.read = true; changed = true; }
  }
  if (changed) writeNotifications(list);
}

export function dismissNotification(id: string): void {
  writeNotifications(readNotifications().filter((n) => n.id !== id));
}

// ═══ Flujo de autorización de cuentas docentes ════════

export function getPendingTeachers(): RegisteredUser[] {
  return Object.values(getUsersDb())
    .filter((u) => u.role === 'profesor' && u.approvalStatus === 'pending')
    .sort((a, b) => a.registeredAt.localeCompare(b.registeredAt));
}

export function countPendingTeachers(): number {
  return getPendingTeachers().length;
}

export async function approveTeacher(
  email: string,
  trayecto: string,
  reviewerEmail: string,
): Promise<AuthResult> {
  const db = getUsersDb();
  const key = email.trim().toLowerCase();
  const user = db[key];
  if (!user) return { success: false, error: 'Usuario no encontrado.' };
  if (user.role !== 'profesor') {
    return { success: false, error: 'Solo las cuentas docentes requieren autorización.' };
  }
  const assignedTrayecto = trayecto?.trim() || user.trayecto || TRAYECTOS[0];
  if (!assignedTrayecto) {
    return { success: false, error: 'Debes asignar un Trayecto al aprobar al docente.' };
  }

  try {
    const updatedApiUser = await syncApprovalWithApi({
      email: user.email,
      approval_status: 'approved',
      trayecto: assignedTrayecto,
      section_id: user.sectionId ?? null,
    });

    user.approvalStatus = 'approved';
    user.active = true;
    user.trayecto = updatedApiUser?.trayecto || assignedTrayecto;
    if (updatedApiUser?.section_id !== undefined) {
      user.sectionId = updatedApiUser.section_id;
    }
    user.reviewedBy = reviewerEmail.trim().toLowerCase();
    user.reviewedAt = new Date().toISOString();
    user.rejectionReason = null;
    saveUsersDb(db);

    pushNotification({
      type: 'teacher_approved',
      title: '✅ Cuenta docente autorizada',
      body: `Tu solicitud fue aprobada. Se te asignó ${user.trayecto}. Ya puedes iniciar sesión.`,
      targetEmail: user.email,
      relatedEmail: user.email,
    });

    return { success: true, user };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo aprobar la cuenta en la base de datos.',
    };
  }
}

export async function rejectTeacher(
  email: string,
  reviewerEmail: string,
  reason?: string,
): Promise<AuthResult> {
  const db = getUsersDb();
  const key = email.trim().toLowerCase();
  const user = db[key];
  if (!user) return { success: false, error: 'Usuario no encontrado.' };

  const cleanReason = reason?.trim() || 'No se indicó un motivo.';

  try {
    await syncApprovalWithApi({
      email: user.email,
      approval_status: 'rejected',
      trayecto: user.trayecto || null,
      section_id: null,
    });

    user.approvalStatus = 'rejected';
    user.active = false;
    user.sectionId = null;
    user.reviewedBy = reviewerEmail.trim().toLowerCase();
    user.reviewedAt = new Date().toISOString();
    user.rejectionReason = cleanReason;
    saveUsersDb(db);

    pushNotification({
      type: 'teacher_rejected',
      title: '❌ Solicitud docente rechazada',
      body: `Tu solicitud no fue aprobada. Motivo: ${cleanReason}`,
      targetEmail: user.email,
      relatedEmail: user.email,
    });

    return { success: true, user };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo rechazar la solicitud en la base de datos.',
    };
  }
}

// ═══ Jerarquía Docente → Estudiantes por Trayecto ═════

export function getTeachersByTrayecto(trayecto: string): RegisteredUser[] {
  return Object.values(getUsersDb())
    .filter(
      (u) =>
        u.role === 'profesor' &&
        u.active &&
        u.approvalStatus === 'approved' &&
        u.trayecto === trayecto,
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function getAllTeachers(): RegisteredUser[] {
  return Object.values(getUsersDb())
    .filter((u) => u.role === 'profesor')
    .sort((a, b) => a.trayecto.localeCompare(b.trayecto) || a.nombre.localeCompare(b.nombre));
}

export function getStudentsByTeacher(teacherEmail: string): RegisteredUser[] {
  const key = teacherEmail.trim().toLowerCase();
  return Object.values(getUsersDb())
    .filter((u) => u.role === 'estudiante' && u.teacherEmail === key)
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function getUnassignedStudents(): RegisteredUser[] {
  const teachers = new Set(getAllTeachers().map((t) => t.email));
  return Object.values(getUsersDb())
    .filter((u) => u.role === 'estudiante' && (!u.teacherEmail || !teachers.has(u.teacherEmail)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export interface TeacherAssignment {
  teacher: RegisteredUser;
  students: RegisteredUser[];
  activeStudents: number;
}

export function getAssignmentMatrix(trayectoFilter?: string): TeacherAssignment[] {
  return getAllTeachers()
    .filter((t) => t.approvalStatus === 'approved')
    .filter((t) => !trayectoFilter || t.trayecto === trayectoFilter)
    .map((teacher) => {
      const students = getStudentsByTeacher(teacher.email);
      return {
        teacher,
        students,
        activeStudents: students.filter((s) => s.active).length,
      };
    });
}

export function assignStudentToTeacher(
  studentEmail: string,
  teacherEmail: string | null,
): AuthResult {
  const db = getUsersDb();
  const sKey = studentEmail.trim().toLowerCase();
  const student = db[sKey];
  if (!student) return { success: false, error: 'Estudiante no encontrado.' };
  if (student.role !== 'estudiante') {
    return { success: false, error: 'Solo los estudiantes pueden tener docente asignado.' };
  }
  if (teacherEmail) {
    const tKey = teacherEmail.trim().toLowerCase();
    const teacher = db[tKey];
    if (!teacher || teacher.role !== 'profesor') {
      return { success: false, error: 'El docente indicado no existe o no tiene rol de profesor.' };
    }
    student.teacherEmail = tKey;
  } else {
    student.teacherEmail = null;
  }
  saveUsersDb(db);
  return { success: true, user: student };
}

// ═══ Métricas globales en tiempo real (SuperAdmin) ════

export interface GlobalMetrics {
  totalTeachers: number;
  totalStudents: number;
  activeToday: number;
  onlineNow: number;
  unassignedStudents: number;
  inactiveAccounts: number;
  byTrayecto: { trayecto: string; teachers: number; students: number }[];
}

export function getGlobalMetrics(): GlobalMetrics {
  const all = Object.values(getUsersDb()).filter(
    (u) => !isRootAdmin(u.email) && u.role !== 'administrador',
  );
  const teachers = all.filter((u) => u.role === 'profesor');
  const students = all.filter((u) => u.role === 'estudiante');

  const DAY = 86400000;
  const now = Date.now();
  const log = getCommandLog();

  const activeEmails = new Set(
    log.filter((e) => now - e.timestamp < DAY).map((e) => e.email),
  );
  const onlineEmails = new Set(
    log.filter((e) => now - e.timestamp < 5 * 60000).map((e) => e.email),
  );

  return {
    totalTeachers: teachers.length,
    totalStudents: students.length,
    activeToday: activeEmails.size,
    onlineNow: onlineEmails.size,
    unassignedStudents: getUnassignedStudents().length,
    inactiveAccounts: all.filter((u) => !u.active).length,
    byTrayecto: TRAYECTOS.map((t) => ({
      trayecto: t,
      teachers: teachers.filter((u) => u.trayecto === t).length,
      students: students.filter((u) => u.trayecto === t).length,
    })),
  };
}

export function isActiveToday(email: string): boolean {
  const DAY = 86400000;
  const now = Date.now();
  return getCommandLog(email).some((e) => now - e.timestamp < DAY);
}

// ═══ Suplantación de identidad (soporte) ══════════════

const IMPERSONATE_KEY = 'upta_impersonate_v1';

export interface ImpersonationState {
  adminEmail: string;
  targetEmail: string;
  startedAt: number;
}

export function startImpersonation(adminEmail: string, targetEmail: string): AuthResult {
  const target = findUserByEmail(targetEmail);
  if (!target) return { success: false, error: 'Usuario no encontrado.' };
  if (isRootAdmin(targetEmail)) {
    return { success: false, error: 'No puedes suplantar la cuenta de administrador.' };
  }
  try {
    localStorage.setItem(IMPERSONATE_KEY, JSON.stringify({
      adminEmail: adminEmail.trim().toLowerCase(),
      targetEmail: target.email,
      startedAt: Date.now(),
    }));
  } catch { /* ignore */ }
  return { success: true, user: target };
}

export function getImpersonation(): ImpersonationState | null {
  try {
    const raw = localStorage.getItem(IMPERSONATE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function stopImpersonation(): void {
  localStorage.removeItem(IMPERSONATE_KEY);
}

// ═══ Administración de usuarios (estudiante / docente) ══

export function listAllUsers(): RegisteredUser[] {
  return Object.values(getUsersDb())
    .filter((u) => !isRootAdmin(u.email) && u.role !== 'administrador')
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function listUsersByRole(): {
  profesores: RegisteredUser[];
  estudiantes: RegisteredUser[];
} {
  const all = listAllUsers();
  return {
    profesores: all.filter((u) => u.role === 'profesor'),
    estudiantes: all.filter((u) => u.role === 'estudiante'),
  };
}

export function changeUserRole(email: string, role: UserRole): AuthResult {
  const db = getUsersDb();
  const key = email.trim().toLowerCase();
  if (!db[key]) return { success: false, error: 'Usuario no encontrado.' };

  if (isRootAdmin(key) || db[key].role === 'administrador') {
    return { success: false, error: 'El administrador principal no puede cambiar de rol.' };
  }

  if (role !== 'estudiante' && role !== 'profesor') {
    return {
      success: false,
      error: 'Solo se permiten los roles de estudiante o docente.',
    };
  }

  db[key].role = role;
  if (role === 'profesor') {
    db[key].teacherEmail = null;
  } else {
    db[key].sectionId = null;
  }
  saveUsersDb(db);
  const session = getCurrentSession();
  if (session?.email === key) setCurrentSession(db[key]);
  return { success: true, user: db[key] };
}

export function toggleUserActive(email: string): AuthResult {
  const db = getUsersDb();
  const key = email.trim().toLowerCase();
  if (!db[key]) return { success: false, error: 'Usuario no encontrado.' };
  if (isRootAdmin(key) || db[key].role === 'administrador') {
    return { success: false, error: 'La cuenta del administrador no puede desactivarse.' };
  }
  db[key].active = !db[key].active;
  saveUsersDb(db);
  return { success: true, user: db[key] };
}

export interface DeletionImpact {
  canDelete: boolean;
  reason?: string;
  isTeacher: boolean;
  orphanedStudents: number;
  commandLogs: number;
  messages: number;
}

export function previewDeletion(email: string): DeletionImpact {
  const key = email.trim().toLowerCase();
  const user = getUsersDb()[key];

  if (!user) {
    return {
      canDelete: false, reason: 'Usuario no encontrado.',
      isTeacher: false, orphanedStudents: 0, commandLogs: 0, messages: 0,
    };
  }
  if (isRootAdmin(key) || user.role === 'administrador') {
    return {
      canDelete: false, reason: 'La cuenta del administrador no puede eliminarse.',
      isTeacher: false, orphanedStudents: 0, commandLogs: 0, messages: 0,
    };
  }

  const isTeacher = user.role === 'profesor';
  return {
    canDelete: true,
    isTeacher,
    orphanedStudents: isTeacher ? getStudentsByTeacher(key).length : 0,
    commandLogs: getCommandLog(key).length,
    messages: getMessages().filter((m) => m.toEmail === key || m.fromEmail === key).length,
  };
}

export function deleteUser(email: string): AuthResult {
  const db = getUsersDb();
  const key = email.trim().toLowerCase();
  const user = db[key];

  if (!user) return { success: false, error: 'Usuario no encontrado.' };
  if (isRootAdmin(key) || user.role === 'administrador') {
    return { success: false, error: 'La cuenta del administrador no puede eliminarse.' };
  }

  if (user.role === 'profesor') {
    for (const u of Object.values(db)) {
      if (u.role === 'estudiante' && u.teacherEmail === key) {
        u.teacherEmail = null;
      }
    }
  }

  delete db[key];
  saveUsersDb(db);

  try {
    localStorage.removeItem(`upta_progress_v4_${key}`);

    const logs = getCommandLog().filter((e) => e.email !== key);
    localStorage.setItem(CMD_LOG_KEY, JSON.stringify(logs));

    const sessions = getSessions().filter((s) => s.email !== key);
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));

    saveMessages(getMessages().filter((m) => m.toEmail !== key && m.fromEmail !== key));

    writeNotifications(
      readNotifications().filter((n) => n.targetEmail !== key && n.relatedEmail !== key),
    );
  } catch { /* ignore */ }

  return { success: true };
}

export function toggleTeacherCascade(email: string, active: boolean): AuthResult {
  const db = getUsersDb();
  const key = email.trim().toLowerCase();
  const teacher = db[key];

  if (!teacher) return { success: false, error: 'Docente no encontrado.' };
  if (isRootAdmin(key) || teacher.role === 'administrador') {
    return { success: false, error: 'La cuenta del administrador no puede desactivarse.' };
  }

  teacher.active = active;
  for (const u of Object.values(db)) {
    if (u.role === 'estudiante' && u.teacherEmail === key) {
      u.active = active;
    }
  }
  saveUsersDb(db);
  return { success: true, user: teacher };
}

export function bulkToggleActive(emails: string[], active: boolean): number {
  const db = getUsersDb();
  let n = 0;
  for (const e of emails) {
    const key = e.trim().toLowerCase();
    if (db[key] && !isRootAdmin(key) && db[key].role !== 'administrador') {
      db[key].active = active;
      n++;
    }
  }
  saveUsersDb(db);
  return n;
}

function seedDb(): Record<string, RegisteredUser> {
  const initial: Record<string, RegisteredUser> = {};
  for (const u of DEMO_USERS) initial[u.email.toLowerCase()] = u;
  localStorage.setItem(USERS_DB_KEY, JSON.stringify(initial));
  return initial;
}

export function getUsersDb(): Record<string, RegisteredUser> {
  try {
    const raw = localStorage.getItem(USERS_DB_KEY);
    if (!raw) return seedDb();

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return seedDb();

    let mutated = false;
    for (const demo of DEMO_USERS) {
      if (!parsed[demo.email.toLowerCase()]) {
        parsed[demo.email.toLowerCase()] = demo;
        mutated = true;
      }
    }
    for (const key of Object.keys(parsed)) {
      if (!parsed[key].role) { parsed[key].role = 'estudiante'; mutated = true; }
      if (parsed[key].active === undefined) { parsed[key].active = true; mutated = true; }
      if (!parsed[key].approvalStatus) { parsed[key].approvalStatus = 'approved'; mutated = true; }
      if (parsed[key].role === 'administrador' && key !== ROOT_ADMIN_EMAIL) {
        parsed[key].role = 'profesor';
        mutated = true;
      }
      if (key === ROOT_ADMIN_EMAIL) {
        if (parsed[key].role !== 'administrador') { parsed[key].role = 'administrador'; mutated = true; }
        if (!parsed[key].active) { parsed[key].active = true; mutated = true; }
      }
    }
    if (mutated) localStorage.setItem(USERS_DB_KEY, JSON.stringify(parsed));
    return parsed;
  } catch {
    return seedDb();
  }
}

export function saveUsersDb(db: Record<string, RegisteredUser>): void {
  try {
    localStorage.setItem(USERS_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore quota error
  }
}

export function findUserByEmail(email: string): RegisteredUser | null {
  const db = getUsersDb();
  return db[email.trim().toLowerCase()] || null;
}

export function findUserByCedula(cedula: string): RegisteredUser | null {
  const db = getUsersDb();
  const cleanCed = cedula.trim();
  for (const user of Object.values(db)) {
    if (user.cedula === cleanCed) {
      return user;
    }
  }
  return null;
}

export function findUserByTelefono(telefono: string): RegisteredUser | null {
  const db = getUsersDb();
  const cleanTel = telefono.trim();
  for (const user of Object.values(db)) {
    if (user.telefono === cleanTel) {
      return user;
    }
  }
  return null;
}

export interface AuthResult {
  success: boolean;
  error?: string;
  user?: RegisteredUser;
}

function mapApiRoleToEngineRole(role?: string): UserRole {
  if (role === 'administrador' || role === 'superadmin') return 'administrador';
  if (role === 'profesor' || role === 'docente') return 'profesor';
  return 'estudiante';
}

function mergeApiUserWithLocal(
  apiUser: ApiUser,
  fallback: Partial<RegisteredUser>,
): RegisteredUser {
  const emailLower = (apiUser.email || fallback.email || '').trim().toLowerCase();
  const existing = findUserByEmail(emailLower);
  const fullNameParts = (apiUser.full_name || '').trim().split(/\s+/).filter(Boolean);
  const nombre =
    fallback.nombre?.trim() ||
    existing?.nombre ||
    fullNameParts[0] ||
    'Usuario';
  const apellido =
    fallback.apellido?.trim() ||
    existing?.apellido ||
    fullNameParts.slice(1).join(' ') ||
    '';

  const role =
    emailLower === ROOT_ADMIN_EMAIL
      ? 'administrador'
      : mapApiRoleToEngineRole(apiUser.role || fallback.role || existing?.role);

  const apiApprovalRaw = String(apiUser.approval_status || '').trim().toLowerCase();
  const approvalStatus: ApprovalStatus =
    apiApprovalRaw === 'pendiente' || apiApprovalRaw === 'pending'
      ? 'pending'
      : apiApprovalRaw === 'rechazado' || apiApprovalRaw === 'rejected'
        ? 'rejected'
        : apiApprovalRaw === 'aprobado' || apiApprovalRaw === 'approved'
          ? 'approved'
          : (existing?.approvalStatus ?? 'approved');

  const mascotSpecies: MascotSpecies =
    (apiUser.mascot_name as MascotSpecies) ||
    fallback.mascotSpecies ||
    existing?.mascotSpecies ||
    'pinguino';

  const mascotGender: MascotGender =
    (apiUser.mascot_gender as MascotGender) ||
    fallback.mascotGender ||
    existing?.mascotGender ||
    'masculino';

  return {
    id: apiUser.id ?? existing?.id,
    nombre,
    apellido,
    email: emailLower,
    cedula: (apiUser.cedula ?? fallback.cedula ?? existing?.cedula ?? '').trim(),
    trayecto: apiUser.trayecto || fallback.trayecto || existing?.trayecto || 'Trayecto I',
    sectionId: apiUser.section_id ?? fallback.sectionId ?? existing?.sectionId ?? null,
    genero: fallback.genero || existing?.genero || 'masculino',
    telefono: fallback.telefono?.trim() || existing?.telefono || '',
    passwordHash: fallback.passwordHash || existing?.passwordHash || '',
    mascotSpecies,
    mascotGender,
    registeredAt: apiUser.created_at || existing?.registeredAt || new Date().toISOString(),
    role,
    active: approvalStatus === 'approved' ? true : (existing?.active ?? false),
    lastLogin: apiUser.last_seen || new Date().toISOString(),
    approvalStatus,
    reviewedBy: existing?.reviewedBy ?? null,
    reviewedAt: existing?.reviewedAt ?? null,
    rejectionReason: existing?.rejectionReason ?? null,
    teacherEmail: fallback.teacherEmail ?? existing?.teacherEmail ?? null,
  };
}

export async function registerUser(payload: {
  nombre: string;
  apellido: string;
  email: string;
  cedula: string;
  trayecto: string;
  genero: string;
  telefono: string;
  password: string;
  mascotSpecies: MascotSpecies;
  mascotGender: MascotGender;
  teacherEmail?: string;
  requestedRole?: 'estudiante' | 'profesor';
  sectionId?: number | null;
}): Promise<AuthResult> {
  const emailLower = payload.email.trim().toLowerCase();

  if (!/^[a-zA-Z0-9._%+\-]+@gmail\.com$/.test(emailLower)) {
    return {
      success: false,
      error: 'El correo electrónico debe ser una cuenta Gmail válida (ejemplo@gmail.com).',
    };
  }

  if (!isValidPhone(payload.telefono)) {
    return { success: false, error: PHONE_HINT };
  }

  if (!/^\d{8}$/.test(payload.cedula.trim())) {
    return { success: false, error: 'La cédula debe tener exactamente 8 dígitos.' };
  }

  const existingEmail = findUserByEmail(emailLower);
  if (existingEmail) {
    return {
      success: false,
      error: 'Este correo electrónico ya está registrado. Por favor inicia sesión.',
    };
  }

  const existingCedula = findUserByCedula(payload.cedula);
  if (existingCedula) {
    return {
      success: false,
      error: `La cédula ${payload.cedula} ya se encuentra registrada en el sistema.`,
    };
  }

  const existingTel = findUserByTelefono(payload.telefono);
  if (existingTel) {
    return {
      success: false,
      error: `El número de teléfono ${payload.telefono} ya está registrado con otra cuenta.`,
    };
  }

  const isTeacherRequest = payload.requestedRole === 'profesor';
  const role: 'estudiante' | 'profesor' = isTeacherRequest ? 'profesor' : 'estudiante';
  const fullName = `${payload.nombre.trim()} ${payload.apellido.trim()}`.trim();
  const chosenTrayecto = payload.trayecto || TRAYECTOS[0];

  let apiUser: ApiUser;

  try {
    apiUser = await api.register({
      full_name: fullName,
      email: emailLower,
      cedula: payload.cedula.trim(),
      role,
      trayecto: chosenTrayecto,
      section_id: payload.sectionId ?? null,
      mascot_name: payload.mascotSpecies,
      mascot_gender: payload.mascotGender,
    });
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo registrar la cuenta en el servidor.',
    };
  }

  const newUser = mergeApiUserWithLocal(apiUser, {
    nombre: payload.nombre.trim(),
    apellido: payload.apellido.trim(),
    email: emailLower,
    cedula: payload.cedula.trim(),
    trayecto: chosenTrayecto,
    sectionId: payload.sectionId ?? null,
    genero: payload.genero,
    telefono: payload.telefono.trim(),
    passwordHash: hashPassword(payload.password),
    mascotSpecies: payload.mascotSpecies,
    mascotGender: payload.mascotGender,
    registeredAt: new Date().toISOString(),
    role,
    active: !isTeacherRequest,
    approvalStatus: isTeacherRequest ? 'pending' : 'approved',
    teacherEmail: isTeacherRequest
      ? null
      : (payload.teacherEmail?.trim().toLowerCase() ??
        getTeachersByTrayecto(chosenTrayecto)[0]?.email ??
        null),
  });

  const db = getUsersDb();
  db[emailLower] = newUser;
  saveUsersDb(db);

  if (isTeacherRequest) {
    pushNotification({
      type: 'teacher_request',
      title: 'Nueva solicitud de cuenta docente',
      body: `${newUser.nombre} ${newUser.apellido} (C.I. ${newUser.cedula}) solicita acceso como docente (${chosenTrayecto}).`,
      targetEmail: ROOT_ADMIN_EMAIL,
      relatedEmail: newUser.email,
    });
    return { success: true, user: newUser };
  }

  setCurrentSession(newUser);
  startSession(emailLower);
  return { success: true, user: newUser };
}

export async function loginUser(email: string, password: string): Promise<AuthResult> {
  const emailLower = email.trim().toLowerCase();

  if (!/^[a-zA-Z0-9._%+\-]+@gmail\.com$/.test(emailLower)) {
    return {
      success: false,
      error: 'El correo electrónico debe ser una cuenta Gmail válida (ejemplo@gmail.com).',
    };
  }

  const localUser = findUserByEmail(emailLower);

  try {
    const apiUser = await api.login(emailLower);
    const merged = mergeApiUserWithLocal(apiUser, {
      email: emailLower,
      passwordHash: localUser?.passwordHash ?? '',
    });

    if (localUser?.passwordHash && password) {
      const providedHash = hashPassword(password);
      if (localUser.passwordHash !== providedHash) {
        return {
          success: false,
          error: 'La contraseña ingresada es incorrecta. Por favor verifica tus credenciales.',
        };
      }
    }

    if (merged.approvalStatus === 'pending') {
      return {
        success: false,
        error: '⏳ Tu cuenta docente está pendiente de autorización por el administrador. Recibirás acceso cuando sea aprobada.',
      };
    }
    if (merged.approvalStatus === 'rejected') {
      return {
        success: false,
        error: `❌ Tu solicitud de cuenta docente fue rechazada. Motivo: ${merged.rejectionReason ?? 'no especificado'}`,
      };
    }
    if (merged.active === false) {
      return {
        success: false,
        error: 'Tu cuenta ha sido desactivada. Contacta al administrador de la plataforma.',
      };
    }

    const db = getUsersDb();
    db[emailLower] = merged;
    saveUsersDb(db);
    setCurrentSession(merged);
    startSession(emailLower);
    return { success: true, user: merged };
  } catch (err) {
    if (!localUser) {
      return {
        success: false,
        error:
          err instanceof Error && err.message
            ? err.message
            : 'No existe ninguna cuenta registrada con este correo electrónico. Puedes crear tu cuenta en la pestaña "Crear Cuenta".',
      };
    }

    const providedHash = hashPassword(password);
    if (localUser.passwordHash !== providedHash) {
      return {
        success: false,
        error: 'La contraseña ingresada es incorrecta. Por favor verifica tus credenciales.',
      };
    }

    if (localUser.approvalStatus === 'pending') {
      return {
        success: false,
        error: '⏳ Tu cuenta docente está pendiente de autorización por el administrador. Recibirás acceso cuando sea aprobada.',
      };
    }
    if (localUser.approvalStatus === 'rejected') {
      return {
        success: false,
        error: `❌ Tu solicitud de cuenta docente fue rechazada. Motivo: ${localUser.rejectionReason ?? 'no especificado'}`,
      };
    }
    if (localUser.active === false) {
      return {
        success: false,
        error: 'Tu cuenta ha sido desactivada. Contacta al administrador de la plataforma.',
      };
    }

    const db = getUsersDb();
    db[emailLower].lastLogin = new Date().toISOString();
    saveUsersDb(db);
    setCurrentSession(db[emailLower]);
    startSession(emailLower);
    return { success: true, user: db[emailLower] };
  }
}

export function getCurrentSession(): RegisteredUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const user = JSON.parse(raw) as RegisteredUser;
    if (!user || !user.email) return null;
    const verified = findUserByEmail(user.email);
    return verified || user;
  } catch {
    return null;
  }
}

export function setCurrentSession(user: RegisteredUser | null): void {
  try {
    if (!user) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    }
  } catch {
    // ignore
  }
}

export function logoutUser(): void {
  localStorage.removeItem(SESSION_KEY);
}

export function updateUserProfile(email: string, updates: Partial<RegisteredUser>): AuthResult {
  const db = getUsersDb();
  const emailLower = email.trim().toLowerCase();
  const existing = db[emailLower];
  if (!existing) {
    return { success: false, error: 'Usuario no encontrado.' };
  }

  const safe: Partial<RegisteredUser> = {};
  if (updates.nombre !== undefined)        safe.nombre = updates.nombre.trim();
  if (updates.apellido !== undefined)      safe.apellido = updates.apellido.trim();
  if (updates.telefono !== undefined)      safe.telefono = updates.telefono.trim();
  if (updates.mascotSpecies !== undefined) safe.mascotSpecies = updates.mascotSpecies;
  if (updates.mascotGender !== undefined)  safe.mascotGender = updates.mascotGender;

  if (safe.telefono && safe.telefono !== existing.telefono) {
    if (!isValidPhone(safe.telefono)) {
      return { success: false, error: PHONE_HINT };
    }
    const dupe = findUserByTelefono(safe.telefono);
    if (dupe && dupe.email !== existing.email) {
      return { success: false, error: 'Ese teléfono ya está registrado en otra cuenta.' };
    }
  }

  const updated: RegisteredUser = {
    ...existing,
    ...safe,
    email:          existing.email,
    cedula:         existing.cedula,
    trayecto:       existing.trayecto,
    genero:         existing.genero,
    teacherEmail:   existing.teacherEmail,
    role:           existing.role,
    active:         existing.active,
    approvalStatus: existing.approvalStatus,
    passwordHash:   existing.passwordHash,
    registeredAt:   existing.registeredAt,
  };

  db[emailLower] = updated;
  saveUsersDb(db);
  setCurrentSession(updated);
  return { success: true, user: updated };
}

export function adminUpdateUser(
  email: string,
  updates: Partial<RegisteredUser>,
): AuthResult {
  const db = getUsersDb();
  const key = email.trim().toLowerCase();
  const existing = db[key];
  if (!existing) return { success: false, error: 'Usuario no encontrado.' };

  if (updates.cedula && updates.cedula !== existing.cedula) {
    const dupe = findUserByCedula(updates.cedula);
    if (dupe && dupe.email !== existing.email) {
      return { success: false, error: 'Esa cédula ya está registrada en otra cuenta.' };
    }
  }

  let teacherEmail = updates.teacherEmail ?? existing.teacherEmail;
  if (updates.trayecto && updates.trayecto !== existing.trayecto) {
    const current = teacherEmail ? db[teacherEmail] : null;
    if (!current || current.trayecto !== updates.trayecto) {
      teacherEmail = getTeachersByTrayecto(updates.trayecto)[0]?.email ?? null;
    }
  }

  db[key] = { ...existing, ...updates, teacherEmail, email: existing.email };
  saveUsersDb(db);

  const session = getCurrentSession();
  if (session?.email === key) setCurrentSession(db[key]);

  return { success: true, user: db[key] };
}

export function updateUserPassword(email: string, actualPwd: string, nuevaPwd: string): AuthResult {
  const db = getUsersDb();
  const emailLower = email.trim().toLowerCase();
  const existing = db[emailLower];
  if (!existing) {
    return { success: false, error: 'Usuario no encontrado.' };
  }

  if (existing.passwordHash !== hashPassword(actualPwd)) {
    return { success: false, error: 'La contraseña actual no es correcta.' };
  }

  existing.passwordHash = hashPassword(nuevaPwd);
  db[emailLower] = existing;
  saveUsersDb(db);
  setCurrentSession(existing);
  return { success: true, user: existing };
}
```[cite: 8, 17]

---

### 2. `src/components/SuperAdminPanel.tsx` actualizado (espera la confirmación de Neon al aprobar/rechazar)

```tsx
// ============================================================
// 🛡️ SUPERADMIN — Métricas globales, matriz Docente→Estudiantes
// Modo Dios Total y suplantación de identidad para soporte
// ============================================================

import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  RegisteredUser, UserRole, ROLE_META, TRAYECTOS, TRAYECTO_META, getTrayectoMeta,
  getGlobalMetrics, getAssignmentMatrix, getUnassignedStudents,
  assignStudentToTeacher, getAllTeachers, isActiveToday,
  changeUserRole, toggleUserActive, deleteUser, isRootAdmin,
  startImpersonation, getPendingTeachers, approveTeacher, rejectTeacher,
  getNotifications, markNotificationsRead, dismissNotification,
  previewDeletion, toggleTeacherCascade, DeletionImpact, adminUpdateUser,
} from '../engine/authEngine';
import { createDefaultLevels, calculateProgress, MissionLevel } from '../engine/progressEngine';
import { api, ApiSection } from '../services/api';
import { playSound } from '../utils/soundSynth';

interface SuperAdminPanelProps {
  currentEmail: string;
  godMode: boolean;
  onToggleGodMode: () => void;
  onImpersonate: (user: RegisteredUser) => void;
}

const MASCOT_EMOJI: Record<string, string> = {
  pinguino: '🐧', zorro: '🦊', buho: '🦉', dragon: '🐉',
};

function loadLevels(email: string): MissionLevel[] {
  try {
    const raw = localStorage.getItem(`upta_progress_v4_${email.toLowerCase()}`);
    if (raw) {
      const p = JSON.parse(raw);
      if (Array.isArray(p.levels) && p.levels.length && typeof p.levels[0].trayectoId === 'number') {
        return p.levels;
      }
    }
  } catch { /* ignore */ }
  return createDefaultLevels();
}

export default function SuperAdminPanel({
  currentEmail, godMode, onToggleGodMode, onImpersonate,
}: SuperAdminPanelProps) {
  const [version, setVersion] = useState(0);
  const [trayectoFilter, setTrayectoFilter] = useState<string>('todos');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [reassign, setReassign] = useState<RegisteredUser | null>(null);
  const [sections, setSections] = useState<ApiSection[]>([]);
  const [approveTarget, setApproveTarget] = useState<RegisteredUser | null>(null);
  const [approving, setApproving] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<RegisteredUser | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [delTarget, setDelTarget] = useState<RegisteredUser | null>(null);
  const [delImpact, setDelImpact] = useState<DeletionImpact | null>(null);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  const notify = useCallback((type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    playSound(type === 'ok' ? 'success' : 'error');
    setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(() => {
    let active = true;
    api.getSections()
      .then((rows) => {
        if (active) setSections(rows || []);
      })
      .catch(() => {
        if (active) setSections([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const getSectionLabel = useCallback((sectionId?: number | null): string => {
    if (!sectionId) return 'No especificada';
    const found = sections.find((s) => s.id === sectionId);
    if (!found) return `Sección #${sectionId}`;
    return found.trayecto ? `${found.name} (${found.trayecto})` : found.name;
  }, [sections]);

  const metrics = useMemo(() => getGlobalMetrics(), [version]); // eslint-disable-line
  const matrix = useMemo(
    () => getAssignmentMatrix(trayectoFilter === 'todos' ? undefined : trayectoFilter),
    [trayectoFilter, version], // eslint-disable-line
  );
  const orphans = useMemo(() => getUnassignedStudents(), [version]); // eslint-disable-line
  const allTeachers = useMemo(() => getAllTeachers(), [version]); // eslint-disable-line
  const pending = useMemo(() => getPendingTeachers(), [version]); // eslint-disable-line
  const notifications = useMemo(() => getNotifications(currentEmail), [version, currentEmail]); // eslint-disable-line

  useEffect(() => { markNotificationsRead(currentEmail); }, [currentEmail]);

  // ─── Autorización de docentes inmediata en Neon + local ──
  const handleApprove = async () => {
    if (!approveTarget || approving) return;
    setApproving(true);
    try {
      const chosenTrayecto = approveTarget.trayecto || TRAYECTOS[0];
      const res = await approveTeacher(approveTarget.email, chosenTrayecto, currentEmail);
      if (res.success) {
        refresh();
        setApproveTarget(null);
        notify('ok', `✅ ${approveTarget.nombre} autorizado de inmediato (${chosenTrayecto}).`);
      } else {
        notify('err', res.error || 'No se pudo aprobar.');
      }
    } finally {
      setApproving(false);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget || rejecting) return;
    setRejecting(true);
    try {
      const res = await rejectTeacher(rejectTarget.email, currentEmail, rejectReason);
      if (res.success) {
        refresh();
        setRejectTarget(null);
        setRejectReason('');
        notify('ok', 'Solicitud rechazada y sincronizada.');
      } else {
        notify('err', res.error || 'No se pudo rechazar.');
      }
    } finally {
      setRejecting(false);
    }
  };

  const matchSearch = (u: RegisteredUser) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${u.nombre} ${u.apellido} ${u.email} ${u.cedula}`.toLowerCase().includes(q);
  };

  const filteredMatrix = matrix.filter(
    (a) => matchSearch(a.teacher) || a.students.some(matchSearch),
  );

  // ─── Acciones ──────────────────────────────────────
  const handleRole = (email: string, role: UserRole) => {
    const res = changeUserRole(email, role);
    if (res.success) { refresh(); notify('ok', `Rol actualizado a ${ROLE_META[role].label}.`); }
    else notify('err', res.error || 'Error al cambiar el rol.');
  };

  const handleToggle = (email: string) => {
    const res = toggleUserActive(email);
    if (res.success) { refresh(); notify('ok', `Cuenta ${res.user?.active ? 'activada' : 'desactivada'}.`); }
    else notify('err', res.error || 'Error.');
  };

  const askDelete = (u: RegisteredUser) => {
    const impact = previewDeletion(u.email);
    if (!impact.canDelete) { notify('err', impact.reason || 'No se puede eliminar.'); return; }
    setDelTarget(u);
    setDelImpact(impact);
    playSound('click');
  };

  const confirmDelete = () => {
    if (!delTarget) return;
    const name = `${delTarget.nombre} ${delTarget.apellido}`;
    const res = deleteUser(delTarget.email);
    if (res.success) {
      refresh();
      setDelTarget(null); setDelImpact(null); setConfirmDel(null);
      notify('ok', `${name} fue eliminado junto con todos sus datos.`);
    } else notify('err', res.error || 'Error al eliminar.');
  };

  const handleDelete = (email: string) => {
    const res = deleteUser(email);
    if (res.success) { refresh(); setConfirmDel(null); notify('ok', 'Usuario eliminado.'); }
    else notify('err', res.error || 'Error.');
  };

  const handleTeacherCascade = (email: string, active: boolean) => {
    const res = toggleTeacherCascade(email, active);
    if (res.success) {
      refresh();
      notify('ok', active
        ? 'Docente y sus estudiantes activados.'
        : 'Docente y sus estudiantes desactivados.');
    } else notify('err', res.error || 'Error.');
  };

  const handleTrayecto = (studentEmail: string, trayecto: string) => {
    const res = adminUpdateUser(studentEmail, { trayecto });
    if (res.success) {
      refresh();
      setReassign(null);
      notify('ok', `Estudiante movido a ${trayecto}.`);
    } else notify('err', res.error || 'Error al cambiar el Trayecto.');
  };

  const handleAssign = (studentEmail: string, teacherEmail: string | null) => {
    const res = assignStudentToTeacher(studentEmail, teacherEmail);
    if (res.success) {
      refresh(); setReassign(null);
      notify('ok', teacherEmail ? 'Estudiante reasignado correctamente.' : 'Estudiante desvinculado.');
    } else notify('err', res.error || 'Error al reasignar.');
  };

  const handleImpersonate = (u: RegisteredUser) => {
    const res = startImpersonation(currentEmail, u.email);
    if (res.success && res.user) {
      playSound('boot');
      onImpersonate(res.user);
    } else notify('err', res.error || 'No se pudo suplantar.');
  };

  const StudentRow = ({ s }: { s: RegisteredUser }) => {
    const levels = loadLevels(s.email);
    const progress = calculateProgress(levels);
    const online = isActiveToday(s.email);
    return (
      <div className={`flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-2.5 rounded-xl border smooth-transition ${
        s.active ? 'bg-[#0e111a] border-[#1f2430] hover:border-[#7c3aed]/30' : 'bg-[#f87171]/5 border-[#f87171]/20'
      }`}>
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="text-sm shrink-0">{MASCOT_EMOJI[s.mascotSpecies] ?? '🎓'}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className={`text-xs font-semibold font-ui truncate ${s.active ? 'text-white' : 'text-[#64748b]'}`}>
                {s.nombre} {s.apellido}
              </p>
              {online && <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" title="Activo hoy" />}
              {!s.active && (
                <span className="text-[8px] px-1.5 py-0.5 rounded-full bg-[#f87171]/20 text-[#f87171] font-ui">
                  inactivo
                </span>
              )}
            </div>
            <p className="text-[9px] text-[#64748b] font-body truncate">
              {s.email} · C.I. {s.cedula}
            </p>
          </div>
        </div>

        <div className="w-24 shrink-0">
          <div className="flex justify-between text-[9px] mb-0.5">
            <span className="text-[#64748b] font-body">Avance</span>
            <span className="text-[#7c3aed] font-terminal font-bold">{progress}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#1f2430] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-[#7c3aed] to-[#6366f1]"
              style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="flex gap-1.5 shrink-0">
          <button onClick={() => setReassign(s)} title="Reasignar docente"
            className="px-2 py-1 rounded-lg text-[9px] font-ui bg-[#13161f] border border-[#1f2430] text-[#94a3b8] hover:text-white hover:border-[#6366f1]/40 smooth-transition">
            🔀
          </button>
          <button onClick={() => handleImpersonate(s)} title="Ver como este estudiante"
            className="px-2 py-1 rounded-lg text-[9px] font-ui bg-[#13161f] border border-[#1f2430] text-[#94a3b8] hover:text-white hover:border-[#f97316]/40 smooth-transition">
            👁️
          </button>
          <button onClick={() => handleToggle(s.email)}
            title={s.active ? 'Desactivar cuenta' : 'Activar cuenta'}
            className={`px-2 py-1 rounded-lg text-[9px] font-ui border smooth-transition ${
              s.active
                ? 'bg-[#13161f] border-[#1f2430] text-[#94a3b8] hover:text-[#fbbf24] hover:border-[#fbbf24]/40'
                : 'bg-[#22c55e]/15 border-[#22c55e]/40 text-[#22c55e]'
            }`}>
            {s.active ? '🚫' : '✅'}
          </button>
          {confirmDel === s.email ? (
            <>
              <button onClick={() => handleDelete(s.email)}
                className="px-2 py-1 rounded-lg text-[9px] font-ui bg-[#f87171]/20 border border-[#f87171]/40 text-[#f87171]">
                Sí
              </button>
              <button onClick={() => setConfirmDel(null)}
                className="px-2 py-1 rounded-lg text-[9px] font-ui bg-[#13161f] border border-[#1f2430] text-[#64748b]">
                ✕
              </button>
            </>
          ) : (
            <button onClick={() => askDelete(s)} title="Eliminar estudiante"
              className="px-2 py-1 rounded-lg text-[9px] font-ui bg-[#13161f] border border-[#1f2430] text-[#94a3b8] hover:text-[#f87171] hover:border-[#f87171]/40 smooth-transition">
              🗑️
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto halo-both">
      <div className="max-w-7xl mx-auto p-6 space-y-5">

        <div className="bg-[#13161f] rounded-3xl border border-[#1f2430] p-6 fade-up">
          <div className="flex flex-col md:flex-row md:items-center gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-1.5 flex-wrap">
                <span className="text-2xl">🛡️</span>
                <h2 className="text-xl font-extrabold text-white font-editorial">
                  Panel del SuperAdministrador
                </h2>
                <span className="text-[9px] px-2 py-0.5 rounded-full bg-[#f97316]/15 text-[#f97316] font-ui border border-[#f97316]/30">
                  Admin Global Único
                </span>
              </div>
              <p className="text-sm text-[#94a3b8] font-body">
                Métricas en tiempo real, matriz de relaciones Docente–Estudiante y control total.
              </p>
            </div>
            <button
              onClick={() => { playSound('click'); onToggleGodMode(); }}
              className={`px-5 py-3 rounded-2xl text-sm font-bold font-ui smooth-transition border-2 ${
                godMode
                  ? 'bg-[#f97316]/20 border-[#f97316] text-[#f97316] glow-violet'
                  : 'bg-[#0e111a] border-[#1f2430] text-[#94a3b8] hover:border-[#f97316]/50'
              }`}
            >
              {godMode ? '⚡ Modo Dios Total ACTIVO' : '🔓 Activar Modo Dios Total'}
            </button>
          </div>
        </div>

        {pending.length > 0 && (
          <div className="bg-[#13161f] rounded-2xl border-2 border-[#fbbf24]/40 overflow-hidden fade-up">
            <div className="px-5 py-3 border-b border-[#1f2430] flex items-center gap-2"
              style={{ background: 'rgba(251,191,36,.08)' }}>
              <span className="text-base animate-pulse">🔔</span>
              <h3 className="text-sm font-bold text-[#fbbf24] font-ui">
                Solicitudes de Cuenta Docente
              </h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#fbbf24] text-[#0d0f14] font-bold font-ui">
                {pending.length} pendiente{pending.length === 1 ? '' : 's'}
              </span>
              <span className="ml-auto text-[10px] text-[#64748b] font-body hidden sm:block">
                Requieren tu autorización para acceder
              </span>
            </div>

            <div className="divide-y divide-[#1f2430]">
              {pending.map((t) => (
                <div key={t.email} className="px-5 py-4">
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#fbbf24]/15 flex items-center justify-center text-base shrink-0">
                      {MASCOT_EMOJI[t.mascotSpecies] ?? '👨‍🏫'}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-white font-ui">
                          {t.nombre} {t.apellido}
                        </p>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-[#7c3aed]/20 text-[#a78bfa] font-ui">
                          {t.trayecto || 'Sin Trayecto'} · {getSectionLabel(t.sectionId)}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#64748b] font-body">
                        {t.email} · C.I. {t.cedula} · 📞 {t.telefono}
                      </p>
                      <p className="text-[9px] text-[#475569] font-terminal mt-0.5">
                        Solicitado el {new Date(t.registeredAt).toLocaleString('es-VE', {
                          day: '2-digit', month: 'short', year: 'numeric',
                          hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>

                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => {
                          setApproveTarget(t);
                          playSound('click');
                        }}
                        className="px-4 py-2 rounded-xl text-[11px] font-bold font-ui bg-[#22c55e]/20 border border-[#22c55e]/45 text-[#22c55e] hover:bg-[#22c55e]/30 smooth-transition"
                      >
                        ✅ Autorizar
                      </button>
                      <button
                        onClick={() => { setRejectTarget(t); setRejectReason(''); playSound('click'); }}
                        className="px-4 py-2 rounded-xl text-[11px] font-bold font-ui bg-[#f87171]/15 border border-[#f87171]/40 text-[#f87171] hover:bg-[#f87171]/25 smooth-transition"
                      >
                        ❌ Rechazar
                      </button>
                      <button
                        onClick={() => askDelete(t)}
                        title="Eliminar la solicitud y la cuenta por completo"
                        className="px-3 py-2 rounded-xl text-[11px] font-ui bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-[#f87171] hover:border-[#f87171]/40 smooth-transition"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {notifications.length > 0 && (
          <details className="bg-[#13161f] rounded-2xl border border-[#1f2430] overflow-hidden">
            <summary className="px-5 py-3 cursor-pointer flex items-center gap-2 hover:bg-[#171a23] smooth-transition">
              <span className="text-base">📨</span>
              <h3 className="text-sm font-bold text-white font-ui">Historial de Notificaciones</h3>
              <span className="ml-auto text-[10px] font-terminal text-[#64748b]">
                {notifications.length} evento(s)
              </span>
            </summary>
            <div className="divide-y divide-[#1f2430] max-h-64 overflow-y-auto">
              {notifications.map((n) => (
                <div key={n.id} className="px-5 py-2.5 flex items-start gap-3">
                  <span className="text-xs shrink-0 mt-0.5">
                    {n.type === 'teacher_request' ? '🔔'
                      : n.type === 'teacher_approved' ? '✅'
                      : n.type === 'teacher_rejected' ? '❌' : 'ℹ️'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-white font-ui">{n.title}</p>
                    <p className="text-[10px] text-[#94a3b8] font-body">{n.body}</p>
                    <p className="text-[9px] text-[#475569] font-terminal mt-0.5">
                      {new Date(n.createdAt).toLocaleString('es-VE', {
                        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                  <button
                    onClick={() => { dismissNotification(n.id); refresh(); }}
                    className="text-[10px] text-[#475569] hover:text-[#f87171] smooth-transition shrink-0"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {[
            { l: 'Total Docentes',    v: metrics.totalTeachers,      c: '#22c55e', i: '👨‍🏫' },
            { l: 'Total Estudiantes', v: metrics.totalStudents,      c: '#6366f1', i: '🎓' },
            { l: 'Activos Hoy',       v: metrics.activeToday,        c: '#7c3aed', i: '📈' },
            { l: 'En Línea Ahora',    v: metrics.onlineNow,          c: '#4ade80', i: '🟢' },
            { l: 'Sin Docente',       v: metrics.unassignedStudents, c: '#fbbf24', i: '⚠️' },
            { l: 'Desactivados',      v: metrics.inactiveAccounts,   c: '#f87171', i: '🚫' },
          ].map((k) => (
            <div key={k.l} className="bg-[#13161f] rounded-2xl border border-[#1f2430] p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-base">{k.i}</span>
                {k.l === 'En Línea Ahora' && metrics.onlineNow > 0 && (
                  <span className="w-2 h-2 rounded-full bg-[#22c55e] animate-pulse" />
                )}
              </div>
              <p className="text-2xl font-extrabold font-terminal" style={{ color: k.c }}>{k.v}</p>
              <p className="text-[9px] text-[#64748b] uppercase tracking-wider font-body mt-0.5">{k.l}</p>
            </div>
          ))}
        </div>

        <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] p-5">
          <h3 className="text-sm font-bold text-white font-ui mb-3">📊 Distribución por Trayecto</h3>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {metrics.byTrayecto.map((t) => {
              const meta = getTrayectoMeta(t.trayecto);
              return (
                <div key={t.trayecto} className="bg-[#0e111a] rounded-xl p-4 border border-[#1f2430]">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm">{meta.icon}</span>
                    <h4 className="text-xs font-bold font-ui" style={{ color: meta.color }}>
                      {t.trayecto}
                    </h4>
                  </div>
                  <div className="flex gap-4">
                    <div>
                      <p className="text-lg font-extrabold font-terminal text-[#22c55e]">{t.teachers}</p>
                      <p className="text-[8px] text-[#64748b] uppercase font-body">Docentes</p>
                    </div>
                    <div>
                      <p className="text-lg font-extrabold font-terminal text-[#818cf8]">{t.students}</p>
                      <p className="text-[8px] text-[#64748b] uppercase font-body">Estudiantes</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 flex items-center gap-2 bg-[#13161f] border border-[#1f2430] rounded-2xl px-4 py-2.5">
            <span className="text-sm">🔍</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar docente o estudiante…"
              className="flex-1 bg-transparent text-white text-sm font-body outline-none placeholder:text-[#475569]"
            />
          </div>
          <div className="flex gap-1 bg-[#13161f] border border-[#1f2430] rounded-2xl p-1 overflow-x-auto">
            <button onClick={() => setTrayectoFilter('todos')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold font-ui smooth-transition whitespace-nowrap ${
                trayectoFilter === 'todos' ? 'bg-[#7c3aed] text-white' : 'text-[#94a3b8] hover:text-white'
              }`}>
              Todos
            </button>
            {TRAYECTOS.map((t) => (
              <button key={t} onClick={() => setTrayectoFilter(t)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold font-ui smooth-transition whitespace-nowrap ${
                  trayectoFilter === t ? 'bg-[#7c3aed] text-white' : 'text-[#94a3b8] hover:text-white'
                }`}>
                {TRAYECTO_META[t].icon} {TRAYECTO_META[t].short}
              </button>
            ))}
          </div>
        </div>

        {toast && (
          <div className={`rounded-xl px-4 py-2.5 border fade-up ${
            toast.type === 'ok'
              ? 'bg-[#22c55e]/10 border-[#22c55e]/30 text-[#22c55e]'
              : 'bg-[#f87171]/10 border-[#f87171]/30 text-[#f87171]'
          }`}>
            <p className="text-xs font-body font-medium">{toast.msg}</p>
          </div>
        )}

        <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#1f2430] flex items-center gap-2">
            <span className="text-base">🗂️</span>
            <h3 className="text-sm font-bold text-white font-ui">
              Matriz de Asignaciones Docente → Estudiantes
            </h3>
            <span className="ml-auto text-[10px] font-terminal text-[#64748b]">
              {filteredMatrix.length} docente(s)
            </span>
          </div>

          {filteredMatrix.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#64748b] font-body">
              No hay docentes que coincidan con el filtro.
            </p>
          ) : (
            <div className="divide-y divide-[#1f2430]">
              {filteredMatrix.map(({ teacher, students, activeStudents }) => {
                const meta = getTrayectoMeta(teacher.trayecto);
                const isOpen = expanded === teacher.email;
                return (
                  <div key={teacher.email} className={teacher.active ? '' : 'bg-[#f87171]/5'}>
                    <div
                      onClick={() => { setExpanded(isOpen ? null : teacher.email); playSound('click'); }}
                      className="w-full text-left px-5 py-4 hover:bg-[#171a23] smooth-transition cursor-pointer"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl flex items-center justify-center text-base shrink-0"
                          style={{ background: `${meta.color}20` }}>
                          {MASCOT_EMOJI[teacher.mascotSpecies] ?? '👨‍🏫'}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-white font-ui">
                              Prof. {teacher.nombre} {teacher.apellido}
                            </p>
                            <span className="text-[9px] px-2 py-0.5 rounded-full font-ui"
                              style={{ background: `${meta.color}20`, color: meta.color }}>
                              {meta.icon} {teacher.trayecto}
                            </span>
                            {!teacher.active && (
                              <span className="text-[8px] px-1.5 py-0.5 rounded-full bg-[#f87171]/20 text-[#f87171] font-ui">
                                inactivo
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-[#64748b] font-body truncate">
                            {teacher.email} · C.I. {teacher.cedula}
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="text-xl font-extrabold font-terminal" style={{ color: meta.color }}>
                            {students.length}
                          </p>
                          <p className="text-[8px] text-[#64748b] uppercase font-body">
                            Estudiante{students.length === 1 ? '' : 's'}
                          </p>
                          {activeStudents !== students.length && (
                            <p className="text-[8px] text-[#22c55e] font-terminal">
                              {activeStudents} activos
                            </p>
                          )}
                        </div>

                        <div className="flex gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => handleImpersonate(teacher)}
                            title="Ver la plataforma como este docente"
                            className="px-2 py-1.5 rounded-lg text-[10px] font-ui bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white hover:border-[#f97316]/40 smooth-transition"
                          >
                            👁️
                          </button>
                          <button
                            onClick={() => handleTeacherCascade(teacher.email, !teacher.active)}
                            title={teacher.active
                              ? 'Desactivar docente y sus estudiantes'
                              : 'Activar docente y sus estudiantes'}
                            className={`px-2 py-1.5 rounded-lg text-[10px] font-ui border smooth-transition ${
                              teacher.active
                                ? 'bg-[#0e111a] border-[#1f2430] text-[#94a3b8] hover:text-[#fbbf24] hover:border-[#fbbf24]/40'
                                : 'bg-[#22c55e]/15 border-[#22c55e]/40 text-[#22c55e]'
                            }`}
                          >
                            {teacher.active ? '🚫' : '✅'}
                          </button>
                          <button
                            onClick={() => askDelete(teacher)}
                            title="Eliminar docente"
                            className="px-2 py-1.5 rounded-lg text-[10px] font-ui bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-[#f87171] hover:border-[#f87171]/40 smooth-transition"
                          >
                            🗑️
                          </button>
                        </div>

                        <span className={`text-[10px] text-[#7c3aed] smooth-transition shrink-0 ${isOpen ? 'rotate-90' : ''}`}>
                          ▶
                        </span>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="px-5 pb-4 space-y-2 fade-up bg-[#0b0d14]">
                        <div className="flex items-center gap-2 pt-1 pb-1">
                          <p className="text-[10px] text-[#64748b] uppercase tracking-wider font-body">
                            Estudiantes a cargo
                          </p>
                          <div className="flex gap-1.5 ml-auto">
                            <button
                              onClick={() => handleRole(teacher.email, 'estudiante')}
                              title="Convertir este docente en estudiante"
                              className="px-2.5 py-1 rounded-lg text-[9px] font-ui bg-[#13161f] border border-[#1f2430] text-[#94a3b8] hover:text-white hover:border-[#6366f1]/40 smooth-transition"
                            >
                              🎓 Pasar a Estudiante
                            </button>
                            <button
                              onClick={() => handleToggle(teacher.email)}
                              title="Cambiar solo el estado del docente, sin tocar a sus estudiantes"
                              className="px-2.5 py-1 rounded-lg text-[9px] font-ui bg-[#13161f] border border-[#1f2430] text-[#94a3b8] hover:text-[#fbbf24] hover:border-[#fbbf24]/40 smooth-transition"
                            >
                              {teacher.active ? '🚫 Solo el docente' : '✅ Solo el docente'}
                            </button>
                          </div>
                        </div>

                        {students.length === 0 ? (
                          <p className="text-[11px] text-[#64748b] font-body py-3 text-center bg-[#0e111a] rounded-xl border border-[#1f2430]">
                            Este docente aún no tiene estudiantes asignados.
                          </p>
                        ) : (
                          students.filter(matchSearch).map((s) => <StudentRow key={s.email} s={s} />)
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {orphans.length > 0 && (
          <div className="bg-[#13161f] rounded-2xl border border-[#fbbf24]/30 overflow-hidden">
            <div className="px-5 py-3 border-b border-[#1f2430] flex items-center gap-2"
              style={{ background: 'rgba(251,191,36,.06)' }}>
              <span className="text-base">⚠️</span>
              <h3 className="text-sm font-bold text-[#fbbf24] font-ui">
                Estudiantes sin Docente Asignado
              </h3>
              <span className="ml-auto text-[10px] font-terminal text-[#64748b]">
                {orphans.length} pendiente(s)
              </span>
            </div>
            <div className="p-4 space-y-2">
              {orphans.map((s) => <StudentRow key={s.email} s={s} />)}
            </div>
          </div>
        )}

        <div className="bg-[#13161f] rounded-2xl border border-[#1f2430] p-5">
          <h3 className="text-sm font-bold text-white font-ui mb-3">🔐 Jerarquía de Roles (RBAC)</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['estudiante', 'profesor', 'administrador'] as UserRole[]).map((r) => {
              const m = ROLE_META[r];
              return (
                <div key={r} className="bg-[#0e111a] rounded-xl p-4 border border-[#1f2430]">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-base">{m.icon}</span>
                    <h4 className="text-xs font-bold font-ui" style={{ color: m.color }}>{m.label}</h4>
                    {r === 'administrador' && (
                      <span className="text-[8px] px-1.5 py-0.5 rounded-full bg-[#f97316]/15 text-[#f97316] font-ui">
                        único
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#64748b] font-body mb-3 leading-snug">{m.description}</p>
                  <div className="flex flex-wrap gap-1">
                    {m.permissions.map((p) => (
                      <code key={p} className="text-[8px] px-1.5 py-0.5 rounded bg-[#13161f] border border-[#1f2430] text-[#818cf8] font-terminal">
                        {p}
                      </code>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[10px] text-[#64748b] font-body mt-3">
            🔒 El rol de SuperAdmin está reservado a{' '}
            <code className="text-[#f97316] font-terminal">{currentEmail}</code>
            {isRootAdmin(currentEmail) ? ' (cuenta raíz)' : ''} y no puede asignarse a otras cuentas.
          </p>
        </div>
      </div>

      {/* ═══ MODAL: Eliminar cuenta (con impacto) ═══ */}
      {delTarget && delImpact && (
        <div className="fixed inset-0 z-[96] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => { setDelTarget(null); setDelImpact(null); }}>
          <div className="w-full max-w-md bg-[#13161f] border-2 border-[#f87171]/50 rounded-2xl shadow-2xl overflow-hidden fade-up"
            onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-[#1f2430] flex items-center gap-3"
              style={{ background: 'rgba(248,113,113,.1)' }}>
              <span className="text-lg">🗑️</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white font-ui truncate">
                  Eliminar a {delTarget.nombre} {delTarget.apellido}
                </p>
                <p className="text-[10px] text-[#64748b] font-body truncate">
                  {ROLE_META[delTarget.role].icon} {ROLE_META[delTarget.role].label} · {delTarget.email}
                </p>
              </div>
              <button onClick={() => { setDelTarget(null); setDelImpact(null); }}
                className="w-7 h-7 rounded-lg bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white text-xs">
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3">
              <p className="text-sm text-[#94a3b8] font-body leading-relaxed">
                Esta acción es <strong className="text-[#f87171]">permanente</strong> y no
                se puede deshacer.
              </p>

              <div className="bg-[#0e111a] rounded-xl p-3 border border-[#1f2430] space-y-1.5">
                <p className="text-[10px] text-[#64748b] uppercase tracking-wider font-body mb-1">
                  Se eliminarán también
                </p>
                {[
                  { icon: '📊', label: 'Progreso y niveles completados', n: '—' },
                  { icon: '⌨️', label: 'Comandos registrados', n: String(delImpact.commandLogs) },
                  { icon: '✉️', label: 'Mensajes enviados y recibidos', n: String(delImpact.messages) },
                  { icon: '🕒', label: 'Historial de sesiones', n: '—' },
                ].map((r) => (
                  <div key={r.label} className="flex items-center gap-2">
                    <span className="text-xs">{r.icon}</span>
                    <span className="text-[11px] text-[#94a3b8] font-body flex-1">{r.label}</span>
                    <span className="text-[11px] font-terminal text-[#f87171]">{r.n}</span>
                  </div>
                ))}
              </div>

              {delImpact.isTeacher && delImpact.orphanedStudents > 0 && (
                <div className="bg-[#fbbf24]/10 border border-[#fbbf24]/35 rounded-xl px-3 py-2.5">
                  <p className="text-[11px] text-[#fbbf24] font-body leading-snug">
                    ⚠️ <strong>{delImpact.orphanedStudents} estudiante
                    {delImpact.orphanedStudents === 1 ? '' : 's'}</strong> quedará
                    {delImpact.orphanedStudents === 1 ? '' : 'n'} sin docente titular.
                    No se eliminan: podrás reasignarlos desde la sección
                    «Estudiantes sin Docente Asignado».
                  </p>
                </div>
              )}

              {delTarget.active && (
                <div className="bg-[#6366f1]/10 border border-[#6366f1]/30 rounded-xl px-3 py-2.5">
                  <p className="text-[11px] text-[#818cf8] font-body leading-snug">
                    💡 ¿Solo quieres bloquear el acceso? Usa <strong>🚫 Desactivar</strong>:
                    conserva los datos y es reversible.
                  </p>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  onClick={() => { setDelTarget(null); setDelImpact(null); }}
                  className="flex-1 py-2.5 rounded-xl bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white text-sm font-semibold font-ui smooth-transition"
                >
                  Cancelar
                </button>
                <button
                  onClick={confirmDelete}
                  className="flex-[2] py-2.5 rounded-xl bg-[#f87171] text-white text-sm font-bold font-ui hover:bg-[#ef4444] smooth-transition"
                >
                  🗑️ Eliminar definitivamente
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL: Autorizar docente ═══ */}
      {approveTarget && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => !approving && setApproveTarget(null)}>
          <div className="w-full max-w-md bg-[#13161f] border-2 border-[#22c55e]/40 rounded-2xl shadow-2xl overflow-hidden fade-up"
            onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-[#1f2430] flex items-center gap-3"
              style={{ background: 'rgba(34,197,94,.08)' }}>
              <span className="text-lg">✅</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white font-ui truncate">
                  Autorizar a {approveTarget.nombre} {approveTarget.apellido}
                </p>
                <p className="text-[10px] text-[#64748b] font-body truncate">
                  {approveTarget.email}
                </p>
              </div>
              <button onClick={() => !approving && setApproveTarget(null)}
                className="w-7 h-7 rounded-lg bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white text-xs">
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-[#0e111a] rounded-xl p-3 border border-[#1f2430] space-y-1">
                <p className="text-[10px] text-[#64748b] font-body">
                  <strong className="text-[#94a3b8]">Cédula:</strong> {approveTarget.cedula}
                </p>
                <p className="text-[10px] text-[#64748b] font-body">
                  <strong className="text-[#94a3b8]">Teléfono:</strong> {approveTarget.telefono}
                </p>
                <p className="text-[10px] text-[#64748b] font-body">
                  <strong className="text-[#94a3b8]">Trayecto seleccionado:</strong> {approveTarget.trayecto || 'No especificado'}
                </p>
                <p className="text-[10px] text-[#64748b] font-body">
                  <strong className="text-[#94a3b8]">Sección seleccionada:</strong> {getSectionLabel(approveTarget.sectionId)}
                </p>
              </div>

              <div className="bg-[#22c55e]/10 border border-[#22c55e]/30 rounded-xl px-3 py-2.5">
                <p className="text-[10px] text-[#22c55e] font-body leading-snug">
                  Al autorizar, se guardará de inmediato en la base de datos y el docente podrá entrar al instante.
                </p>
              </div>

              <div className="flex gap-2">
                <button onClick={() => !approving && setApproveTarget(null)}
                  disabled={approving}
                  className="flex-1 py-2.5 rounded-xl bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white text-sm font-semibold font-ui smooth-transition disabled:opacity-50">
                  Cancelar
                </button>
                <button onClick={handleApprove}
                  disabled={approving}
                  className="flex-[2] py-2.5 rounded-xl bg-[#22c55e] text-white text-sm font-bold font-ui hover:bg-[#16a34a] smooth-transition disabled:opacity-60">
                  {approving ? 'Autorizando...' : '✅ Autorizar cuenta'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL: Rechazar solicitud ═══ */}
      {rejectTarget && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => !rejecting && setRejectTarget(null)}>
          <div className="w-full max-w-md bg-[#13161f] border-2 border-[#f87171]/40 rounded-2xl shadow-2xl overflow-hidden fade-up"
            onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-[#1f2430] flex items-center gap-3"
              style={{ background: 'rgba(248,113,113,.08)' }}>
              <span className="text-lg">❌</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white font-ui truncate">
                  Rechazar a {rejectTarget.nombre} {rejectTarget.apellido}
                </p>
                <p className="text-[10px] text-[#64748b] font-body truncate">{rejectTarget.email}</p>
              </div>
              <button onClick={() => !rejecting && setRejectTarget(null)}
                className="w-7 h-7 rounded-lg bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white text-xs">
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div>
                <label className="block text-[11px] text-[#94a3b8] mb-1.5 font-body">
                  Motivo del rechazo <span className="text-[#475569]">(se enviará al solicitante)</span>
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value.slice(0, 200))}
                  rows={3}
                  placeholder="Ej: Los datos de cédula no corresponden al registro institucional."
                  className="w-full bg-[#0e111a] border border-[#1f2430] rounded-xl px-4 py-2.5 text-white text-sm font-body outline-none focus:border-[#f87171]/50 smooth-transition resize-none placeholder:text-[#475569]"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={() => !rejecting && setRejectTarget(null)}
                  disabled={rejecting}
                  className="flex-1 py-2.5 rounded-xl bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white text-sm font-semibold font-ui smooth-transition disabled:opacity-50">
                  Cancelar
                </button>
                <button onClick={handleReject}
                  disabled={rejecting}
                  className="flex-[2] py-2.5 rounded-xl bg-[#f87171] text-white text-sm font-bold font-ui hover:bg-[#ef4444] smooth-transition disabled:opacity-60">
                  {rejecting ? 'Rechazando...' : '❌ Rechazar solicitud'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL: Reasignar docente ═══ */}
      {reassign && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => setReassign(null)}>
          <div className="w-full max-w-md bg-[#13161f] border border-[#1f2430] rounded-2xl shadow-2xl overflow-hidden fade-up"
            onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-[#1f2430] flex items-center gap-3">
              <span className="text-lg">🔀</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white font-ui truncate">
                  Reasignar a {reassign.nombre} {reassign.apellido}
                </p>
                <p className="text-[10px] text-[#64748b] font-body">
                  Actualmente en {reassign.trayecto || 'sin Trayecto'}
                </p>
              </div>
              <button onClick={() => setReassign(null)}
                className="w-7 h-7 rounded-lg bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-white text-xs">
                ✕
              </button>
            </div>
            <div className="p-5 space-y-2 max-h-80 overflow-y-auto">
              <div className="bg-[#0e111a] rounded-xl p-3 border border-[#1f2430] mb-3">
                <p className="text-[10px] text-[#64748b] uppercase tracking-wider font-body mb-2">
                  🎓 Mover de Trayecto
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {TRAYECTOS.map((t) => {
                    const m = TRAYECTO_META[t];
                    const cur = reassign.trayecto === t;
                    return (
                      <button
                        key={t}
                        onClick={() => !cur && handleTrayecto(reassign.email, t)}
                        disabled={cur}
                        className={`py-2 rounded-lg text-[10px] font-semibold font-ui smooth-transition border ${
                          cur ? 'text-white cursor-default'
                              : 'bg-[#13161f] border-[#1f2430] text-[#94a3b8] hover:border-[#7c3aed]/40'
                        }`}
                        style={cur ? { background: `${m.color}25`, borderColor: `${m.color}70` } : {}}
                      >
                        {m.icon} {m.short} {cur && '✓'}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[9px] text-[#475569] font-body mt-2">
                  Al cambiar de Trayecto se asigna automáticamente un docente de esa sección.
                </p>
              </div>

              <p className="text-[10px] text-[#64748b] uppercase tracking-wider font-body">
                👨‍🏫 Docente titular
              </p>
              <button
                onClick={() => handleAssign(reassign.email, null)}
                className="w-full text-left px-4 py-2.5 rounded-xl bg-[#0e111a] border border-[#1f2430] text-[#94a3b8] hover:text-[#fbbf24] hover:border-[#fbbf24]/40 smooth-transition text-xs font-ui"
              >
                ⚠️ Sin docente asignado
              </button>
              {allTeachers.filter((t) => t.approvalStatus === 'approved').map((t) => {
                const meta = getTrayectoMeta(t.trayecto);
                const isCurrent = reassign.teacherEmail === t.email;
                return (
                  <button
                    key={t.email}
                    onClick={() => handleAssign(reassign.email, t.email)}
                    disabled={isCurrent}
                    className={`w-full text-left px-4 py-2.5 rounded-xl border smooth-transition ${
                      isCurrent
                        ? 'bg-[#7c3aed]/15 border-[#7c3aed]/40 cursor-default'
                        : 'bg-[#0e111a] border-[#1f2430] hover:border-[#22c55e]/40'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm">{MASCOT_EMOJI[t.mascotSpecies] ?? '👨‍🏫'}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white font-ui truncate">
                          Prof. {t.nombre} {t.apellido}
                        </p>
                        <p className="text-[9px] font-body" style={{ color: meta.color }}>
                          {meta.icon} {t.trayecto}
                        </p>
                      </div>
                      {isCurrent && (
                        <span className="text-[9px] text-[#a78bfa] font-ui shrink-0">actual</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
