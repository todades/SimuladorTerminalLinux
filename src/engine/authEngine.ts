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
  return envUrl.replace(/\/+$/, '').replace(/\/api$/i, '');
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
  const encodedEmail = encodeURIComponent(payload.email.trim().toLowerCase());
  const candidates = [
    `${baseUrl}/api/users/${encodedEmail}/approval`,
    `${baseUrl}/api/teachers/${encodedEmail}/approval`,
    `${baseUrl}/api/admin/users/${encodedEmail}/approval`,
  ];

  let lastError = 'No se pudo sincronizar aprobación con la base de datos.';

  for (const url of candidates) {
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

    if (resp.status === 404) {
      lastError = `Error 404 al sincronizar aprobación con la base de datos (${url}).`;
      continue;
    }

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

  throw new Error(lastError);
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
  const db = getUsersDb();
  const key = teacherEmail.trim().toLowerCase();
  const teacher = db[key];

  return Object.values(db)
    .filter((u) => {
      if (u.role !== 'estudiante') return false;
      const byEmail = (u.teacherEmail || '').trim().toLowerCase() === key;
      const bySection =
        teacher?.sectionId != null &&
        u.sectionId != null &&
        Number(u.sectionId) === Number(teacher.sectionId) &&
        (!u.teacherEmail || u.teacherEmail.trim().toLowerCase() === key);
      return byEmail || bySection;
    })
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

export async function syncStudentsFromApi(): Promise<RegisteredUser[]> {
  const baseUrl = getApiBaseUrl();
  const resp = await fetch(`${baseUrl}/api/students`, {
    credentials: 'include',
  });
  if (!resp.ok) return [];
  const data = await resp.json();
  const rows: Array<{
    id?: number;
    full_name?: string;
    email?: string;
    cedula?: string;
    trayecto?: string;
    section_id?: number | null;
    teacher_email?: string | null;
    mascot_name?: string;
    mascot_gender?: string;
  }> = Array.isArray(data?.students) ? data.students : [];

  const db = getUsersDb();
  const mapped: RegisteredUser[] = [];

  for (const row of rows) {
    const emailLower = (row.email || '').trim().toLowerCase();
    if (!emailLower) continue;

    const parts = (row.full_name || 'Estudiante').trim().split(/\s+/);
    const nombre = parts[0] || 'Estudiante';
    const apellido = parts.slice(1).join(' ');

    const existing = db[emailLower];
    const userObj: RegisteredUser = {
      id: row.id ?? existing?.id,
      nombre,
      apellido,
      email: emailLower,
      cedula: (row.cedula || existing?.cedula || '').trim(),
      trayecto: row.trayecto || existing?.trayecto || 'Trayecto I',
      sectionId: row.section_id ?? existing?.sectionId ?? null,
      genero: existing?.genero || 'masculino',
      telefono: existing?.telefono || '',
      passwordHash: existing?.passwordHash || '',
      mascotSpecies: (row.mascot_name as MascotSpecies) || existing?.mascotSpecies || 'pinguino',
      mascotGender: (row.mascot_gender as MascotGender) || existing?.mascotGender || 'masculino',
      registeredAt: existing?.registeredAt || new Date().toISOString(),
      role: 'estudiante',
      active: existing?.active ?? true,
      approvalStatus: 'approved',
      teacherEmail: row.teacher_email?.trim().toLowerCase() || existing?.teacherEmail || null,
    };

    db[emailLower] = userObj;
    mapped.push(userObj);
  }

  saveUsersDb(db);
  return mapped;
}
