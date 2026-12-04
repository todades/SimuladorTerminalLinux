// ============================================================
// 🐾 MASCOT ENGINE — Expresiones HUD, poses y reactividad
// Mapea eventos de la terminal/módulos a estados visuales
// ============================================================

import { MascotSpecies } from '../components/Mascot';

// ─── Expresiones del visor HUD ────────────────────────
export type HudExpression =
  | 'scan'      // línea de escaneo (reposo)
  | 'warning'   // [!] error de sintaxis
  | 'success'   // [✓] chispas / corazones
  | 'loading'   // barra de carga en bucle
  | 'alert'     // destello rojo — comando destructivo
  | 'proud'     // credencial de usuario (whoami)
  | 'analyze'   // modo analítico total (Modo Dios)
  | 'data';     // transferencia de datos (pipes/redirección)

// ─── Poses corporales ─────────────────────────────────
export type MascotPose =
  | 'idle'        // respiración + parpadeo
  | 'explaining'  // brazo/ala señalando
  | 'celebrate'   // salto de logro
  | 'panic'       // manos en la cabeza
  | 'analyze'     // pose de análisis pensativo
  | 'throw'       // gesto de lanzamiento al VFS
  | 'rewind'      // rebobinado de historial
  | 'point-key'   // apunta al teclado (TAB)
  | 'ready'       // preparación para el trabajo (hover CTA)
  | 'superpower'; // aura de Modo Dios

/** Hacia dónde apunta la mascota cuando explica */
export type PointTarget = 'terminal' | 'vfs' | 'missions' | 'keyboard' | null;

export interface MascotState {
  pose: MascotPose;
  hud: HudExpression;
  message: string;
  pointAt: PointTarget;
  /** Partículas decorativas: confeti, chispas, llamaradas */
  fx: 'none' | 'confetti' | 'sparks' | 'flame' | 'pipe' | 'aura';
  /** Duración en ms antes de volver a reposo; 0 = permanente */
  ttl: number;
}

export const IDLE_STATE: MascotState = {
  pose: 'idle', hud: 'scan', message: '', pointAt: null, fx: 'none', ttl: 0,
};

// ─── Arquetipos: identidad de cada personaje ──────────

export interface MascotArchetype {
  name: string;
  role: string;
  tagline: string;
  /** Prop que sostiene el personaje */
  prop: 'tablet' | 'tail' | 'book' | 'wings';
  accentColor: string;
  /** Cómo redacta cada tipo de mensaje */
  voice: {
    greet: string[];
    success: string[];
    error: string[];
    hint: string[];
    danger: string[];
    pipe: string[];
    tab: string[];
    history: string[];
    vfs: string[];
    proud: string[];
  };
}

export const ARCHETYPES: Record<MascotSpecies, MascotArchetype> = {
  // ── Tux: El Técnico / Analítico ──
  pinguino: {
    name: 'Tux', role: 'El Técnico', tagline: 'Riguroso en sintaxis POSIX',
    prop: 'tablet', accentColor: '#38bdf8',
    voice: {
      greet: [
        'Diagnóstico iniciado. Revisemos la jerarquía del sistema paso a paso.',
        'Sistema estable. Recuerda: cada flag altera el comportamiento del comando.',
      ],
      success: [
        'Sintaxis correcta. El comando se ejecutó conforme al estándar POSIX.',
        'Validado. Los parámetros fueron interpretados sin ambigüedad.',
      ],
      error: [
        'Error de sintaxis detectado. Verifica el orden de los argumentos.',
        'El parser rechazó la entrada. Revisa las rutas y los flags.',
      ],
      hint: [
        'Analiza la estructura: comando → flags → ruta.',
        'Consulta la jerarquía FHS antes de navegar a ciegas.',
      ],
      danger: [
        '⚠️ Operación destructiva interceptada. Entorno protegido activo.',
        '⚠️ Ese comando borraría el sistema. Aquí es seguro, pero en producción NO.',
      ],
      pipe: [
        'Flujo redirigido. La salida estándar ahora alimenta al siguiente proceso.',
        'Tubería establecida: stdout → stdin. Encadenamiento correcto.',
      ],
      tab: ['Usa TAB para autocompletar. Reduce errores de tipeo en un 90%.'],
      history: ['Historial recuperado. Reutilizar comandos es buena práctica.'],
      vfs: ['Sistema de archivos modificado. Verifica el árbol a la derecha.'],
      proud: ['Identidad confirmada. Credencial validada en el sistema.'],
    },
  },

  // ── Vulpix: El Entusiasta / Motivador ──
  zorro: {
    name: 'Vulpix', role: 'El Entusiasta', tagline: 'Celebra cada logro contigo',
    prop: 'tail', accentColor: '#fb923c',
    voice: {
      greet: [
        '¡Vamos con todo! Cada comando que escribes te hace más fuerte. 🔥',
        '¡Hoy dominamos la terminal! ¿Listo para la siguiente misión?',
      ],
      success: [
        '¡ESO ES! 🎉 ¡Lo clavaste a la primera!',
        '¡Increíble! Vas volando por estos niveles. ⚡',
        '¡BOOM! Otro objetivo conquistado. ¡Sigue así!',
      ],
      error: [
        '¡Tranqui! Todos fallamos al principio. Vuelve a intentarlo. 💪',
        'Casi casi… un pequeño ajuste y lo logras. ¡No te rindas!',
      ],
      hint: [
        '¡Tú puedes! Mira la pista y dale otra vez.',
        'Pssst… te doy una ayudita para que sigas avanzando.',
      ],
      danger: [
        '¡WOOOA! 😱 ¡Casi borras todo! Menos mal que estamos en el laboratorio.',
        '¡Frena! Ese comando es peligrosísimo fuera de aquí.',
      ],
      pipe: [
        '¡Mira esa tubería! Conectaste comandos como un pro. 🚀',
        '¡Combo de comandos! Eso sí es nivel avanzado.',
      ],
      tab: ['¡Dale al TAB! Te ahorra un montón de tecleo. ⌨️'],
      history: ['¡Rebobinando! Las flechas ↑↓ son tus mejores amigas.'],
      vfs: ['¡Mira el panel! Tu archivo ya apareció allá. ✨'],
      proud: ['¡Ese eres TÚ! Orgulloso de tenerte en el equipo. 🏅'],
    },
  },

  // ── Athena: La Sabia / Historiadora ──
  buho: {
    name: 'Athena', role: 'La Sabia', tagline: 'Teoría de sistemas y trivia GNU',
    prop: 'book', accentColor: '#fbbf24',
    voice: {
      greet: [
        'Bienvenido. ¿Sabías que Unix nació en 1969 en los Laboratorios Bell?',
        'La terminal es el interfaz más antiguo y potente. Estudiémosla con calma.',
      ],
      success: [
        'Excelente ejecución. Ese comando existe prácticamente sin cambios desde 1971.',
        'Correcto. Has aplicado un principio fundamental de la filosofía Unix.',
      ],
      error: [
        'El intérprete no reconoció la instrucción. Consultemos el manual.',
        'Sintaxis inválida. Recuerda: Linux distingue mayúsculas de minúsculas.',
      ],
      hint: [
        'Si estuvieras en una terminal real, "man comando" te daría la respuesta.',
        'Un consejo académico: comprende el porqué antes del cómo.',
      ],
      danger: [
        '⚠️ "rm -rf /" es el comando más temido de la historia de Unix. Jamás lo ejecutes en producción.',
        '⚠️ Has invocado una operación irreversible. Afortunadamente, estamos en un entorno aislado.',
      ],
      pipe: [
        'La tubería "|" fue inventada por Douglas McIlroy en 1973. Acabas de usar historia viva.',
        'Redirección aplicada. "Haz una cosa y hazla bien" — filosofía Unix.',
      ],
      tab: ['El autocompletado con TAB llegó con bash en 1989. Úsalo sabiamente.'],
      history: ['El historial de comandos se almacena en ~/.bash_history. Fascinante, ¿no?'],
      vfs: ['El árbol de directorios sigue el estándar FHS. Observa su estructura.'],
      proud: ['"whoami" responde consultando /etc/passwd. Tu identidad está registrada.'],
    },
  },

  // ── Ignis: El Detective / Explorador ──
  dragon: {
    name: 'Ignis', role: 'El Detective', tagline: 'Resuelve acertijos de depuración',
    prop: 'wings', accentColor: '#34d399',
    voice: {
      greet: [
        'Caso abierto. Investiguemos este sistema pista por pista. 🔍',
        'Todo sistema esconde secretos. Vamos a descubrirlos juntos.',
      ],
      success: [
        'Pista resuelta. El caso avanza en la dirección correcta. 🧩',
        'Deducción acertada. Un misterio menos en el expediente.',
      ],
      error: [
        'Callejón sin salida. Revisemos las evidencias de nuevo.',
        'La pista no encajó. Un buen detective reconsidera su hipótesis.',
      ],
      hint: [
        'Observa con atención: la respuesta está en los detalles del comando.',
        'Sigue el rastro. ¿Qué ruta estás usando realmente?',
      ],
      danger: [
        '🔥 ¡Alerta roja! Intentaste destruir la escena del crimen completa.',
        '🔥 Operación letal interceptada. El entorno blindado te salvó.',
      ],
      pipe: [
        'Conectaste las evidencias en cadena. Deducción encadenada perfecta.',
        'El flujo de datos revela el patrón. Buen trabajo investigativo.',
      ],
      tab: ['Pista: la tecla TAB revela nombres ocultos sin adivinar.'],
      history: ['Revisando el expediente de comandos anteriores…'],
      vfs: ['Nueva evidencia registrada en el árbol de archivos.'],
      proud: ['Identidad verificada. Credencial de investigador confirmada.'],
    },
  },
};

/** Acceso seguro: si la especie es inválida devuelve Tux */
export function getArchetype(species?: string | null): MascotArchetype {
  return ARCHETYPES[species as MascotSpecies] ?? ARCHETYPES.pinguino;
}

export function safeSpecies(species?: string | null): MascotSpecies {
  return (species && species in ARCHETYPES)
    ? species as MascotSpecies
    : 'pinguino';
}

// ─── Niveles de progresión (vestimenta evolutiva) ─────
export type RankTier = 'novato' | 'operador' | 'sysadmin';

export interface Rank {
  tier: RankTier;
  label: string;
  icon: string;
  color: string;
  minProgress: number;
}

export const RANKS: Rank[] = [
  { tier: 'novato',   label: 'Novato',   icon: '🌱', color: '#64748b', minProgress: 0 },
  { tier: 'operador', label: 'Operador', icon: '⚙️', color: '#6366f1', minProgress: 34 },
  { tier: 'sysadmin', label: 'SysAdmin', icon: '👑', color: '#f97316', minProgress: 70 },
];

export function getRank(progress: number): Rank {
  return [...RANKS].reverse().find((r) => progress >= r.minProgress) ?? RANKS[0];
}

// ─── Detección de comandos de riesgo ──────────────────

const DANGEROUS_PATTERNS = [
  /^\s*rm\s+(-[rfRF]+\s+)*\/\s*$/,          // rm -rf /
  /^\s*rm\s+-[rfRF]+\s+\/\*/,               // rm -rf /*
  /^\s*sudo\b/,                              // sudo
  /^\s*su\s+root/,                           // su root
  /^\s*mkfs/,                                // formatear
  /^\s*dd\s+.*of=\/dev\/[sh]d/,              // sobrescribir disco
  /:\(\)\{.*\|.*&.*\};:/,                    // fork bomb
  /^\s*chmod\s+-R\s+777\s+\/\s*$/,           // permisos totales en raíz
  /^\s*>\s*\/dev\/[sh]da/,                   // escribir en disco
];

export function isDangerousCommand(cmd: string): boolean {
  return DANGEROUS_PATTERNS.some((re) => re.test(cmd));
}

// ─── Clasificación de comandos ────────────────────────

export function usesPipeOrRedirect(cmd: string): boolean {
  return /[|>]/.test(cmd);
}

export function isVfsMutation(cmd: string): boolean {
  return /^\s*(touch|mkdir|cp|mv|rm|tar)\b/.test(cmd);
}

export function isWhoami(cmd: string): boolean {
  return /^\s*whoami\s*$/.test(cmd);
}

// ─── Fábrica de estados contextuales ──────────────────

function pick(arr: string[]): string {
  return arr[Math.floor(Math.random() * arr.length)];
}

export interface ReactionContext {
  species: MascotSpecies;
  command: string;
  failed: boolean;
  stepCompleted: boolean;
  successMessage?: string;
  hintMessage?: string;
}

/** Traduce el resultado de un comando al estado visual de la mascota */
export function reactToCommand(ctx: ReactionContext): MascotState {
  const v = ARCHETYPES[ctx.species].voice;

  // 1. Comando destructivo → pánico (máxima prioridad)
  if (isDangerousCommand(ctx.command)) {
    return {
      pose: 'panic', hud: 'alert', message: pick(v.danger),
      pointAt: 'terminal', fx: 'flame', ttl: 7000,
    };
  }

  // 2. Objetivo completado → celebración
  if (ctx.stepCompleted) {
    return {
      pose: 'celebrate', hud: 'success',
      message: ctx.successMessage ?? pick(v.success),
      pointAt: 'missions',
      fx: ctx.species === 'zorro' ? 'confetti' : 'sparks',
      ttl: 5500,
    };
  }

  // 3. Error de sintaxis → análisis
  if (ctx.failed) {
    return {
      pose: 'analyze', hud: 'warning',
      message: ctx.hintMessage ?? pick(v.error),
      pointAt: 'terminal', fx: 'none', ttl: 6000,
    };
  }

  // 4. whoami → orgullo
  if (isWhoami(ctx.command)) {
    return {
      pose: 'explaining', hud: 'proud', message: pick(v.proud),
      pointAt: 'terminal', fx: 'sparks', ttl: 4500,
    };
  }

  // 5. Pipes / redirección → transferencia de datos
  if (usesPipeOrRedirect(ctx.command)) {
    return {
      pose: 'explaining', hud: 'data', message: pick(v.pipe),
      pointAt: 'terminal', fx: 'pipe', ttl: 5000,
    };
  }

  // 6. Mutación del VFS → gesto de lanzamiento
  if (isVfsMutation(ctx.command)) {
    return {
      pose: 'throw', hud: 'data', message: pick(v.vfs),
      pointAt: 'vfs', fx: 'pipe', ttl: 4500,
    };
  }

  return IDLE_STATE;
}

/** Estado de reposo con el concepto del paso activo */
export function restState(species: MascotSpecies, conceptMsg?: string): MascotState {
  return {
    pose: 'idle', hud: 'scan',
    message: conceptMsg ?? pick(ARCHETYPES[species].voice.greet),
    pointAt: null, fx: 'none', ttl: 0,
  };
}

/** Pista por inactividad */
export function idleHintState(species: MascotSpecies, hint?: string): MascotState {
  return {
    pose: 'analyze', hud: 'loading',
    message: hint ?? pick(ARCHETYPES[species].voice.hint),
    pointAt: 'terminal', fx: 'none', ttl: 8000,
  };
}

/** Recordatorio de TAB */
export function tabHintState(species: MascotSpecies): MascotState {
  return {
    pose: 'point-key', hud: 'loading',
    message: pick(ARCHETYPES[species].voice.tab),
    pointAt: 'keyboard', fx: 'none', ttl: 4000,
  };
}

/** Navegación de historial */
export function historyState(species: MascotSpecies): MascotState {
  return {
    pose: 'rewind', hud: 'data',
    message: pick(ARCHETYPES[species].voice.history),
    pointAt: 'terminal', fx: 'none', ttl: 3000,
  };
}

/** Modo Dios activado */
export function godModeState(species: MascotSpecies): MascotState {
  return {
    pose: 'superpower', hud: 'analyze',
    message: `⚡ Modo superusuario activo. ${ARCHETYPES[species].name} opera sin restricciones.`,
    pointAt: null, fx: 'aura', ttl: 0,
  };
}

// ─── Consejos temáticos por módulo ────────────────────

export function lessonHoverFx(cmd: string): {
  fx: string; icon: string; label: string;
} | null {
  const map: Record<string, { fx: string; icon: string; label: string }> = {
    clear: { fx: 'wipe',    icon: '🧽', label: 'Limpiando la pantalla…' },
    pwd:   { fx: 'map',     icon: '🗺️', label: 'Desplegando mapa holográfico' },
    ls:    { fx: 'binocs',  icon: '🔭', label: 'Inspeccionando con binoculares' },
    cat:   { fx: 'magnify', icon: '🔍', label: 'Examinando con lupa digital' },
    grep:  { fx: 'magnify', icon: '🔎', label: 'Filtrando coincidencias' },
    find:  { fx: 'binocs',  icon: '🧭', label: 'Rastreando el sistema' },
  };
  const key = cmd.split(/\s+/)[0];
  return map[key] ?? null;
}

// ═══════════════════════════════════════════════════════════
// 📚 CENSO PRÁCTICO DE COMANDOS POR DIFICULTAD
// Catálogo interactivo (Compendio GNU/Linux + Módulo Avanzado)
// Cada ficha: nombre, dificultad, categoría, ejemplo real,
// explicación técnica, pista de la mascota y contrato asociado.
// ═══════════════════════════════════════════════════════════

export type CensusDifficulty = 'Básico' | 'Intermedio' | 'Avanzado';

export interface CensusEntry {
  id: string;
  command: string;
  difficulty: CensusDifficulty;
  category: string;
  example: string;
  explanation: string;
  mascotTip: string;
  contract?: string;
}

export const CENSUS_DIFFICULTIES: ('Todos' | CensusDifficulty)[] = ['Todos', 'Básico', 'Intermedio', 'Avanzado'];

export const CENSUS_CATEGORIES: string[] = [
  'Todas',
  'Navegación',
  'Archivos y directorios',
  'Visualización y texto',
  'Permisos y usuarios',
  'Procesos y servicios',
  'Almacenamiento y VFS',
  'Redes y conectividad',
  'Paquetes',
  'Compresión y criptografía',
  'Shell e utilidades',
  'Sistema y hardware',
  'Seguridad y auditoría',
];

export const CENSO_PRACTICO: CensusEntry[] = [
  // ══════════ NIVEL 1 · BÁSICO ══════════
  { id: 'b-pwd', command: 'pwd', difficulty: 'Básico', category: 'Navegación',
    example: 'pwd',
    explanation: 'Muestra la ruta absoluta del directorio actual. Con -P resuelve enlaces simbólicos.',
    mascotTip: '¿Perdido en el árbol? pwd es tu brújula: siempre te dice dónde estás parado.' },
  { id: 'b-ls', command: 'ls', difficulty: 'Básico', category: 'Navegación',
    example: 'ls -lah /var/log',
    explanation: 'Lista contenidos de directorio: -l detallado, -a ocultos, -h tamaños legibles, -t por fecha.',
    mascotTip: 'ls -la revela los archivos ocultos (.secreto_db) que empiezan por punto.',
    contract: 'Contratos 1 y 2' },
  { id: 'b-cd', command: 'cd', difficulty: 'Básico', category: 'Navegación',
    example: 'cd /var/www/app',
    explanation: 'Cambiar el directorio activo (~ inicio, .. padre, - anterior).',
    mascotTip: 'cd sin argumentos te devuelve a tu carpeta personal, pase lo que pase.',
    contract: 'Contrato 3' },
  { id: 'b-tree', command: 'tree', difficulty: 'Básico', category: 'Navegación',
    example: 'tree -L 2 /home/estudiante',
    explanation: 'Visualiza la jerarquía de carpetas como árbol (-L profundidad máxima).',
    mascotTip: 'tree es el mapa visual del VFS: ideal antes de mover archivos importantes.' },
  { id: 'b-find', command: 'find', difficulty: 'Básico', category: 'Navegación',
    example: 'find /home -name "presupuesto.txt"',
    explanation: 'Busca archivos en tiempo real por nombre (-name), tipo (-type f/d), tamaño (-size) o fecha (-mtime).',
    mascotTip: 'find busca de verdad en el disco; locate usa una base indexada (más rápida, menos exacta).' },
  { id: 'b-locate', command: 'locate', difficulty: 'Básico', category: 'Navegación',
    example: 'locate mail.log',
    explanation: 'Busca rutas en la base de datos indexada (se actualiza con updatedb).',
    mascotTip: 'Si locate no encuentra nada, tu índice está viejo: actualiza con updatedb.' },
  { id: 'b-mkdir', command: 'mkdir', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'mkdir -p proyectos/modulo1',
    explanation: 'Crea directorios nuevos. -p crea los padres necesarios y -m asigna permisos.',
    mascotTip: 'mkdir -p crea toda la cadena de carpetas de un puñetazo, aunque no existan.',
    contract: 'Contrato 1' },
  { id: 'b-rmdir', command: 'rmdir', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'rmdir clientes_2026',
    explanation: 'Elimina directorios que estén completamente vacíos.',
    mascotTip: 'Si el directorio no está vacío, rmdir se niega. Usa rm -r solo si sabes lo que haces.' },
  { id: 'b-touch', command: 'touch', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'touch reporte.txt',
    explanation: 'Crea archivos vacíos o actualiza las marcas de tiempo de acceso y modificación.',
    mascotTip: 'touch no solo crea: también "rejuvenece" la fecha de un archivo existente.' },
  { id: 'b-cp', command: 'cp', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'cp -p presupuesto.txt clientes_2026/presupuesto_respaldo.txt',
    explanation: 'Copia archivos y carpetas: -r recursivo, -p preserva permisos/fechas, -u solo más nuevos.',
    mascotTip: 'cp no toca el original. Es tu botón de pánico antes de editar cualquier cosa.',
    contract: 'Contrato 1' },
  { id: 'b-mv', command: 'mv', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'mv presupuesto.txt clientes_2026/',
    explanation: 'Mueve o renombra archivos y directorios (-i pide confirmación antes de sobrescribir).',
    mascotTip: 'mv es destructivo sobre el destino: ten uidado con sobrescribir archivos buenos.',
    contract: 'Contrato 1' },
  { id: 'b-rm', command: 'rm', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'rm -rf malware_temp/',
    explanation: 'Borra archivos de forma permanente: -r recursivo para directorios, -f sin confirmar.',
    mascotTip: '⚠️ rm no va a la papelera. Aquí estás en el laboratorio; en producción respira antes de teclear.' },
  { id: 'b-ln', command: 'ln', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'ln -s /var/log/mail.log ~/buzon.txt',
    explanation: 'Crea enlaces duros o simbólicos (-s enlace blando / acceso directo al original).',
    mascotTip: 'Un symlink es un acceso directo: borrarlo no borra el original.' },
  { id: 'b-readlink', command: 'readlink', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'readlink -f /bin/sh',
    explanation: 'Muestra el destino real de un enlace simbólico (-f ruta canónica completa).',
    mascotTip: 'readlink -f desenmascara la ruta verdadera detrás de cualquier enlace.' },
  { id: 'b-basename', command: 'basename', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'basename /var/log/mail.log',
    explanation: 'Extrae el nombre del archivo eliminando la ruta (y opcionalmente el sufijo).',
    mascotTip: 'Útil en scripts para quedarte solo con el nombre del archivo.' },
  { id: 'b-dirname', command: 'dirname', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'dirname /var/log/mail.log',
    explanation: 'Extrae únicamente la ruta del directorio contenedor.',
    mascotTip: 'dirname y basename son pareja: uno quita la ruta, el otro quita el nombre.' },
  { id: 'b-stat', command: 'stat', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'stat /etc/passwd',
    explanation: 'Metadatos del inodo: tamaño, bloques, permisos octales, UID/GID y marcas de tiempo.',
    mascotTip: 'stat te canta los permisos reales sin jugar a las adivinanzas con ls -l.' },
  { id: 'b-file', command: 'file', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'file deploy.sh',
    explanation: 'Determina el tipo real de un archivo inspeccionando sus bytes mágicos.',
    mascotTip: 'La extensión no miente… pero file tampoco: detecta lo que el archivo ES en verdad.' },
  { id: 'b-which', command: 'which', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'which bash',
    explanation: 'Muestra la ruta completa del ejecutable que se lanzará según el PATH.',
    mascotTip: 'Si un comando "no hace nada", mira which: quizás PATH apunta a otro binario.' },
  { id: 'b-whereis', command: 'whereis', difficulty: 'Básico', category: 'Archivos y directorios',
    example: 'whereis grep',
    explanation: 'Localiza binario, código fuente y páginas del manual de un comando.',
    mascotTip: 'whereis = which + man localizados de una vez.' },
  { id: 'b-cat', command: 'cat', difficulty: 'Básico', category: 'Visualización y texto',
    example: 'cat -n documentos/diario.txt',
    explanation: 'Concatena y muestra archivos (-n numera todas las líneas).',
    mascotTip: 'cat -n numera las líneas: perfecto para citar fragmentos de un log.',
    contract: 'Contratos 2 y 4' },
  { id: 'b-tac', command: 'tac', difficulty: 'Básico', category: 'Visualización y texto',
    example: 'tac documentos/diario.txt',
    explanation: 'Muestra el contenido de un archivo en orden inverso (última línea primero).',
    mascotTip: '¿El error está al final del log? tac te lo pone arriba del todo.' },
  { id: 'b-head', command: 'head', difficulty: 'Básico', category: 'Visualización y texto',
    example: 'head -n 5 documentos/diario.txt',
    explanation: 'Muestra las primeras N líneas (o bytes con -c).',
    mascotTip: 'head es ruedo rápido: revisa el inicio de un archivo gigante sin abrirlo entero.' },
  { id: 'b-tail', command: 'tail', difficulty: 'Básico', category: 'Visualización y texto',
    example: 'tail -n 10 /var/log/mysql/error.log',
    explanation: 'Muestra las últimas N líneas; -f sigue el crecimiento del archivo en tiempo real.',
    mascotTip: 'tail -f es el vigía en vivo del servidor: mira el log crecer mientras pasa el incidente.',
    contract: 'Contrato 6' },
  { id: 'b-less', command: 'less', difficulty: 'Básico', category: 'Visualización y texto',
    example: 'less documentos/diario.txt',
    explanation: 'Paginador interactivo para archivos extensos (/texto busca, q sale).',
    mascotTip: 'less "es más": puedes avanzar y retroceder; más no te deja retroceder.' },
  { id: 'b-more', command: 'more', difficulty: 'Básico', category: 'Visualización y texto',
    example: 'more documentos/notas_upta.txt',
    explanation: 'Paginador clásico: muestra el archivo pantalla a pantalla.',
    mascotTip: 'more avanza; no retrocede. Para exploración seria usa less.' },
  { id: 'b-echo', command: 'echo', difficulty: 'Básico', category: 'Visualización y texto',
    example: 'echo "¡Hola UPTA!"',
    explanation: 'Imprime en pantalla el texto recibido como argumento.',
    mascotTip: 'echo + redirección > es la forma más rápida de escribir un archivo desde la terminal.' },
  { id: 'b-clear', command: 'clear', difficulty: 'Básico', category: 'Shell e utilidades',
    example: 'clear',
    explanation: 'Limpia todo el contenido visible de la terminal sin tocar el historial.',
    mascotTip: 'Ctrl+L hace lo mismo sin soltar el teclado. Truco de veteranos.' },
  { id: 'b-history', command: 'history', difficulty: 'Básico', category: 'Shell e utilidades',
    example: 'history',
    explanation: 'Historial de comandos ejecutados (!120 repite el comando 120; !! el último).',
    mascotTip: 'history | grep ssh recicla comandos viejos sin reescribirlos.' },
  { id: 'b-which2', command: 'man', difficulty: 'Básico', category: 'Shell e utilidades',
    example: 'man chmod',
    explanation: 'Documentación oficial integrada, dividida por secciones numéricas.',
    mascotTip: 'man <comando> es tu manual de cabecera. En el laboratorio devuelve páginas comprimidas.' },
  { id: 'b-whoami', command: 'whoami', difficulty: 'Básico', category: 'Permisos y usuarios',
    example: 'whoami',
    explanation: 'Muestra el nombre del usuario con el que estás autenticado.',
    mascotTip: 'whoami responde consultando /etc/passwd. ¿Quién eres tú para Linux?' },
  { id: 'b-date', command: 'date', difficulty: 'Básico', category: 'Sistema y hardware',
    example: 'date',
    explanation: 'Muestra la fecha y hora actuales del sistema.',
    mascotTip: 'Los logs viven del reloj del servidor: domina date y sabrás qué pasó y cuándo.' },
  { id: 'b-uname', command: 'uname', difficulty: 'Básico', category: 'Sistema y hardware',
    example: 'uname -a',
    explanation: 'Imprime información del kernel, host, arquitectura y sistema operativo.',
    mascotTip: 'uname -a es la huella dactilar técnica de la máquina.' },
  { id: 'b-hostname', command: 'hostname', difficulty: 'Básico', category: 'Sistema y hardware',
    example: 'hostname',
    explanation: 'Muestra el nombre de host del equipo (como upta-terminal-lab).',
    mascotTip: 'hostname te dice a qué servidor le estás hablando realmente.' },
  { id: 'b-exit', command: 'exit', difficulty: 'Básico', category: 'Shell e utilidades',
    example: 'exit',
    explanation: 'Cierra la sesión de shell actual.',
    mascotTip: 'exit es el ritual de saludo: entras con ssh, sales con exit.' },

  // ══════════ NIVEL 2 · INTERMEDIO ══════════
  { id: 'i-grep', command: 'grep', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'grep -rin "CRITICAL" /var/log/mail.log',
    explanation: 'Filtra líneas que coinciden con un patrón (-E extendida, -v invierte, -c cuenta, -i ignora mayúsculas, -n numera, -r recursivo).',
    mascotTip: 'grep es el sabueso del sistema: ladra exactamente la línea que buscas.',
    contract: 'Contrato 4' },
  { id: 'i-sed', command: 'sed', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: "sed -i 's/DEBUG=true/DEBUG=false/' configuracion/app.conf",
    explanation: 'Editor de flujo: sustituciones y transformaciones con expresiones regulares (-i in-place, -n + /patrón/p para filtrar).',
    mascotTip: 'sed hace en una línea lo que con un editor cuesta mil clics.' },
  { id: 'i-awk', command: 'awk', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: "awk -F',' '{print $1, $6}' /srv/compartido/nomina_2026.csv",
    explanation: 'Lenguaje de columnas: -F delimitador, $1 $2 $NF campos, soporta aritmética (sum += $N) y bloques END{}.',
    mascotTip: 'awk ve cualquier CSV como una hoja de cálculo invisible.',
    contract: 'Contrato 5' },
  { id: 'i-cut', command: 'cut', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'cut -d"," -f1,3 /srv/compartido/nomina_2026.csv',
    explanation: 'Extrae secciones por delimitador (-d) y campos (-f) o caracteres (-c).',
    mascotTip: 'cut es bisturí puro: corta exactamente las columnas que necesitas.' },
  { id: 'i-sort', command: 'sort', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'cut -d"," -f2 /home/estudiante/usuarios.txt | sort | uniq -c',
    explanation: 'Ordena líneas: -n numérico, -r inverso, -k columna, -u único, -t delimitador.',
    mascotTip: 'sort desordena el caos solo si PROMETES usarlo con uniq después…' },
  { id: 'i-uniq', command: 'uniq', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'sort /home/estudiante/usuarios.txt | uniq -c',
    explanation: 'Omite o reporta líneas repetidas adyacentes (-c cuenta, -d solo duplicados, -u solo únicas).',
    mascotTip: 'uniq solo detecta vecinos: ordena primero o te perderá duplicados.' },
  { id: 'i-wc', command: 'wc', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'wc -l /var/log/mail.log',
    explanation: 'Cuenta líneas (-l), palabras (-w), caracteres (-m) y bytes (-c).',
    mascotTip: 'wc -l es el cuentagotas de la terminal: cuántas líneas tiene el monstruo.',
    contract: 'Contrato 4' },
  { id: 'i-tee', command: 'tee', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'ps aux | tee /home/estudiante/procesos.txt',
    explanation: 'Divide el flujo: pantalla Y archivo a la vez (-a añade en vez de sobrescribir).',
    mascotTip: 'tee es una tubería en T: fluye a la pantalla y al archivo simultáneamente.' },
  { id: 'i-xargs', command: 'xargs', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'find /tmp -name "*.log" | xargs grep "CRITICAL"',
    explanation: 'Convierte líneas de entrada en argumentos ejecutables para otro comando.',
    mascotTip: 'xargs es el traductor entre "lista de cosas" y "comando que las consume".' },
  { id: 'i-tr', command: 'tr', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: "tr 'a-z' 'A-Z' < documentos/bienvenido.txt",
    explanation: 'Traduce, comprime (-s) o elimina (-d) caracteres del flujo estándar.',
    mascotTip: 'tr es el traductor instantáneo: mayúsculas a minúsculas al vuelo.' },
  { id: 'i-diff', command: 'diff', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'diff -u documentos/reporte.txt /home/estudiante/config/app.conf',
    explanation: 'Compara dos archivos línea por línea (-u formato unificado, ideal para parches).',
    mascotTip: 'diff te dice exactamente qué cambió entre dos versiones de un archivo.' },
  { id: 'i-comm', command: 'comm', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'comm -12 usuarios_ordenados.txt otros.txt',
    explanation: 'Compara dos archivos previamente ordenados: -1 oculta solo-A, -2 solo-B, -3 oculta comunes.',
    mascotTip: 'comm es perfecto para ver qué usuarios pertenecen a ambos grupos.' },
  { id: 'i-paste', command: 'paste', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: 'paste nombres.txt apellidos.txt',
    explanation: 'Une archivos línea a línea lado a lado, separados por tabulador (-d delimitador).',
    mascotTip: 'paste es "pegar columnas": dos listas se convierten en una tabla.' },
  { id: 'i-jq', command: 'jq', difficulty: 'Intermedio', category: 'Visualización y texto',
    example: "echo '{\"usuario\":\"estudiante\",\"rol\":\"admin\"}' | jq .usuario",
    explanation: 'Procesador de JSON: extrae, formatea y filtra estructuras de datos en la línea de comandos.',
    mascotTip: 'jq es la linterna de los JSON: ilumina exactamente el campo que buscas.' },
  { id: 'i-tar', command: 'tar', difficulty: 'Intermedio', category: 'Compresión y criptografía',
    example: 'tar -czvf nomina_segura.tar.gz nomina_2026.csv',
    explanation: 'Empaqueta y comprime: -c crear, -z gzip, -v verbose, -f archivo, -x extraer, -t listar.',
    mascotTip: 'tar -czvf es el "empaqueta, comprime y dime lo que haces" estándar del mundo Unix.',
    contract: 'Contratos 5 y Misión Integradora' },
  { id: 'i-gzip', command: 'gzip', difficulty: 'Intermedio', category: 'Compresión y criptografía',
    example: 'gzip -k documentos/diario.txt',
    explanation: 'Comprime archivos individuales en formato .gz (-9 máxima compresión, -k conserva el original).',
    mascotTip: 'gzip exprime un solo archivo; tar exprime contenedores completos.' },
  { id: 'i-zip', command: 'zip', difficulty: 'Intermedio', category: 'Compresión y criptografía',
    example: 'zip -r paquete.zip documentos/',
    explanation: 'Crea archivos .zip estándar (multiplataforma): -r recursivo, unzip -l para listar.',
    mascotTip: 'zip viaja bien entre Linux, Windows y macOS. Elige zip cuando compartas.' },
  { id: 'i-sha256sum', command: 'sha256sum', difficulty: 'Intermedio', category: 'Compresión y criptografía',
    example: 'sha256sum /var/www/app/deploy.sh',
    explanation: 'Calcula sumas de verificación criptográficas (-c verifica contra un manifiesto).',
    mascotTip: 'Si el hash cambia, el archivo cambió. Punto. Así se detecta manipulación.' },
  { id: 'i-gpg', command: 'gpg', difficulty: 'Intermedio', category: 'Compresión y criptografía',
    example: 'gpg -c documentos/notas_upta.txt',
    explanation: 'Cifra, descifra y firma archivos con criptografía simétrica o de clave pública.',
    mascotTip: 'gpg es la caja fuerte del software libre: protege hasta tus notas más tontas.' },
  { id: 'i-openssl', command: 'openssl', difficulty: 'Intermedio', category: 'Compresión y criptografía',
    example: 'openssl rand -base64 32',
    explanation: 'Suite criptográfica: certificados, claves, hashes y contraseñas aleatorias.',
    mascotTip: 'openssl rand es el generador oficial de contraseñas rotundas.' },
  { id: 'i-systemctl', command: 'systemctl', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'systemctl status nginx',
    explanation: 'Controla systemd: start, stop, restart, reload, enable, disable, is-active, list-units.',
    mascotTip: 'systemctl status es la resonancia magnética del servicio: te dice si vive o está en coma.',
    contract: 'Contrato 6' },
  { id: 'i-service', command: 'service', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'service ssh status',
    explanation: 'Interfaz clásica compatible con SysVinit para administrar demonios.',
    mascotTip: 'service es el abuelo de systemctl: si uno no responde, prueba con el otro.' },
  { id: 'i-ss', command: 'ss', difficulty: 'Intermedio', category: 'Redes y conectividad',
    example: 'ss -tuln',
    explanation: 'Muestra sockets activos: -t TCP, -u UDP, -l en escucha, -n numérico, -p proceso.',
    mascotTip: 'ss -tuln es la lista de puertas abiertas del servidor. 3072 usuarios te lo agradecerán.',
    contract: 'Contrato 6' },
  { id: 'i-ping', command: 'ping', difficulty: 'Intermedio', category: 'Redes y conectividad',
    example: 'ping -c 4 192.168.1.1',
    explanation: 'Comprueba conectividad y latencia (RTT) con paquetes ICMP Echo Request.',
    mascotTip: 'ping es "¿estás ahí?". Si responde, la red existe. Si no, empieza a sospechar.' },
  { id: 'i-netstat', command: 'netstat', difficulty: 'Intermedio', category: 'Redes y conectividad',
    example: 'netstat -tulpn',
    explanation: 'Muestra sockets activos y PID asociados (sucesor: ss).',
    mascotTip: 'netstat vs ss: ss es la versión moderna y veloz; ambos cumplen.' },
  { id: 'i-ps', command: 'ps', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'ps aux',
    explanation: 'Instantánea de procesos: PID, PPID, usuario, estado, %CPU, %MEM y comando.',
    mascotTip: 'ps aux congela la película del sistema en un fotograma exacto.' },
  { id: 'i-kill', command: 'kill', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'kill -9 4092',
    explanation: 'Envía señales a un PID: 15 SIGTERM cierre ordenado, 9 SIGKILL inmediato, 1 SIGHUP recarga.',
    mascotTip: 'Pide por favor con kill -15 antes de gritar con kill -9.' },
  { id: 'i-pkill', command: 'pkill', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'pkill -f python',
    explanation: 'Busca o mata procesos filtrando por nombre o línea de comandos completa (-f).',
    mascotTip: 'pkill -f "script.py" elimina con lupa, no con escopeta.' },
  { id: 'i-pgrep', command: 'pgrep', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'pgrep -a mysql',
    explanation: 'Busca el PID de procesos por nombre (-a muestra la línea de comandos).',
    mascotTip: 'pgrep -a es el detector de sospechosos: nombre y PID en una línea.' },
  { id: 'i-jobs', command: 'jobs', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'jobs',
    explanation: 'Controla tareas suspendidas (Ctrl+Z) o en segundo plano (&). fg %1 trae, bg %1 envía.',
    mascotTip: 'Ctrl+Z congela, bg resucita en segundo plano, fg te devuelve a primer plano.' },
  { id: 'i-nohup', command: 'nohup', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'nohup ./auditoria.sh &',
    explanation: 'Ejecuta un comando inmune a SIGHUP; su salida va a nohup.out.',
    mascotTip: 'nohup es el "déjalo corriendo aunque cierres la laptop" de los administradores.' },
  { id: 'i-crontab', command: 'crontab', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: 'crontab -l',
    explanation: 'Programa tareas recurrentes: -l lista, -e edita, -r elimina. Formatos minuto/hora/día/mes/semana.',
    mascotTip: 'crontab es el reloj despertador del servidor: programa, olvida… y funciona.' },
  { id: 'i-watch', command: 'watch', difficulty: 'Intermedio', category: 'Procesos y servicios',
    example: "watch -n 2 'free -h'",
    explanation: 'Ejecuta un comando cada N segundos mostrando la salida actualizada.',
    mascotTip: 'watch -n 1 es el monitor de guardia infinita: mira el sistema respirar.' },
  { id: 'i-apt', command: 'apt', difficulty: 'Intermedio', category: 'Paquetes',
    example: 'apt update && apt install nmap -y',
    explanation: 'Gestor de Debian/Ubuntu: update, upgrade, install, remove, search, show, list.',
    mascotTip: 'apt update primero, apt install después. Saltarse el update es el error clásico.' },
  { id: 'i-dpkg', command: 'dpkg', difficulty: 'Intermedio', category: 'Paquetes',
    example: 'dpkg -l',
    explanation: 'Gestor de bajo nivel: -l lista instalados, -s estado de un paquete, -L archivos que instaló.',
    mascotTip: 'dpkg es el sótano de apt: inspección directa, sin resolutor de dependencias.' },
  { id: 'i-dnf', command: 'dnf', difficulty: 'Intermedio', category: 'Paquetes',
    example: 'dnf install htop',
    explanation: 'Gestor de Red Hat, Fedora, Rocky y AlmaLinux (sucesor de yum).',
    mascotTip: '¿Fedora en tu vida? dnf irá contigo; en Debian, apt. El ecosistema te elige.' },
  { id: 'i-pacman', command: 'pacman', difficulty: 'Intermedio', category: 'Paquetes',
    example: 'pacman -Syu',
    explanation: 'Gestor de Arch Linux: -S sincroniza, -y refresca, -u actualiza todo el sistema.',
    mascotTip: 'pacman -Syu es el "todo o nada" de Arch: actualiza el universo entero.' },
  { id: 'i-free', command: 'free', difficulty: 'Intermedio', category: 'Sistema y hardware',
    example: 'free -h',
    explanation: 'Muestra RAM física y swap total, usado, libre y en caché (-h formato legible).',
    mascotTip: 'free -h responde a la pregunta "¿por qué va tan lento?" número uno.' },
  { id: 'i-df', command: 'df', difficulty: 'Intermedio', category: 'Almacenamiento y VFS',
    example: 'df -hT',
    explanation: 'Espacio total/usado/disponible de cada partición montada (-h legible, -T muestra tipo).',
    mascotTip: 'Cuando el disco está al 100%, todo falla. df es tu alarma temprana.' },
  { id: 'i-du', command: 'du', difficulty: 'Intermedio', category: 'Almacenamiento y VFS',
    example: 'du -sh /var/*',
    explanation: 'Tamaño acumulado en disco (-s resumen, -h legible, --max-depth=N profundidad).',
    mascotTip: 'du -sh * revela qué carpeta se está tragando el disco.' },

  // ══════════ NIVEL 3 · AVANZADO / SYSADMIN ══════════
  { id: 'a-useradd', command: 'useradd', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'useradd -m -s /bin/bash -G sudo ana',
    explanation: 'Crea cuentas: -m directorio personal, -s shell por defecto, -G grupos secundarios, -u UID.',
    mascotTip: 'Sin -m, el usuario se queda sin casa: -m no es opcional en producción.' },
  { id: 'a-usermod', command: 'usermod', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'usermod -aG sudo ana',
    explanation: 'Modifica cuentas: -aG añade grupos sin borrar los actuales, -L bloquea, -U desbloquea, -s cambia shell.',
    mascotTip: '¡Regla de oro! -aG siempre: un -G solitario borra los grupos anteriores del usuario.' },
  { id: 'a-userdel', command: 'userdel', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'userdel -r ana',
    explanation: 'Elimina cuentas del sistema (-r borra también su directorio personal y buzón).',
    mascotTip: 'userdel sin -r deja archivos huérfanos que nadie puede reclamar.' },
  { id: 'a-groupadd', command: 'groupadd', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'groupadd devops',
    explanation: 'Crea grupos de seguridad en /etc/group (groupdel los elimina).',
    mascotTip: 'Los grupos son la base del control de acceso: diseñarlos bien ahorra dolores.' },
  { id: 'a-passwd', command: 'passwd', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'passwd ana',
    explanation: 'Establece o cambia contraseñas (-l bloquea, -u desbloquea).',
    mascotTip: 'passwd ana cambia la SUYAma; la tuya es tuya y de nadie más.' },
  { id: 'a-chage', command: 'chage', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'chage -l ana',
    explanation: 'Administra políticas de expiración: -l lista, -M días máximos entre cambios, -E fecha límite.',
    mascotTip: 'chage -M 90 obliga a renovar contraseñas cada trimestre. Política de oro.' },
  { id: 'a-visudo', command: 'visudo', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'visudo',
    explanation: 'Edita /etc/sudoers validando la sintaxis antes de guardar: imposible dejar el sistema inaccesible.',
    mascotTip: 'NUNCA edites /etc/sudoers con nano a mano: un error y quedas fuera del servidor.' },
  { id: 'a-id', command: 'id', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'id ana',
    explanation: 'Muestra UID, GID y lista de grupos efectivos de un usuario.',
    mascotTip: 'id te responde quién es y a qué clubes pertenece cualquier usuario.' },
  { id: 'a-getent', command: 'getent', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'getent group sudo',
    explanation: 'Consulta bases de datos NSS: passwd, group, hosts — locales o en red (LDAP/NIS).',
    mascotTip: 'getent group sudo es la forma correcta de ver quién manda en el servidor.',
    contract: 'Misión Integradora' },
  { id: 'a-who', command: 'who', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'who -u',
    explanation: 'Lista usuarios conectados actualmente y su tiempo inactivo (-u detalla).',
    mascotTip: 'who -u delata a quien lleva horas conectado sin hacer nada.' },
  { id: 'a-w', command: 'w', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'w',
    explanation: 'Quién está conectado y qué está ejecutando, con promedios de carga.',
    mascotTip: 'w = who + top de una: presencia y actividad en una línea.' },
  { id: 'a-last', command: 'last', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'last -n 10',
    explanation: 'Historial de inicios de sesión y reinicios desde /var/log/wtmp.',
    mascotTip: 'last es el libro de visitas: quién entró, desde qué IP y cuándo salió.' },
  { id: 'a-setfacl', command: 'setfacl', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'setfacl -m u:ana:rx /srv/compartido',
    explanation: 'Fija ACLs POSIX granulares sin cambiar el dueño (-x elimina la entrada).',
    mascotTip: 'Cuando el 7/5/5 no alcanza, setfacl abre la puerta a un usuario concreto.' },
  { id: 'a-getfacl', command: 'getfacl', difficulty: 'Avanzado', category: 'Permisos y usuarios',
    example: 'getfacl /srv/compartido',
    explanation: 'Muestra la lista ACL completa: dueño, grupo, entradas extra y máscara.',
    mascotTip: 'getfacl antes de setfacl: primero diagnostica, luego prescribe.' },
  { id: 'a-ip', command: 'ip', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'ip -br a',
    explanation: 'Suite iproute2: ip -br a muestra interfaces/IPs en formato breve; ip route show la tabla de enrutamiento.',
    mascotTip: 'ip -br a es la radiografía limpia de tus tarjetas de red.',
    contract: 'Misión Integradora' },
  { id: 'a-ss-p', command: 'ss -tulnp', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'ss -tulnp',
    explanation: 'Puertos TCP/UDP en escucha con el proceso propietario (PID). Base del diagnóstico de servicios caídos.',
    mascotTip: 'ss -tulnp responde "¿qué proceso tiene tu puerto 3306?" sin preguntarle a nadie.',
    contract: 'Contrato 6 y Misión Integradora' },
  { id: 'a-dig', command: 'dig', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'dig +short upta.edu.ve A',
    explanation: 'Consultas DNS directas: A, AAAA, MX, NS, TXT, CNAME; @servidor fuerza otro DNS.',
    mascotTip: '¿Web no carga por nombre? dig te dice si el culpable es el DNS o la red.' },
  { id: 'a-mtr', command: 'mtr', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'mtr -r -c 10 8.8.8.8',
    explanation: 'Combina ping + traceroute en tiempo real: pérdida de paquetes y latencia por salto.',
    mascotTip: 'mtr es una radiografía del trayecto: te dice exactamente en qué salto se pierden paquetes.' },
  { id: 'a-curl', command: 'curl', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'curl -I -L -s https://mail.upta.edu.ve',
    explanation: 'Cliente HTTP/HTTPS: -I solo cabeceras, -L sigue redirecciones, -s silencioso, -o guarda a archivo.',
    mascotTip: 'curl -I es el "toca la puerta" de los servidores web: responde 200 OK o te cuenta el drama.',
    contract: 'Contrato 3' },
  { id: 'a-nc', command: 'nc', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'nc -zv 192.168.1.50 22 80 443',
    explanation: 'Navaja suiza TCP/UDP: -z escanea sin enviar datos, -v muestra resultados, útil tras firewalls.',
    mascotTip: 'nc -zv toca la puerta del puerto remoto: te dice si el firewall deja pasar.' },
  { id: 'a-tcpdump', command: 'tcpdump', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'tcpdump -i any port 53 -n',
    explanation: 'Captura paquetes en vivo: -i interfaz, port filtra puerto, -n sin resolución DNS.',
    mascotTip: 'tcpdump es el microscopio de red: ves cada paquete pasar por el cable.' },
  { id: 'a-nmap', command: 'nmap', difficulty: 'Avanzado', category: 'Redes y conectividad',
    example: 'nmap -sV -p 1-1000 192.168.1.50',
    explanation: 'Escáner de red: descubrimiento de hosts, puertos abiertos y versiones de servicios.',
    mascotTip: 'nmap es el explorador táctico: mapa completo de lo que el servidor expone.' },
  { id: 'a-ufw', command: 'ufw', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'ufw status',
    explanation: 'Firewall netfilter amigable: status, allow, deny (ufw allow 443/tcp).',
    mascotTip: 'ufw es el portero del edificio: decide quién pica a qué puerto.' },
  { id: 'a-journalctl', command: 'journalctl', difficulty: 'Avanzado', category: 'Sistema y hardware',
    example: 'journalctl -p err -n 15 --no-pager',
    explanation: 'Consulta el diario de systemd: -p err/crit filtra prioridad, -b arranque actual, -u unidad, -n líneas, -f en vivo.',
    mascotTip: 'journalctl -p err -b te lista solo los errores graves de este arranque.',
    contract: 'Misión Integradora' },
  { id: 'a-lsblk', command: 'lsblk', difficulty: 'Avanzado', category: 'Almacenamiento y VFS',
    example: 'lsblk -f',
    explanation: 'Topología de discos y particiones: -f muestra FSTYPE, UUID y puntos de montaje.',
    mascotTip: 'lsblk -f es el mapa de los discos: tamaño, formato y quién está montado dónde.' },
  { id: 'a-blkid', command: 'blkid', difficulty: 'Avanzado', category: 'Almacenamiento y VFS',
    example: 'blkid',
    explanation: 'Identifica UUID y tipo de formato de dispositivos de bloque (clave para /etc/fstab).',
    mascotTip: 'blkid te da el UUID inmutable del disco: el fstab depende de ello.' },
  { id: 'a-lsof', command: 'lsof', difficulty: 'Avanzado', category: 'Almacenamiento y VFS',
    example: 'lsof -i :3306',
    explanation: 'Lista descriptores abiertos: lsof +D /var/log por directorio, lsof -i :3306 por puerto.',
    mascotTip: 'lsof responde "¿quién tiene abierto este archivo/puerto?" sin rodeos.' },
  { id: 'a-psmem', command: 'ps --sort=-%mem', difficulty: 'Avanzado', category: 'Procesos y servicios',
    example: 'ps aux --sort=-%mem | head -n 6',
    explanation: 'Procesos ordenados de mayor a menor consumo de RAM (-%cpu para CPU).',
    mascotTip: 'Este comando es un salvavidas cuando el servidor va lento: caza al devorador de RAM.',
    contract: 'Misión Integradora' },
  { id: 'a-dmesg', command: 'dmesg', difficulty: 'Avanzado', category: 'Sistema y hardware',
    example: 'dmesg -T -l err,warn',
    explanation: 'Mensajes del búfer del kernel: -T fechas legibles, -l filtra err/warn/crit.',
    mascotTip: 'dmesg -T escucha directo lo que el núcleo dice de tus discos y memoria.' },
  { id: 'a-sysctl', command: 'sysctl', difficulty: 'Avanzado', category: 'Sistema y hardware',
    example: 'sysctl net.ipv4.ip_forward',
    explanation: 'Lee y ajusta parámetros del kernel en caliente (-w escribe, -p carga /etc/sysctl.conf).',
    mascotTip: 'sysctl ajusta los tornillos internos del motor Linux sin recompilar nada.' },
  { id: 'a-dd', command: 'dd', difficulty: 'Avanzado', category: 'Almacenamiento y VFS',
    example: 'dd if=/dev/zero of=/tmp/prueba.img bs=1M count=10',
    explanation: 'Copia a bajo nivel bloque por bloque: creación de ISOs booteables, clones de disco (¡destructivo con of=/dev/sdX!).',
    mascotTip: '⚠️ dd of=/dev/sdX borra el disco ENTERO sin preguntar. Verifica el destino dos veces.' },
  { id: 'a-top', command: 'top', difficulty: 'Avanzado', category: 'Procesos y servicios',
    example: 'top -b -n1',
    explanation: 'Monitor dinámico en tiempo real: carga, %CPU, memoria y tabla de procesos (-b -n1 para lote).',
    mascotTip: 'top es el latido del servidor en vivo: úsalo cuando "se siente" lento.' },
  { id: 'a-uptime', command: 'uptime', difficulty: 'Avanzado', category: 'Sistema y hardware',
    example: 'uptime',
    explanation: 'Hora actual, tiempo encendido, usuarios conectados y load average (1/5/15 min).',
    mascotTip: 'El load average sobre 1.0 por núcleo ya es aviso: el servidor está saturado.' },
  { id: 'a-vmstat', command: 'vmstat', difficulty: 'Avanzado', category: 'Sistema y hardware',
    example: 'vmstat 2 5',
    explanation: 'Estadísticas de memoria virtual, paginación, interrupciones, CPU y E/S de disco.',
    mascotTip: 'vmstat 2 5 muestra 5 capturas con 2 segundos entre ellas: tendencia, no foto.' },
  { id: 'a-iostat', command: 'iostat', difficulty: 'Avanzado', category: 'Sistema y hardware',
    example: 'iostat',
    explanation: 'Rendimiento por dispositivo: TPS, kB leídos/escritos por segundo.',
    mascotTip: 'iostat detecta el disco que está haciendo llorar al servidor.' },
  { id: 'a-lscpu', command: 'lscpu', difficulty: 'Avanzado', category: 'Sistema y hardware',
    example: 'lscpu',
    explanation: 'Arquitectura del procesador: modelo, núcleos, hilos, sockets y cachés.',
    mascotTip: 'lscpu te dice cuánta potencia de fuego tiene realmente el servidor.' },
  { id: 'a-chattr', command: 'chattr', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'chattr +i /home/estudiante/configuracion/.secreto_db',
    explanation: 'Atributos extendidos del FS: +i inmutable (ni root borra sin chattr -i), -i revierte.',
    mascotTip: 'chattr +i blinda un archivo crítico incluso contra un root distraído.',
    contract: 'Contrato 2' },
  { id: 'a-shred', command: 'shred', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'shred -u -z /home/estudiante/presupuesto.txt',
    explanation: 'Sobrescribe un archivo múltiples veces para impedir recuperación forense (-u lo elimina).',
    mascotTip: 'shred es la trituradora de papel digital: lo destruido no vuelve del olvido.' },
  { id: 'a-sha-adv', command: 'sha256sum', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'sha256sum -c /tmp/sumas.txt',
    explanation: 'Verifica integridad masiva contra un manifiesto (-c). Detecta manipulación bit a bit.',
    mascotTip: 'Tras descargar nada sensible, sha256sum -c es tu juramento de integridad.' },
  { id: 'a-sysctl-forward', command: 'sysctl -w', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'sysctl -w net.ipv4.ip_forward=0',
    explanation: 'Reescribe parámetros del kernel al vuelo (persistentes en /etc/sysctl.conf con -p).',
    mascotTip: 'sysctl fija reglas del kernel en caliente: poder total, responsabilidad total.' },
  { id: 'a-dd-wipe', command: 'dd if=/dev/zero', difficulty: 'Avanzado', category: 'Seguridad y auditoría',
    example: 'dd if=/dev/zero of=/tmp/borrado.img bs=1M count=8',
    explanation: 'Borrado seguro: sobrescribe con ceros antes de descartar un dispositivo o imagen.',
    mascotTip: 'dd if=/dev/zero es el formateo sin perdón: datos cero, recuperación imposible.' },
];

/** Filtrado del Censo Práctico (búsqueda + dificultad + categoría) */
export function filterCensus(
  query: string,
  difficulty: 'Todos' | CensusDifficulty,
  category: string,
): CensusEntry[] {
  const q = query.trim().toLowerCase();
  return CENSO_PRACTICO.filter((entry) => {
    if (difficulty !== 'Todos' && entry.difficulty !== difficulty) return false;
    if (category !== 'Todas' && entry.category !== category) return false;
    if (!q) return true;
    return `${entry.command} ${entry.example} ${entry.explanation} ${entry.category}`
      .toLowerCase()
      .includes(q);
  });
}

/** Puntuación del censo cubierta por dificultad (entradas del catálogo) */
export function censusCoverage(): Record<CensusDifficulty, number> {
  const counts: Record<CensusDifficulty, number> = { 'Básico': 0, 'Intermedio': 0, 'Avanzado': 0 };
  for (const entry of CENSO_PRACTICO) counts[entry.difficulty] += 1;
  return counts;
}
