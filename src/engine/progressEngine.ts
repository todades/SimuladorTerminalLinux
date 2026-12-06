// ============================================================
// 📊 PROGRESS ENGINE — Básico → Intermedio → Avanzado + Tareas Prácticas
// Motor de misiones gamificado con feedback de mascota
// ============================================================

import { SCENARIO_VALIDATORS, StepValidationContext } from './scenarioValidators';

export type TrayectoId = 1 | 2 | 3;

export interface MissionStep {
  id: string;
  command: string;           // comando exacto requerido (normalizado para comparación)
  altCommands?: string[];    // alternativas aceptadas (rutas relativas, etc.)
  description: string;
  hint: string;
  required: boolean;
  completed: boolean;
  mascotRest?: string;      // mensaje reposo (concepto técnico)
  mascotTip?: string;       // mensaje de pista (error / 30s inactivo)
  mascotSuccess?: string;   // mensaje de éxito (m-jump)
  expectedOutput?: string;  // fragmento de salida esperada
  /** Clave en SCENARIO_VALIDATORS: aprueba por ESTADO del VFS o bitácora,
   *  no por la cadena tecleada. Para exámenes sin comandos visibles. */
  validation?: string;
  /** true → el panel muestra solo el objetivo, esconde el comando literal. */
  hideCommand?: boolean;
}

export interface MissionLevel {
  id: number;
  trayectoId: TrayectoId;
  name: string;
  description: string;
  steps: MissionStep[];
  unlocked: boolean;
  completed: boolean;
}

export interface Trayecto {
  id: TrayectoId;
  title: string;
  color: string;
  icon: string;
  levels: MissionLevel[];
}

export interface UserProgress {
  completedSteps: string[];
  progressPercent: number;
  currentTrayecto: TrayectoId;
  currentLevel: number;
  trayectos: Trayecto[];
}

const API_BASE = '/api/progress';

// ─── FASE BÁSICO · Niveles 1–4 · Fundamentos, Navegación y Permisos ───

function faseBasico(): MissionLevel[] {
  return [
    {
      id: 1, trayectoId: 1,
      name: 'Nivel 1: Exploración y Diagnóstico de Directorios',
      description: 'Navega el sistema de archivos e inspecciona registros del sistema.',
      unlocked: true, completed: false,
      steps: [
        {
          id: 't1_l1_s1', command: 'pwd', required: true, completed: false,
          description: 'Verificar ubicación actual en el sistema.',
          hint: 'Escribe pwd para ver tu ubicación actual.',
          mascotRest: '¡Hola! Para no perderte en Linux, siempre consulta tu ubicación con "pwd" (Print Working Directory).',
          mascotTip: '¿No sabes dónde estás? Escribe "pwd" para descubrir tu ruta actual.',
          mascotSuccess: '¡Perfecto! "pwd" te dice exactamente dónde estás en el árbol de directorios.',
          expectedOutput: '/home/estudiante',
        },
        {
          id: 't1_l1_s2', command: 'ls -la /var/log', required: true, completed: false,
          altCommands: ['ls -la /var/log/'],
          description: 'Inspeccionar el directorio /var/log mostrando archivos ocultos y detalles.',
          hint: 'Usa "ls -la /var/log" para ver permisos, propietarios y archivos ocultos.',
          mascotRest: 'La bandera "-la" te permite ver permisos, propietarios y archivos ocultos que inician con punto.',
          mascotTip: '¿Necesitas ver detalles y ocultos? Prueba "ls -la /var/log".',
          mascotSuccess: '¡Excelente! "-la" revela permisos, propietarios y archivos ocultos.',
          expectedOutput: 'drwxr-xr-x',
        },
        {
          id: 't1_l1_s3', command: 'cd /home/estudiante/documentos', required: true, completed: false,
          altCommands: ['cd documentos', 'cd ~/documentos', 'cd ~/documentos/'],
          description: 'Navegar al directorio de documentos personales.',
          hint: 'Usa "cd documentos" o "cd /home/estudiante/documentos" para moverte.',
          mascotRest: 'Nos hemos movido al directorio de trabajo. Observa cómo cambió la ruta en tu terminal.',
          mascotTip: '¿Necesitas moverte? "cd" cambia de directorio.',
          mascotSuccess: '¡Nos movimos! Observa cómo el prompt cambió a ~/documentos.',
          expectedOutput: '',
        },
        {
          id: 't1_l1_s4', command: 'head -n 5 diario.txt', required: true, completed: false,
          description: 'Leer los primeros 5 registros del diario del sistema.',
          hint: 'Escribe "head -n 5 diario.txt" para leer las primeras líneas.',
          mascotRest: '"head -n 5" es ideal para revisar rápidamente el encabezado de archivos de registro muy extensos.',
          mascotTip: '¿Quieres ver solo el inicio de un archivo? "head -n N archivo" muestra las primeras N líneas.',
          mascotSuccess: '¡Muy bien! "head -n 5" te ahorra leer archivos completos.',
          expectedOutput: 'Log entry',
        },
      ],
    },
    {
      id: 2, trayectoId: 1,
      name: 'Nivel 2: Estructuración, Redacción y Clonación de Archivos',
      description: 'Crea directorios, archivos y maneja redirección.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't1_l2_s1', command: 'mkdir -p proyectos/modulo1', required: true, completed: false,
          altCommands: ['mkdir -p proyectos/modulo1/'],
          description: 'Crear una estructura de carpetas anidadas para el Módulo 1.',
          hint: 'La opción "-p" crea directorios padres e hijos. Escribe "mkdir -p proyectos/modulo1".',
          mascotRest: 'La opción "-p" de mkdir crea directorios padres e hijos en una sola línea. ¡Ahorra mucho tiempo!',
          mascotTip: '¿Necesitas carpetas anidadas? "mkdir -p ruta/anidada" las crea todas.',
          mascotSuccess: '¡Estructura creada! "-p" es la forma eficiente de crear árboles de directorios.',
          expectedOutput: '',
        },
        {
          id: 't1_l2_s2', command: 'touch proyectos/modulo1/reporte.txt', required: true, completed: false,
          description: 'Crear un archivo en blanco llamado reporte.txt.',
          hint: 'Usa "touch proyectos/modulo1/reporte.txt" para crearlo.',
          mascotRest: '"touch" crea archivos vacíos al instante. Ahora está listo para recibir contenido.',
          mascotTip: '¿Necesitas un archivo vacío? "touch ruta/archivo" lo crea.',
          mascotSuccess: '¡Archivo creado! "touch" genera archivos vacíos en un instante.',
          expectedOutput: '',
        },
        {
          id: 't1_l2_s3', command: 'echo "Sistema Operativo Linux UPTA" > proyectos/modulo1/reporte.txt', required: true, completed: false,
          altCommands: ['echo "Sistema Operativo Linux UPTA">proyectos/modulo1/reporte.txt'],
          description: 'Redactar la cabecera oficial en el archivo mediante redirección.',
          hint: 'Usa "echo "texto" > archivo" para escribir. El operador > redirige la salida.',
          mascotRest: 'El operador ">" sobrescribe o crea el archivo insertando el texto proporcionado por "echo".',
          mascotTip: '¿Quieres escribir en un archivo? "echo texto > archivo" lo crea o sobrescribe.',
          mascotSuccess: '¡Escritura exitosa! ">" redirigió la salida de echo al archivo.',
          expectedOutput: '',
        },
        {
          id: 't1_l2_s4', command: 'cp proyectos/modulo1/reporte.txt proyectos/modulo1/backup.txt', required: true, completed: false,
          description: 'Generar una copia de respaldo del reporte.',
          hint: 'Usa "cp origen destino" para copiar archivos.',
          mascotRest: '¡Copia generada! Siempre es buena práctica crear backups antes de cambios.',
          mascotTip: '¿Necesitas un respaldo? "cp archivo_original copia" crea el duplicado.',
          mascotSuccess: '¡Backup creado! "cp" genera copias exactas de archivos.',
          expectedOutput: '',
        },
      ],
    },
    {
      id: 3, trayectoId: 1,
      name: 'Nivel 3: Permisos de Seguridad y Validación de Usuario',
      description: 'Aplica permisos POSIX y verifica tu identidad.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't1_l3_s1', command: 'chmod 600 proyectos/modulo1/backup.txt', required: true, completed: false,
          description: 'Aplicar permisos estrictos de lectura y escritura únicamente para el dueño.',
          hint: 'Aplica "chmod 600 proyectos/modulo1/backup.txt".',
          mascotRest: 'El código 600 en octal otorga (4+2=6) Lectura/Escritura al propietario y 0 a grupos y otros.',
          mascotTip: '¿Necesitas privacidad? "chmod 600" solo permite acceso al dueño.',
          mascotSuccess: '¡Permisos aplicados! 600 = rw-------. Solo el dueño puede leer y escribir.',
          expectedOutput: '',
        },
        {
          id: 't1_l3_s2', command: 'chmod 755 proyectos/modulo1', required: true, completed: false,
          altCommands: ['chmod 755 proyectos/modulo1/'],
          description: 'Otorgar acceso de lectura y ejecución al directorio de proyectos.',
          hint: 'Usa "chmod 755 proyectos/modulo1".',
          mascotRest: '755 permite acceso total al dueño, y lectura/ejecución al resto del personal informático.',
          mascotTip: '¿Directorio compartido? "chmod 755" permite acceso al dueño y lectura al resto.',
          mascotSuccess: '¡Permisos ajustados! 755 = rwxr-xr-x. Dueño total, resto lectura/ejecución.',
          expectedOutput: '',
        },
        {
          id: 't1_l3_s3', command: 'whoami', required: true, completed: false,
          description: 'Confirmar el nombre del usuario activo para firmar la entrega.',
          hint: 'Escribe "whoami" para verificar tu usuario.',
          mascotRest: 'Básico completado. Tu acceso quedó verificado y registrado.',
          mascotTip: '¿Quieres saber quién eres? "whoami" muestra tu nombre de usuario.',
          mascotSuccess: '🏆 ¡Básico completado! Identidad verificada. Más filtros te esperan.',
          expectedOutput: 'estudiante',
        },
      ],
    },
    {
      id: 4, trayectoId: 1,
      name: 'Nivel 4: Filtrado y Búsqueda de Eventos en Registros',
      description: 'Busca y filtra información en logs del sistema.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't2_l1_s1', command: 'tail -n 15 sys_events.log', required: true, completed: false,
          altCommands: ['tail -n15 sys_events.log', 'tail -15 sys_events.log', 'cd /var/log'],
          description: 'Navegar a /var/log e inspeccionar las últimas 15 líneas de eventos.',
          hint: 'Primero navega con "cd /var/log" y luego ejecuta "tail -n 15 sys_events.log".',
          mascotRest: '"tail -n 15" es la herramienta preferida por administradores para diagnosticar eventos recientes. Los logs viven en /var/log.',
          mascotTip: '¿Necesitas ver el final de un log? Ve a /var/log con "cd" y usa "tail -n 15 sys_events.log".',
          mascotSuccess: '¡Últimos eventos visualizados! "tail" es esencial para monitoreo en tiempo real.',
          expectedOutput: 'sys_events',
        },
        {
          id: 't2_l1_s2', command: 'grep "ERROR" sys_events.log', required: true, completed: false,
          altCommands: ['grep ERROR sys_events.log', "grep 'ERROR' sys_events.log"],
          description: 'Filtrar y aislar líneas que contengan errores críticos.',
          hint: 'Filtra con "grep "ERROR" sys_events.log".',
          mascotRest: '"grep" busca patrones de texto en segundos. Ha encontrado los fallos registrados.',
          mascotTip: '¿Buscas algo específico? "grep PATRÓN archivo" filtra líneas que coincidan.',
          mascotSuccess: '¡Errores encontrados! "grep" aísla las líneas críticas del registro.',
          expectedOutput: 'ERROR',
        },
        {
          id: 't2_l1_s3', command: 'find /home -name "*.conf"', required: true, completed: false,
          altCommands: ['find /home/ -name "*.conf"'],
          description: 'Localizar todos los archivos de configuración .conf en /home.',
          hint: 'Usa "find /home -name "*.conf"" para buscar archivos.',
          mascotRest: '"find" rastrea recursivamente carpetas buscando patrones con comodines como "*.conf".',
          mascotTip: '¿Buscas archivos por nombre? "find ruta -name patrón" los encuentra.',
          mascotSuccess: '🏆 ¡Básico superado! TAREA PRÁCTICA BÁSICO desbloqueada.',
          expectedOutput: '.conf',
        },
      ],
    },
  ];
}

// ─── FASE INTERMEDIO · Niveles 5–8 · Filtros, Tuberías, Empaquetado, Procesos y Usuarios ───

function faseIntermedio(): MissionLevel[] {
  return [
    {
      id: 5, trayectoId: 2,
      name: 'Nivel 5: Tuberías (Pipes) y Redirección de Flujos',
      description: 'Combina comandos con pipes y redirige salida.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't2_l2_s1', command: 'grep "WARNING" sys_events.log | wc -l', required: true, completed: false,
          altCommands: ['grep WARNING sys_events.log | wc -l', "grep 'WARNING' sys_events.log | wc -l"],
          description: 'Contar la cantidad exacta de líneas que contienen advertencias.',
          hint: 'Usa "grep "WARNING" sys_events.log | wc -l" para contar coincidencias.',
          mascotRest: '¡Pipes en acción! La tubería "|" envía el resultado de grep como entrada para "wc -l" (Word Count lines).',
          mascotTip: '¿Contar resultados? "grep patrón archivo | wc -l" los cuenta.',
          mascotSuccess: '¡Pipes en acción! "|" conecta comandos como una cadena de producción.',
          expectedOutput: '14',
        },
        {
          id: 't2_l2_s2', command: 'cat usuarios.txt | sort | uniq > usuarios_ordenados.txt', required: true, completed: false,
          description: 'Ordenar alfabéticamente y eliminar duplicados de la lista de usuarios.',
          hint: 'Usa "cat usuarios.txt | sort | uniq > usuarios_ordenados.txt".',
          mascotRest: 'Combinaste 3 comandos con tuberías y redirigiste la salida a un archivo nuevo. ¡Nivel avanzado!',
          mascotTip: '¿Limpiar una lista? "cat archivo | sort | uniq > salida" ordena y elimina duplicados.',
          mascotSuccess: '¡3 comandos encadenados! sort + uniq + redirección = lista limpia.',
          expectedOutput: '',
        },
        {
          id: 't2_l2_s3', command: 'echo "Auditoría completada por estudiante" >> usuarios_ordenados.txt', required: true, completed: false,
          altCommands: ['echo "Auditoria completada por estudiante" >> usuarios_ordenados.txt'],
          description: 'Anexar la firma de auditoría al archivo sin borrar su contenido.',
          hint: 'Usa ">>" para anexar sin sobrescribir.',
          mascotRest: 'Usar ">>" anexa contenido al final. Si hubieses usado ">", habrías borrado el texto anterior.',
          mascotTip: '¿Agregar sin borrar? "echo texto >> archivo" anexa al final.',
          mascotSuccess: '¡Firma agregada! ">>" anexa sin destruir. ¡Cuidado con ">"!',
          expectedOutput: '',
        },
      ],
    },
    {
      id: 6, trayectoId: 2,
      name: 'Nivel 6: Archivado y Compresión de Datos de Auditoría',
      description: 'Empaqueta y comprime directorios con tarball.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't2_l3_s1', command: 'mkdir -p /tmp/respaldos', required: true, completed: false,
          description: 'Crear el directorio de respaldos temporales en /tmp.',
          hint: 'Usa "mkdir -p /tmp/respaldos".',
          mascotRest: 'La carpeta "/tmp" almacena archivos temporales del sistema.',
          mascotTip: '¿Directorio temporal? "/tmp" es el lugar estándar en Linux.',
          mascotSuccess: '¡Directorio creado! "/tmp" es el estándar para datos temporales.',
          expectedOutput: '',
        },
        {
          id: 't2_l3_s2', command: 'tar -czvf /tmp/respaldos/logs_backup.tar.gz /var/log', required: true, completed: false,
          altCommands: ['tar -czvf /tmp/respaldos/logs_backup.tar.gz /var/log/'],
          description: 'Empaquetar y comprimir todo el directorio de logs en un tarball .tar.gz.',
          hint: 'Comprime con "tar -czvf /tmp/respaldos/logs_backup.tar.gz /var/log".',
          mascotRest: '-c (create), -z (gzip), -v (verbose), -f (file). Has reducido el espacio en disco eficientemente.',
          mascotTip: '¿Comprimir? "tar -czvf archivo.tar.gz directorio" crea el tarball.',
          mascotSuccess: '¡Tarball creado! -c -z -v -f son las banderas clave de tar.',
          expectedOutput: 'logs_backup.tar.gz',
        },
        {
          id: 't2_l3_s3', command: 'ls -lh /tmp/respaldos', required: true, completed: false,
          altCommands: ['ls -lh /tmp/respaldos/'],
          description: 'Verificar el tamaño en formato humano del archivo comprimido.',
          hint: 'Usa "ls -lh /tmp/respaldos" para ver tamaños legibles.',
          mascotRest: 'La bandera "-h" convierte los bytes a KB, MB o GB para fácil lectura.',
          mascotTip: '¿Tamaño legible? "ls -lh" muestra KB/MB en vez de bytes.',
          mascotSuccess: '¡Compresión lista! Los logs quedaron archivados.',
          expectedOutput: 'K',
        },
      ],
    },
    {
      id: 7, trayectoId: 2,
      name: 'Nivel 7: Auditoría de Recursos y Gestión de Procesos',
      description: 'Lista, filtra y finaliza procesos del sistema.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't3_l1_s1', command: 'ps aux', required: true, completed: false,
          description: 'Listar la tabla completa de procesos activos en la máquina virtual.',
          hint: 'Escribe "ps aux" para ver todos los procesos.',
          mascotRest: '"ps aux" muestra todos los procesos de todos los usuarios actualmente cargados en memoria RAM.',
          mascotTip: '¿Qué se está ejecutando? "ps aux" lista todos los procesos.',
          mascotSuccess: '¡Procesos listados! USER, PID, %CPU, %MEM, COMMAND.',
          expectedOutput: 'PID',
        },
        {
          id: 't3_l1_s2', command: 'ps aux | grep "python"', required: true, completed: false,
          altCommands: ['ps aux | grep python', "ps aux | grep 'python'"],
          description: 'Filtrar la lista para identificar el PID del proceso de Python fuera de control.',
          hint: 'Filtra con "ps aux | grep "python"".',
          mascotRest: 'Ese proceso con PID 4092 está consumiendo el 85% de CPU. Necesitamos terminarlo.',
          mascotTip: '¿Buscas un proceso? "ps aux | grep nombre" lo encuentra.',
          mascotSuccess: '¡Proceso encontrado! PID 4092 consume 85% de CPU. Hay que eliminarlo.',
          expectedOutput: 'python',
        },
        {
          id: 't3_l1_s3', command: 'kill -9 4092', required: true, completed: false,
          description: 'Forzar la finalización inmediata del proceso descontrolado.',
          hint: 'Termina el proceso con "kill -9 4092".',
          mascotRest: 'La señal "-9" (SIGKILL) fuerza el cierre inmediato del proceso liberando la CPU.',
          mascotTip: '¿Proceso rebelde? "kill -9 PID" lo termina por la fuerza.',
          mascotSuccess: '¡Proceso eliminado! SIGKILL (-9) fuerza el cierre inmediato.',
          expectedOutput: 'Killed',
        },
      ],
    },
    {
      id: 8, trayectoId: 2,
      name: 'Nivel 8: Aprovisionamiento de Usuarios y Permisos de Grupo',
      description: 'Crea usuarios, cambia propietarios y ajusta permisos de grupo.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't3_l2_s1', command: 'useradd -m -s /bin/bash docente_upta', required: true, completed: false,
          description: 'Crear una nueva cuenta de usuario para el docente.',
          hint: 'Usa "useradd -m -s /bin/bash docente_upta".',
          mascotRest: '"-m" crea el directorio personal y "-s /bin/bash" le asigna la consola interactiva Bash.',
          mascotTip: '¿Nuevo usuario? "useradd -m -s /bin/bash nombre" lo crea con home y shell.',
          mascotSuccess: '¡Usuario creado! "-m" genera el home y "-s" asigna la shell.',
          expectedOutput: '',
        },
        {
          id: 't3_l2_s2', command: 'chown docente_upta:estudiante /home/estudiante/documentos/reporte.txt', required: true, completed: false,
          description: 'Transferir la propiedad del archivo al nuevo docente y grupo estudiante.',
          hint: 'Usa "chown docente_upta:estudiante ruta".',
          mascotRest: '"chown usuario:grupo" ajusta los derechos de pertenencia sobre el archivo.',
          mascotTip: '¿Cambiar dueño? "chown usuario:grupo archivo" transfiere propiedad.',
          mascotSuccess: '¡Propiedad transferida! "chown" reasigna dueño y grupo.',
          expectedOutput: '',
        },
        {
          id: 't3_l2_s3', command: 'chmod 770 /home/estudiante/documentos', required: true, completed: false,
          altCommands: ['chmod 770 /home/estudiante/documentos/'],
          description: 'Establecer permisos de acceso total para dueño y grupo, bloqueando externos.',
          hint: 'Usa "chmod 770 /home/estudiante/documentos".',
          mascotRest: 'El código 770 otorga control al dueño y al grupo, garantizando privacidad frente a otros.',
          mascotTip: '¿Privacidad total? "chmod 770" da acceso solo a dueño y grupo.',
          mascotSuccess: '🏆 ¡Intermedio superado! TAREA PRÁCTICA INTERMEDIO desbloqueada.',
          expectedOutput: '',
        },
      ],
    },
  ];
}

// ─── FASE AVANZADO · Niveles 9–12 · Red, Systemd, Scripts y Seguridad ───

function faseAvanzado(): MissionLevel[] {
  return [
    {
      id: 9, trayectoId: 3,
      name: 'Nivel 9: Diagnóstico de Red e Inspección de Sockets',
      description: 'Verifica interfaces, conectividad y puertos.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't3_l3_s1', command: 'ip a', required: true, completed: false,
          altCommands: ['ifconfig'],
          description: 'Identificar las interfaces de red y sus direcciones IP.',
          hint: 'Usa "ip a" para ver la configuración de red.',
          mascotRest: '"ip a" muestra la configuración de red moderna en distribuciones Linux.',
          mascotTip: '¿Sin red? "ip a" muestra tus interfaces y direcciones.',
          mascotSuccess: '¡Interfaz detectada! eth0 con IP asignada.',
          expectedOutput: 'eth0',
        },
        {
          id: 't3_l3_s2', command: 'ping -c 4 192.168.1.1', required: true, completed: false,
          description: 'Probar conectividad con la puerta de enlace enviando 4 paquetes ICMP.',
          hint: 'Usa "ping -c 4 192.168.1.1".',
          mascotRest: '"-c 4" evita que el ping se ejecute infinitamente. La comunicación con el gateway es estable.',
          mascotTip: '¿Hay conexión? "ping -c 4 IP" verifica con 4 paquetes.',
          mascotSuccess: '¡Conectividad OK! 4 paquetes transmitidos, 0% pérdida.',
          expectedOutput: '4 packets transmitted',
        },
        {
          id: 't3_l3_s3', command: 'ss -tuln', required: true, completed: false,
          altCommands: ['netstat -tuln'],
          description: 'Inspeccionar los puertos TCP/UDP abiertos y en estado de escucha.',
          hint: 'Usa "ss -tuln" para ver puertos.',
          mascotRest: '"-tuln" (TCP, UDP, Listening, Numeric). ¡Excelente! Has dominado las redes.',
          mascotTip: '¿Puertos abiertos? "ss -tuln" lista los sockets en escucha.',
          mascotSuccess: 'Sockets dominados. Ahora tocan servicios y automatización.',
          expectedOutput: 'LISTEN',
        },
      ],
    },
    {
      id: 10, trayectoId: 3,
      name: 'Nivel 10: Gestión de Servicios del Sistema con Systemd',
      description: 'Administra servicios con systemctl.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't4_l1_s1', command: 'systemctl status nginx', required: true, completed: false,
          description: 'Consultar el estado operativo del servicio Nginx.',
          hint: 'Usa "systemctl status nginx".',
          mascotRest: 'El servidor web ha sufrido una caída. "systemctl status" nos indica el fallo.',
          mascotTip: '¿Servicio caído? "systemctl status servicio" muestra su estado.',
          mascotSuccess: '¡Estado diagnosticado! El servicio está caído. Hay que restaurarlo.',
          expectedOutput: 'failed',
        },
        {
          id: 't4_l1_s2', command: 'systemctl restart nginx', required: true, completed: false,
          description: 'Reiniciar el demonio del servicio para restaurar la conectividad.',
          hint: 'Usa "systemctl restart nginx".',
          mascotRest: '¡Servicio restaurado! "systemctl restart" vuelve a levantar el proceso en segundo plano.',
          mascotTip: '¿Reiniciar? "systemctl restart servicio" levanta el demonio.',
          mascotSuccess: '¡Nginx restaurado! "restart" reinicia el servicio.',
          expectedOutput: 'active',
        },
        {
          id: 't4_l1_s3', command: 'systemctl enable nginx', required: true, completed: false,
          description: 'Configurar el servicio para arranque automático.',
          hint: 'Usa "systemctl enable nginx".',
          mascotRest: '"enable" crea un enlace simbólico para asegurar que Nginx inicie tras cada reinicio.',
          mascotTip: '¿Arranque automático? "systemctl enable servicio" lo configura.',
          mascotSuccess: '¡Servicio habilitado! Nginx arrancará automáticamente.',
          expectedOutput: 'symlink',
        },
      ],
    },
    {
      id: 11, trayectoId: 3,
      name: 'Nivel 11: Creación, Permisos y Ejecución de Shell Scripts',
      description: 'Crea y ejecuta un script Bash automatizado.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't4_l2_s1', command: 'touch auditoria.sh', required: true, completed: false,
          description: 'Crear el archivo fuente para el script de auditoría.',
          hint: 'Usa "touch auditoria.sh".',
          mascotRest: 'Vamos a programar nuestra primera rutina Bash automatizada.',
          mascotTip: '¿Crear script? "touch nombre.sh" genera el archivo.',
          mascotSuccess: '¡Script creado! Ahora a escribir las instrucciones.',
          expectedOutput: '',
        },
        {
          id: 't4_l2_s2', command: 'echo "#!/bin/bash" > auditoria.sh', required: true, completed: false,
          description: 'Insertar la cabecera Shebang en el script.',
          hint: 'Usa "echo "#!/bin/bash" > auditoria.sh".',
          mascotRest: 'El Shebang "#!/bin/bash" le especifica al Kernel cuál intérprete debe procesar el script.',
          mascotTip: '¿Primera línea de un script? "#!/bin/bash" es el Shebang.',
          mascotSuccess: '¡Shebang insertado! "#!/bin/bash" indica el intérprete.',
          expectedOutput: '',
        },
        {
          id: 't4_l2_s3', command: 'chmod +x auditoria.sh', required: true, completed: false,
          description: 'Otorgar permisos de ejecución al script.',
          hint: 'Usa "chmod +x auditoria.sh".',
          mascotRest: 'La bandera "+x" habilita el bit de ejecución en los permisos del archivo.',
          mascotTip: '¿Ejecutar script? "chmod +x archivo.sh" habilita permisos.',
          mascotSuccess: '¡Ejecutable! "+x" habilita el bit de ejecución.',
          expectedOutput: '',
        },
        {
          id: 't4_l2_s4', command: './auditoria.sh', required: true, completed: false,
          description: 'Disparar la ejecución del script desde la consola.',
          hint: 'Ejecuta "./auditoria.sh".',
          mascotRest: '¡Script ejecutado! La sintaxis "./" indica a la terminal que ejecute un binario en la ruta actual.',
          mascotTip: '¿Ejecutar? "./script.sh" corre el script en la ruta actual.',
          mascotSuccess: '¡Script ejecutado! "./" indica ejecución local.',
          expectedOutput: 'Auditoria Exitosa UPTA',
        },
      ],
    },
    {
      id: 12, trayectoId: 3,
      name: 'Nivel 12: Auditoría Forense de Seguridad y Purga del Sistema',
      description: 'Analiza intrusiones y purga amenazas.',
      unlocked: false, completed: false,
      steps: [
        {
          id: 't4_l3_s1', command: 'grep "FAILED LOGIN" /var/log/auth.log | tail -n 10', required: true, completed: false,
          altCommands: ['grep "FAILED LOGIN" /var/log/auth.log | tail -10'],
          description: 'Filtrar los últimos 10 intentos fallidos de inicio de sesión.',
          hint: 'Usa "grep "FAILED LOGIN" /var/log/auth.log | tail -n 10".',
          mascotRest: 'Análisis forense en marcha. Hemos localizado los accesos no autorizados en "auth.log".',
          mascotTip: '¿Intrusiones? "grep FAILED LOGIN auth.log | tail -n 10" las filtra.',
          mascotSuccess: '¡Intrusos detectados! Forense completado.',
          expectedOutput: 'FAILED LOGIN',
        },
        {
          id: 't4_l3_s2', command: 'rm -rf /tmp/malware_temp', required: true, completed: false,
          altCommands: ['rm -rf /tmp/malware_temp/'],
          description: 'Purgar de forma recursiva y forzada el directorio malicioso.',
          hint: 'Usa "rm -rf /tmp/malware_temp" para eliminar la amenaza.',
          mascotRest: '¡Cuidado! "rm -rf" elimina carpetas y contenidos sin pedir confirmación. La amenaza fue eliminada.',
          mascotTip: '¿Eliminar amenaza? "rm -rf /tmp/malware_temp" la purga.',
          mascotSuccess: '¡Amenaza eliminada! "rm -rf" es destructivo pero necesario.',
          expectedOutput: '',
        },
        {
          id: 't4_l3_s3', command: 'history', required: true, completed: false,
          description: 'Extraer el historial de comandos ejecutados.',
          hint: 'Escribe "history" para ver el historial.',
          mascotRest: 'Ruta completa de Fundamentos a Seguridad. Todo bajo control.',
          mascotTip: '¿Registro de acciones? "history" lista todos tus comandos.',
          mascotSuccess: '🏆 ¡Avanzado superado! TAREA FINAL desbloqueada. Eres Administrador Senior.',
          expectedOutput: '',
        },
      ],
    },
  ];
}

// ─── Composición de las fases ─────────────────────────────

export function createDefaultTrayectos(): Trayecto[] {
  const all = [...faseBasico(), ...faseIntermedio(), ...faseAvanzado()];
  const pick = (ids: number[]) => all.filter((l) => ids.includes(l.id));
  return [
    {
      id: 1, title: 'Básico · Fundamentos y Permisos', color: '#3B82F6', icon: '🔵',
      levels: pick([1, 2, 3, 4]),
    },
    {
      id: 2, title: 'Intermedio · Filtros, Tuberías y Procesos', color: '#22C55E', icon: '🟢',
      levels: pick([5, 6, 7, 8]),
    },
    {
      id: 3, title: 'Avanzado · Red, Systemd y Seguridad', color: '#EF4444', icon: '🔴',
      levels: pick([9, 10, 11, 12]),
    },
  ];
}

// ═══════════════════════════════════════════════════════════
// 🚨 TAREAS PRÁCTICAS DE CAMPO — UNA POR FASE
// Casos reales que el estudiante resuelve con lo aprendido en
// cada fase. Al terminar, la app devuelve al estudiante a las
// misiones normales en el siguiente nivel.
//   · TAREA 101 · Básico   (id 101): al completar Niveles 1–4
//     Práctica EXAMEN: Auditoría de Seguridad UPTA (UPTA-SRV-AUDIT),
//     comandos ocultos; se valida por estado del VFS.
//   · TAREA 102 · Intermedio (id 102): al completar Niveles 5–8
//   · TAREA 103 · Avanzado (id 103): al completar Niveles 9–12
// ═══════════════════════════════════════════════════════════

export interface PracticeScenario {
  host: string;
  title: string;
  badge: string;
  /** Directorio de arranque del escenario (cwd al entrar) */
  cwd: string;
}

export const PRACTICE_SCENARIOS: Record<number, PracticeScenario> = {
  101: { host: 'upta-srv-audit', title: 'Auditoría de Seguridad UPTA', badge: 'EVALUACIÓN · UPTA-SRV-AUDIT', cwd: '/home/estudiante' },
  102: { host: 'fortiguard-noc',  title: 'FortiGuard SOC · NOC-2', badge: 'CASO REAL · FORTIGUARD SOC · GUARDIA', cwd: '/srv/compartido' },
  103: { host: 'fortweb-01',      title: 'FortiGuard · SRV-WEB-01', badge: 'CASO REAL · FORTIGUARD · SRV-WEB-01', cwd: '/var/log/nginx' },
};

export function getScenarioForLevel(levelId?: number | null): PracticeScenario | null {
  if (levelId == null) return null;
  return PRACTICE_SCENARIOS[levelId] ?? null;
}

function tarea1AuditoriaUPTA(): MissionLevel {
  // Examen práctico «Auditoría de Seguridad UPTA» (UPTA-SRV-AUDIT).
  // El estudiante NO ve los comandos: cada paso se valida por el
  // estado real del VFS o por la bitácora de comandos (commandLog),
  // así que funciona con rutas relativas o absolutas.
  const H = { hideCommand: true } as const;
  return {
    id: 101, trayectoId: 1,
    name: 'TAREA PRÁCTICA · Básico: Auditoría de Seguridad UPTA',
    description: 'Auditoría de seguridad: evidencia los eventos críticos y depura los accesos. Sin comandos a la vista.',
    unlocked: false, completed: false,
    steps: [
      {
        id: 't101a_s1', command: 'whoami && pwd', required: true, completed: false,
        validation: 'audit_whoami_pwd', ...H,
        description: 'Confirma tu identidad de usuario y verifica tu ubicación actual en el sistema.',
        hint: 'Piensa: ¿quién eres? y ¿dónde estás parado?',
        mascotRest: 'Todo auditante se identifica primero.',
        mascotTip: 'Hay un comando para tu nombre de usuario y otro para tu ubicación.',
        mascotSuccess: 'Identificado. Arrancamos la auditoría.',
      },
      {
        id: 't101a_s2', command: 'ls -la /var/log', required: true, completed: false,
        validation: 'audit_ls_varlog', ...H,
        description: 'Inspecciona el contenido completo (incluyendo archivos ocultos) del directorio /var/log.',
        hint: 'Los ocultos empiezan por punto; necesitas verlos todos junto con sus permisos.',
        mascotRest: 'Un inventario completo: todo, con permisos a la vista.',
        mascotTip: 'Dos banderas: la que muestra detalles y la que muestra ocultos.',
        mascotSuccess: 'Inventario completo. El log está donde lo esperábamos.',
      },
      {
        id: 't101a_s3', command: 'grep CRITICAL /var/log/server.log > /home/estudiante/criticos.txt',
        required: true, completed: false,
        validation: 'audit_criticos_file', ...H,
        description: 'Extrae todas las líneas que contengan la palabra CRITICAL de /var/log/server.log y guárdalas en /home/estudiante/criticos.txt.',
        hint: 'Un filtro de texto selecciona las líneas; un ángulo desvía la salida a un archivo.',
        mascotRest: 'La palabra clave es CRITICAL. Solo esas líneas te interesan.',
        mascotTip: 'grep encuentra la palabra; el signo > escribe el resultado en un archivo sin mostrarlo.',
        mascotSuccess: 'Los 5 eventos críticos, aislados.',
      },
      {
        id: 't101a_s4', command: 'cat accesos_raw.txt | sort | uniq > accesos_limpios.txt',
        required: true, completed: false,
        validation: 'audit_accesos_limpios', ...H,
        description: 'Procesa el archivo accesos_raw.txt para ordenarlo alfabéticamente, eliminar los duplicados y guardar la lista limpia en accesos_limpios.txt.',
        hint: 'Encadena: lectura, orden alfabético y luego la que elimina repetidos. Al final, guarda el resultado.',
        mascotRest: 'Primero ordena (los repetidos deben quedar juntos), después deduplica.',
        mascotTip: 'Un tubo | une dos comandos; sort ordena, uniq descarta repetidos consecutivos.',
        mascotSuccess: 'Accesos limpios: ordenados y sin duplicados.',
      },
      {
        id: 't101a_s5', command: 'mkdir -p evidencia/final && cp criticos.txt accesos_limpios.txt evidencia/final/ && chmod 600 evidencia/final/criticos.txt evidencia/final/accesos_limpios.txt',
        required: true, completed: false,
        validation: 'audit_evidencia_final', ...H,
        description: 'Crea la ruta de directorios evidencia/final dentro de tu carpeta personal, copia allí dentro criticos.txt y accesos_limpios.txt, y restringe los permisos de ambos archivos copia para que solo el propietario pueda leerlos y escribirlos.',
        hint: 'Una ruta con varios niveles de una sola vez, copia dos archivos, y permisos 600 (solo dueño: leer y escribir).',
        mascotRest: 'La evidencia no pasea en el home: va a evidencia/final, cerrada con llave.',
        mascotTip: 'mkdir -p crea carpetas anidadas; 600 = propietario lee y escribe, nadie más.',
        mascotSuccess: 'Evidencia resguardada con permisos mínimos.',
      },
      {
        id: 't101a_s6', command: 'echo "Verificado por estudiante" >> /home/estudiante/evidencia/final/criticos.txt',
        required: true, completed: false,
        validation: 'audit_firma', ...H,
        description: 'Agrega al final del archivo /home/estudiante/evidencia/final/criticos.txt (sin sobrescribir su contenido) el texto exacto: Verificado por estudiante.',
        hint: 'Un solo ángulo sobrescribe; doble ángulo añade al final conservando lo existente.',
        mascotRest: 'La firma va AL FINAL. Nada de borrar lo anterior.',
        mascotTip: '>> añade; > reemplaza todo. El texto exacto importa.',
        mascotSuccess: 'Auditoría firmada y sellada. Excelente trabajo.',
      },
    ],
  };
}

function tarea2FortiGuard(): MissionLevel {
  return {
    id: 102, trayectoId: 2,
    name: 'TAREA PRÁCTICA · Intermedio: Guardia en FortiGuard',
    description: 'Caso real: 03:12 AM, un proceso devora la CPU. Corta, archiva y entrega.',
    unlocked: false, completed: false,
    steps: [
      {
        id: 't102_s1', command: 'tail -n 20 /var/log/sys_events.log', required: true, completed: false,
        altCommands: ['cd /var/log && tail -n 20 sys_events.log'],
        description: 'Revisa qué estaba pasando a las 03:12.',
        hint: 'Usa "tail -n 20 /var/log/sys_events.log".', mascotRest: 'Todo incidente empieza por los últimos eventos.',
        mascotTip: 'tail -n 20 /var/log/sys_events.log', mascotSuccess: 'Contexto claro.', expectedOutput: 'ERROR',
      },
      {
        id: 't102_s2', command: 'grep "ERROR" /var/log/sys_events.log | wc -l', required: true, completed: false,
        altCommands: ['grep ERROR /var/log/sys_events.log | wc -l'],
        description: 'Cuenta los errores sin perderte en el texto.',
        hint: 'Usa "grep \"ERROR\" /var/log/sys_events.log | wc -l".', mascotRest: 'Pipe final: wc -l cuenta líneas.',
        mascotTip: 'grep "ERROR" /var/log/sys_events.log | wc -l', mascotSuccess: 'Conteo listo.', expectedOutput: '14',
      },
      {
        id: 't102_s3', command: 'ps aux | grep "python"', required: true, completed: false,
        altCommands: ['ps aux | grep python'],
        description: 'Detecta el minero emboscado (PID 4477) en el nodo web.',
        hint: 'Usa "ps aux | grep \"python\"".', mascotRest: 'El www-data no debería minar criptomonedas.',
        mascotTip: 'ps aux | grep "python"', mascotSuccess: 'Minero localizado: PID 4477.', expectedOutput: 'crypto_minero.py',
      },
      {
        id: 't102_s4', command: 'kill -9 4477', required: true, completed: false,
        description: 'Corta el minero (PID 4477).',
        hint: 'Usa "kill -9 4477".', mascotRest: '-9 fuerza el cierre: sin negociar.',
        mascotTip: 'kill -9 4477', mascotSuccess: 'Minero terminado.', expectedOutput: '',
      },
      {
        id: 't102_s5', command: 'mkdir -p /tmp/incidentes', required: true, completed: false,
        description: 'Carpeta para la evidencia del incidente.',
        hint: 'Usa "mkdir -p /tmp/incidentes".', mascotRest: 'Evidencia siempre en su propia carpeta.',
        mascotTip: 'mkdir -p /tmp/incidentes', mascotSuccess: 'Evidencia lista.', expectedOutput: '/tmp/incidentes',
      },
      {
        id: 't102_s6', command: 'tar -czvf /tmp/incidentes/evidencia.tar.gz /var/log', required: true, completed: false,
        altCommands: ['tar -czf /tmp/incidentes/evidencia.tar.gz /var/log'],
        description: 'Empaqueta y comprime la evidencia.',
        hint: 'Usa "tar -czvf /tmp/incidentes/evidencia.tar.gz /var/log".', mascotRest: 'tar + gzip: la caja fuerte de Linux.',
        mascotTip: 'tar -czvf ...', mascotSuccess: 'Evidencia empaquetada.', expectedOutput: 'tar:',
      },
      {
        id: 't102_s7', command: 'cat /home/estudiante/usuarios.txt | sort | uniq > usuarios_ordenados.txt', required: true, completed: false,
        altCommands: ['sort /home/estudiante/usuarios.txt | uniq > usuarios_ordenados.txt',
                      'cat /home/estudiante/usuarios.txt | sort | uniq > /home/estudiante/usuarios_ordenados.txt'],
        description: 'Censo sin duplicados para el informe del auditor.',
        hint: 'Usa "cat .../usuarios.txt | sort | uniq > usuarios_ordenados.txt".', mascotRest: 'sort ordena, uniq quita repetidos.',
        mascotTip: 'cat ... | sort | uniq > usuarios_ordenados.txt', mascotSuccess: 'Censo limpio.', expectedOutput: '',
      },
      {
        id: 't102_s8', command: 'ls -lh /tmp/incidentes', required: true, completed: false,
        description: 'Verifica el paquete de evidencia.',
        hint: 'Usa "ls -lh /tmp/incidentes".', mascotRest: '-h = human readable (KB, MB).',
        mascotTip: 'ls -lh /tmp/incidentes', mascotSuccess: 'Paquete a la vista.', expectedOutput: '.tar.gz',
      },
      {
        id: 't102_s9', command: 'useradd -m auditor_jr', required: true, completed: false,
        altCommands: ['useradd auditor_jr'],
        description: 'Alta temporal para el auditor externo.',
        hint: 'Usa "useradd -m auditor_jr".', mascotRest: '-m crea su home automáticamente.',
        mascotTip: 'useradd -m auditor_jr', mascotSuccess: 'Auditor dado de alta.', expectedOutput: '',
      },
      {
        id: 't102_s10', command: 'chown auditor_jr /tmp/incidentes', required: true, completed: false,
        altCommands: ['chown auditor_jr /tmp/incidentes/'],
        description: 'Entrega la evidencia al auditor.',
        hint: 'Usa "chown auditor_jr /tmp/incidentes".', mascotRest: 'chown reasigna el dueño del recurso.',
        mascotTip: 'chown auditor_jr /tmp/incidentes', mascotSuccess: 'Evidencia entregada.', expectedOutput: '',
      },
      {
        id: 't102_s11', command: 'chmod 770 /tmp/incidentes', required: true, completed: false,
        altCommands: ['chmod 770 /tmp/incidentes/'],
        description: 'Permisos totales para dueño y grupo; fuera otros.',
        hint: 'Usa "chmod 770 /tmp/incidentes".', mascotRest: '770: dueño y grupo con todo, resto fuera.',
        mascotTip: 'chmod 770 /tmp/incidentes', mascotSuccess: 'Permisos fijados.', expectedOutput: '',
      },
      {
        id: 't102_s12', command: 'ls -lh /tmp/incidentes', required: true, completed: false,
        description: 'Cierra verificando propiedad y permisos.',
        hint: 'Usa "ls -lh /tmp/incidentes".', mascotRest: 'Siempre verifica al final.',
        mascotTip: 'ls -la /tmp/incidentes', mascotSuccess: 'Guardia cerrada. Volvemos: Nivel 9.', expectedOutput: 'tar.gz',
      },
    ],
  };
}

function tarea3FortiGuardWeb(): MissionLevel {
  return {
    id: 103, trayectoId: 3,
    name: 'TAREA PRÁCTICA · Avanzado: Auditoría Nocturna en FortiGuard',
    description: 'Caso real: 02:47 AM, el servicio web cayó y hay accesos anómalos.',
    unlocked: false, completed: false,
    steps: [
      {
        id: 't103_s1', command: 'ip a', required: true, completed: false,
        altCommands: ['ifconfig'],
        description: 'Inspecciona las interfaces del servidor.',
        hint: 'Usa "ip a".', mascotRest: 'Primero la red, luego la aplicación.',
        mascotTip: 'ip a', mascotSuccess: 'Interfaces a la vista.', expectedOutput: 'eth0',
      },
      {
        id: 't103_s2', command: 'ss -tuln', required: true, completed: false,
        altCommands: ['netstat -tuln'],
        description: 'El puerto 80/443 no escucha: nginx está caído.',
        hint: 'Usa "ss -tuln".', mascotRest: '-tuln: TCP, UDP, Listening, Numeric.',
        mascotTip: 'ss -tuln', mascotSuccess: 'Nginx ausente, confirmado.', expectedOutput: 'LISTEN',
      },
      {
        id: 't103_s3', command: 'systemctl status nginx', required: true, completed: false,
        description: 'Confirma el estado real del servicio.',
        hint: 'Usa "systemctl status nginx".', mascotRest: 'status no miente: activo o muerto.',
        mascotTip: 'systemctl status nginx', mascotSuccess: 'Servicio detenido confirmado.', expectedOutput: 'nginx',
      },
      {
        id: 't103_s4', command: 'journalctl -u nginx -n 10 --no-pager', required: true, completed: false,
        altCommands: ['journalctl -u nginx -n 10'],
        description: 'Lee los últimos errores del servicio en el diario.',
        hint: 'Usa "journalctl -u nginx -n 10 --no-pager".', mascotRest: 'El diario guarda la causa de la caída.',
        mascotTip: 'journalctl -u nginx -n 10 --no-pager', mascotSuccess: 'Causa de la caída visible.', expectedOutput: 'ERROR',
      },
      {
        id: 't103_s5', command: 'systemctl restart nginx', required: true, completed: false,
        description: 'Levanta el servicio de nuevo.',
        hint: 'Usa "systemctl restart nginx".', mascotRest: 'restart = stop + start en un paso.',
        mascotTip: 'systemctl restart nginx', mascotSuccess: 'Servicio reiniciado.', expectedOutput: '',
      },
      {
        id: 't103_s6', command: 'systemctl enable nginx', required: true, completed: false,
        description: 'Asegura que arranque en cada reinicio.',
        hint: 'Usa "systemctl enable nginx".', mascotRest: 'enable lo enciende en cada arranque del sistema.',
        mascotTip: 'systemctl enable nginx', mascotSuccess: 'Arranque persistente asegurado.', expectedOutput: '',
      },
      {
        id: 't103_s7', command: 'tail -n 12 /var/log/auth.log', required: true, completed: false,
        altCommands: ['tail -n 12 auth.log'],
        description: 'Revisa los últimos intentos de acceso.',
        hint: 'Usa "tail -n 12 /var/log/auth.log".', mascotRest: 'auth.log registra cada login del sistema.',
        mascotTip: 'tail -n 12 /var/log/auth.log', mascotSuccess: 'Accesos recientes vistos.', expectedOutput: 'FAILED',
      },
      {
        id: 't103_s8', command: 'grep "FAILED LOGIN" /var/log/auth.log | tail -n 10', required: true, completed: false,
        altCommands: ['grep "FAILED LOGIN" /var/log/auth.log'],
        description: 'Aísla los intentos fallidos de la noche.',
        hint: 'Usa "grep \"FAILED LOGIN\" /var/log/auth.log | tail -n 10".', mascotRest: 'Patrón exacto: FAILED LOGIN.',
        mascotTip: 'grep "FAILED LOGIN" /var/log/auth.log | tail -n 10', mascotSuccess: 'Intrusos en evidencia.', expectedOutput: 'FAILED LOGIN',
      },
      {
        id: 't103_s9', command: 'journalctl -p err -n 5 --no-pager', required: true, completed: false,
        altCommands: ['journalctl -p err -n 5'],
        description: 'Cierra el caso: errores del sistema en los últimos registros.',
        hint: 'Usa "journalctl -p err -n 5 --no-pager".', mascotRest: 'El parte médico: solo errores.',
        mascotTip: 'journalctl -p err -n 5 --no-pager', mascotSuccess: 'Cero pendientes. Caso cerrado.', expectedOutput: 'ERROR',
      },
      {
        id: 't103_s10', command: 'history', required: true, completed: false,
        description: 'Extrae el historial de comandos del turno para el informe.',
        hint: 'Escribe "history".', mascotRest: 'El informe final necesita tu rastro.',
        mascotTip: 'history', mascotSuccess: 'Caso cerrado. Auditoría entregada.', expectedOutput: '',
      },
    ],
  };
}

/** Las tres tareas prácticas de campo (una por fase) */
export function createTareaLevels(): MissionLevel[] {
  return [tarea1AuditoriaUPTA(), tarea2FortiGuard(), tarea3FortiGuardWeb()];
}

// ─── Backward compatibility ─────────────────────────────

export interface MissionLevel {
  id: number;
  trayectoId: TrayectoId;
  name: string;
  description: string;
  steps: MissionStep[];
  unlocked: boolean;
  completed: boolean;
}

export function createDefaultLevels(): MissionLevel[] {
  // La TAREA de cada fase queda INTERCALADA antes del nivel que desbloquea:
  // al terminarla, el siguiente nivel aparece DEBAJO de la tarjeta de
  // práctica y el estudiante no tiene que subir hasta arriba del panel.
  const base = createDefaultTrayectos().flatMap((t) => t.levels);
  const byId = new Map(base.map((l) => [l.id, l]));
  const tareas = new Map(createTareaLevels().map((t) => [t.id, t]));
  const order = [1, 2, 3, 4, 101, 5, 6, 7, 8, 102, 9, 10, 11, 12, 103];
  return order.map((id) => (id >= 100 ? tareas.get(id)! : byId.get(id)!));
}

/**
 * Catálogo manda en metadatos (fases, nombres y pasos del catálogo);
 * el progreso guardado conserva desbloqueos y pasos completados.
 * Los pasos renombrados/retirados simplemente no aplican.
 */
export function mergeWithDefaultLevels(saved: MissionLevel[]): MissionLevel[] {
  const defaults = createDefaultLevels();
  const byId = new Map(saved.map((l) => [l.id, l]));
  return defaults.map((d) => {
    const s = byId.get(d.id);
    if (!s) return d;
    // Migración: quien YA superó la práctica TechAndes (t101i_*) conserva
    // la TAREA 101 como superada en la nueva Auditoría de Seguridad UPTA.
    if (d.id === 101 && s.steps?.length) {
      const legacy = s.steps.filter((sp) => sp.id.startsWith('t101i_'));
      if (legacy.length > 0 && legacy.every((sp) => sp.completed)) {
        return {
          ...d,
          unlocked: true,
          completed: true,
          steps: d.steps.map((step) => ({ ...step, completed: true })),
        };
      }
    }
    return {
      ...d,
      unlocked: Boolean(s.unlocked) || d.unlocked,
      completed: Boolean(s.completed),
      steps: d.steps.map((step) => ({
        ...step,
        completed: s.steps?.some((sp) => sp.id === step.id && sp.completed) ?? false,
      })),
    };
  });
}

// ─── Progress calculation ─────────────────────────────

export function calculateProgress(levels: MissionLevel[]): number {
  let total = 0;
  let completed = 0;
  for (const level of levels) {
    if (!level.unlocked && !level.completed) continue;
    for (const step of level.steps) {
      total++;
      if (step.completed) completed++;
    }
  }
  return total === 0 ? 0 : Math.round((completed / total) * 100);
}

export function checkStepCompletion(
  levels: MissionLevel[],
  userInput: string,
  ctx?: StepValidationContext,
): { stepCompleted: MissionStep | null; levels: MissionLevel[] } {
  const cleanInput = userInput.trim();
  let completedStep: MissionStep | null = null as MissionStep | null;

  for (const level of levels) {
    if (!level.unlocked) continue;
    for (const step of level.steps) {
      if (step.completed) continue;
      // Pasos de examen (comandos ocultos): aprueban por ESTADO del VFS
      // o por la bitácora de comandos, no por la cadena tecleada.
      if (step.validation) {
        const validator = SCENARIO_VALIDATORS[step.validation];
        if (ctx && validator && validator(ctx)) {
          step.completed = true;
          completedStep = step;
        }
        continue;
      }
      const normalizedInput = cleanInput.replace(/\s+/g, ' ').toLowerCase();
      const normalizedCmd = step.command.replace(/\s+/g, ' ').toLowerCase();
      const altMatch = (step.altCommands || []).some(
        (alt) => alt.replace(/\s+/g, ' ').toLowerCase() === normalizedInput,
      );
      if (normalizedInput === normalizedCmd || altMatch) {
        step.completed = true;
        completedStep = step;
      }
    }
  }

  // Check if all required steps in current level are done
  for (const level of levels) {
    if (level.completed) continue;
    const allRequired = level.steps.filter((s) => s.required).every((s) => s.completed);
    if (allRequired && level.steps.filter((s) => s.required).length > 0) {
      level.completed = true;
      // Unlock next level in same trayecto
      const nextIdx = levels.findIndex(
        (l) => l.trayectoId === level.trayectoId && l.id === level.id + 1 && l.id < 100,
      );
      if (nextIdx >= 0) {
        levels[nextIdx].unlocked = true;
      }
      // Unlock next trayecto's first level if all levels in current trayecto done
      const allTrayectoDone = levels
        .filter((l) => l.trayectoId === level.trayectoId && l.id < 100)
        .every((l) => l.completed);
      if (allTrayectoDone) {
        const nextTrayecto = level.trayectoId + 1;
        const firstOfNext = levels.find((l) => l.trayectoId === nextTrayecto);
        // Candado de fase: el primer nivel de la fase siguiente se
        // desbloquea con la TAREA PRÁCTICA, no aquí.
        if (firstOfNext && level.trayectoId === 3) {
          firstOfNext.unlocked = true;
        }
      }
    }
  }

  // ─── TAREAS PRÁCTICAS: una por fase, hito global ───
  const byId = (id: number) => levels.find((l) => l.id === id);
  const tarea1 = byId(101);
  const tarea2 = byId(102);
  const tarea3 = byId(103);
  if (tarea1 && !tarea1.unlocked
      && [1, 2, 3, 4].every((id) => byId(id)?.completed)) {
    tarea1.unlocked = true;
  }
  if (tarea2 && !tarea2.unlocked
      && [5, 6, 7, 8].every((id) => byId(id)?.completed)) {
    tarea2.unlocked = true;
  }
  if (tarea3 && !tarea3.unlocked
      && [9, 10, 11, 12].every((id) => byId(id)?.completed)) {
    tarea3.unlocked = true;
  }
  // Candado de fase: la TAREA desbloquea el primer nivel de la fase siguiente
  const nivel5 = byId(5);
  if (tarea1?.completed && nivel5 && !nivel5.unlocked) nivel5.unlocked = true;
  const nivel9 = byId(9);
  if (tarea2?.completed && nivel9 && !nivel9.unlocked) nivel9.unlocked = true;

  return { stepCompleted: completedStep, levels };
}

// ─── API Sync (fetch) ─────────────────────────────────

export interface UserProgress {
  completedSteps: string[];
  progressPercent: number;
  currentLevel: number;
  levels: MissionLevel[];
}

export async function fetchProgress(): Promise<UserProgress | null> {
  try {
    const res = await fetch(`${API_BASE}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function syncStep(stepId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step_id: stepId }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function resetProgress(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    return res.ok;
  } catch {
    return false;
  }
}

