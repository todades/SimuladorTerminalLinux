// ============================================================
// 📊 PROGRESS ENGINE — 4 Trayectos × 3 Niveles + Contratos
// Motor de misiones gamificado con feedback de mascota
// ============================================================

import { VFSNode, findNode, validateVfsChecks, VfsCheck } from './vfs';
import { CommandLogEntry } from './terminalEngine';

export type TrayectoId = 1 | 2 | 3 | 4;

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

// ─── TRAYECTO I: Fundamentos, Navegación, Gestión de Archivos y Permisos ──

function trayecto1(): MissionLevel[] {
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
          mascotRest: '¡Felicidades! Has completado el Trayecto I. Tu usuario está autenticado y registrado.',
          mascotTip: '¿Quieres saber quién eres? "whoami" muestra tu nombre de usuario.',
          mascotSuccess: '🏆 ¡Trayecto I completado! Tu identidad está verificada. ¡Excelente trabajo, administrador!',
          expectedOutput: 'estudiante',
        },
      ],
    },
  ];
}

// ─── TRAYECTO II: Administración de Texto, Filtros, Tuberías y Empaquetado ──

function trayecto2(): MissionLevel[] {
  return [
    {
      id: 4, trayectoId: 2,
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
          mascotSuccess: '¡Archivos encontrados! "find" es el buscador más potente de Linux.',
          expectedOutput: '.conf',
        },
      ],
    },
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
          mascotSuccess: '🏆 ¡Trayecto II completado! Dominas filtros, pipes y compresión.',
          expectedOutput: 'K',
        },
      ],
    },
  ];
}

// ─── TRAYECTO III: Control de Procesos, Usuarios, Permisos de Grupo y Red ──

function trayecto3(): MissionLevel[] {
  return [
    {
      id: 7, trayectoId: 3,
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
      id: 8, trayectoId: 3,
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
          mascotSuccess: '¡Permisos 770! Solo dueño y grupo acceden. drwxrwx---.',
          expectedOutput: '',
        },
      ],
    },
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
          mascotSuccess: '🏆 ¡Trayecto III completado! Dominas procesos, usuarios y redes.',
          expectedOutput: 'LISTEN',
        },
      ],
    },
  ];
}

// ─── TRAYECTO IV: Automatización, Systemd y Seguridad ──

function trayecto4(): MissionLevel[] {
  return [
    {
      id: 10, trayectoId: 4,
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
      id: 11, trayectoId: 4,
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
      id: 12, trayectoId: 4,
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
          mascotRest: '¡Excelente trabajo Administrador! Has completado con éxito el Trayecto IV de la UPTA.',
          mascotTip: '¿Registro de acciones? "history" lista todos tus comandos.',
          mascotSuccess: '🏆 ¡Trayecto IV completado! Has alcanzado el nivel de Administrador Senior.',
          expectedOutput: '',
        },
      ],
    },
  ];
}

// ─── Composición de todos los trayectos ──────────────────

export function createDefaultTrayectos(): Trayecto[] {
  return [
    {
      id: 1, title: 'Fundamentos, Navegación y Permisos', color: '#3B82F6', icon: '🔵',
      levels: trayecto1(),
    },
    {
      id: 2, title: 'Filtros, Tuberías y Empaquetado', color: '#22C55E', icon: '🟢',
      levels: trayecto2(),
    },
    {
      id: 3, title: 'Procesos, Usuarios y Redes', color: '#EAB308', icon: '🟡',
      levels: trayecto3(),
    },
    {
      id: 4, title: 'Systemd, Scripting y Seguridad', color: '#EF4444', icon: '🔴',
      levels: trayecto4(),
    },
  ];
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
  return createDefaultTrayectos().flatMap((t) => t.levels);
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
): { stepCompleted: MissionStep | null; levels: MissionLevel[] } {
  const cleanInput = userInput.trim();
  let completedStep: MissionStep | null = null as MissionStep | null;

  for (const level of levels) {
    if (!level.unlocked) continue;
    for (const step of level.steps) {
      if (step.completed) continue;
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
        (l) => l.trayectoId === level.trayectoId && l.id === level.id + 1,
      );
      if (nextIdx >= 0) {
        levels[nextIdx].unlocked = true;
      }
      // Unlock next trayecto's first level if all levels in current trayecto done
      const allTrayectoDone = levels
        .filter((l) => l.trayectoId === level.trayectoId)
        .every((l) => l.completed);
      if (allTrayectoDone) {
        const nextTrayecto = level.trayectoId + 1;
        const firstOfNext = levels.find((l) => l.trayectoId === nextTrayecto);
        if (firstOfNext) {
          firstOfNext.unlocked = true;
        }
      }
    }
  }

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

// ═══════════════════════════════════════════════════════════
// 📜 CONTRATOS PROFESIONALES Y MISIÓN INTEGRADORA
// Catálogo de encargos (Contratos 1–6 + Misión) con validación
// automática sobre el VFS y el historial de comandos.
// ═══════════════════════════════════════════════════════════

export type ContractDifficulty = 'Básico' | 'Intermedio' | 'Avanzado';

export interface ContractStep {
  id: string;
  label: string;
  command: string;
  altCommands?: string[];
  description: string;
}

export interface CustomContractCheck {
  id: string;
  label: string;
  test: (vfs: VFSNode) => boolean;
}

export interface ContractDefinition {
  id: string;
  number: number;
  isMission?: boolean;
  title: string;
  client: string;
  role: string;
  difficulty: ContractDifficulty;
  commands: string[];
  briefing: string;
  mascotHint: string;
  successMessage: string;
  steps: ContractStep[];
  vfsChecks: VfsCheck[];
  customChecks?: CustomContractCheck[];
  /** Cada entrada es un grupo de variantes aceptadas; todas deben tener exitCode === 0 */
  historyChecks: string[][];
}

const SECRET_DB_SNIPPET = 'DB_PASS=Upta_2026_Segura!';

export const CONTRACT_1: ContractDefinition = {
  id: 'contrato-1', number: 1,
  title: 'Organización de Archivos para un Cliente',
  client: 'Estudio Contable Local',
  role: 'Soporte Técnico Jr.',
  difficulty: 'Básico',
  commands: ['mkdir', 'mv', 'cp', 'ls'],
  briefing: 'El cliente tiene sus documentos desordenados en su carpeta personal. Crea una carpeta llamada clientes_2026, mueve allí el archivo presupuesto.txt y genera una copia de respaldo llamada presupuesto_respaldo.txt.',
  mascotHint: 'Crea primero la carpeta con mkdir, mueve el archivo original con mv y duplícalo dentro de la nueva carpeta con cp.',
  successMessage: '¡Organización impecable! Carpeta clientes_2026 creada con el original y el respaldo.',
  steps: [
    { id: 'c1_s1', label: 'Crear carpeta', command: 'mkdir clientes_2026',
      altCommands: ['mkdir -p clientes_2026', 'mkdir /home/estudiante/clientes_2026', 'mkdir -p /home/estudiante/clientes_2026'],
      description: 'Crear la carpeta clientes_2026 en el home.' },
    { id: 'c1_s2', label: 'Mover presupuesto.txt', command: 'mv presupuesto.txt clientes_2026/',
      altCommands: ['mv presupuesto.txt clientes_2026', 'mv /home/estudiante/presupuesto.txt /home/estudiante/clientes_2026/', 'mv /home/estudiante/presupuesto.txt clientes_2026/'],
      description: 'Mover presupuesto.txt dentro de clientes_2026/.' },
    { id: 'c1_s3', label: 'Crear respaldo', command: 'cp clientes_2026/presupuesto.txt clientes_2026/presupuesto_respaldo.txt',
      altCommands: ['cp clientes_2026/presupuesto.txt /home/estudiante/clientes_2026/presupuesto_respaldo.txt'],
      description: 'Generar la copia presupuesto_respaldo.txt.' },
    { id: 'c1_s4', label: 'Verificar contenido', command: 'ls -la clientes_2026',
      altCommands: ['ls -la clientes_2026/', 'ls -l clientes_2026', 'ls clientes_2026'],
      description: 'Listar el contenido de la carpeta para confirmar.' },
  ],
  vfsChecks: [
    { type: 'exists', path: '/home/estudiante/clientes_2026/presupuesto.txt' },
    { type: 'exists', path: '/home/estudiante/clientes_2026/presupuesto_respaldo.txt' },
    { type: 'not_exists', path: '/home/estudiante/presupuesto.txt' },
  ],
  historyChecks: [],
};

export const CONTRACT_2: ContractDefinition = {
  id: 'contrato-2', number: 2,
  title: 'Recuperar la Contraseña de Acceso',
  client: 'Agencia Digital',
  role: 'Soporte Técnico Jr.',
  difficulty: 'Básico',
  commands: ['cd', 'ls', 'cat', 'cp'],
  briefing: 'El administrador anterior dejó la clave de acceso del servidor en un archivo oculto dentro de «configuracion», pero no recuerda el nombre exacto. Encuéntralo, lee su contenido y guarda una copia visible en tu carpeta personal llamada clave_recuperada.txt.',
  mascotHint: 'En Linux los archivos ocultos empiezan por un punto (.). Entra a la carpeta y usa ls -la para revelarlos.',
  successMessage: '¡Clave recuperada! clave_recuperada.txt contiene el .secreto_db original.',
  steps: [
    { id: 'c2_s1', label: 'Entrar a configuracion', command: 'cd configuracion',
      altCommands: ['cd /home/estudiante/configuracion', 'cd configuracion/', 'cd ~/configuracion'],
      description: 'Navegar dentro de la carpeta configuracion.' },
    { id: 'c2_s2', label: 'Listar ocultos', command: 'ls -la',
      altCommands: ['ls -la .', 'ls -l', 'ls -a', 'ls -la /home/estudiante/configuracion'],
      description: 'Revelar los archivos ocultos con -la.' },
    { id: 'c2_s3', label: 'Leer el secreto', command: 'cat .secreto_db',
      altCommands: ['cat /home/estudiante/configuracion/.secreto_db'],
      description: 'Leer el contenido del archivo oculto.' },
    { id: 'c2_s4', label: 'Copiar a clave_recuperada.txt', command: 'cp .secreto_db /home/estudiante/clave_recuperada.txt',
      altCommands: ['cp /home/estudiante/configuracion/.secreto_db /home/estudiante/clave_recuperada.txt', 'cp ./.secreto_db ~/clave_recuperada.txt', 'cp configuracion/.secreto_db /home/estudiante/clave_recuperada.txt'],
      description: 'Guardar una copia visible en el home.' },
  ],
  vfsChecks: [
    { type: 'exists', path: '/home/estudiante/clave_recuperada.txt' },
    { type: 'contains', path: '/home/estudiante/clave_recuperada.txt', expected: SECRET_DB_SNIPPET },
  ],
  historyChecks: [],
};

export const CONTRACT_3: ContractDefinition = {
  id: 'contrato-3', number: 3,
  title: 'Despliegue de una App Web en Producción',
  client: 'Startup Tech',
  role: 'Administrador de Sistemas Jr.',
  difficulty: 'Intermedio',
  commands: ['cd', 'chmod', './deploy.sh', 'grep'],
  briefing: 'Te contrataron para poner en marcha el script de despliegue deploy.sh ubicado en /var/www/app. Actualmente falla por falta de permisos de ejecución. Además, debe verificarse con grep que el archivo .env contiene la línea APP_ENV=production.',
  mascotHint: 'Usa chmod +x para darle permiso de ejecución al script, córrelo con ./deploy.sh y filtra .env con grep "APP_ENV=production".',
  successMessage: '¡Despliegue verificado! deploy.sh tiene permiso de ejecución y se ejecutó con código 0.',
  steps: [
    { id: 'c3_s1', label: 'Ir a /var/www/app', command: 'cd /var/www/app',
      altCommands: ['cd /var/www/app/'],
      description: 'Ubicarse en el directorio de la aplicación.' },
    { id: 'c3_s2', label: 'Dar permisos de ejecución', command: 'chmod +x deploy.sh',
      altCommands: ['chmod u+x deploy.sh', 'chmod 755 deploy.sh', 'chmod 750 deploy.sh', 'chmod a+x deploy.sh', 'chmod 744 deploy.sh'],
      description: 'Activar el bit de ejecución del script.' },
    { id: 'c3_s3', label: 'Ejecutar deploy.sh', command: './deploy.sh',
      altCommands: ['bash deploy.sh', 'sh deploy.sh', './deploy.sh '],
      description: 'Correr el script y verificar la salida.' },
    { id: 'c3_s4', label: 'Verificar .env', command: 'grep "APP_ENV=production" .env',
      altCommands: ["grep 'APP_ENV=production' .env", 'grep APP_ENV=production .env', 'grep APP_ENV .env', 'grep -n APP_ENV=production .env', 'grep "APP_ENV" .env'],
      description: 'Confirmar la línea APP_ENV=production.' },
  ],
  vfsChecks: [
    { type: 'perms', path: '/var/www/app/deploy.sh', expected: '+x' },
  ],
  historyChecks: [
    ['./deploy.sh', 'bash deploy.sh', 'sh deploy.sh'],
  ],
};

export const CONTRACT_4: ContractDefinition = {
  id: 'contrato-4', number: 4,
  title: 'Auditoría de Fallos en Servidor de Correo',
  client: 'Soporte Corporativo',
  role: 'Administrador de Sistemas Jr.',
  difficulty: 'Intermedio',
  commands: ['grep', '>', 'wc'],
  briefing: 'El servidor de correo presenta caídas intermitentes. Te pagaron por revisar /var/log/mail.log, extraer únicamente las líneas que contengan la palabra CRITICAL y guardarlas en un reporte llamado /home/estudiante/reporte_critico.txt.',
  mascotHint: 'Combina grep con el operador de redirección > para guardar todas las coincidencias directamente en el archivo de reporte.',
  successMessage: '¡Auditoría completa! reporte_critico.txt contiene exactamente las líneas CRITICAL.',
  steps: [
    { id: 'c4_s1', label: 'Extraer CRITICAL a reporte',
      command: 'grep "CRITICAL" /var/log/mail.log > /home/estudiante/reporte_critico.txt',
      altCommands: ["grep CRITICAL /var/log/mail.log > /home/estudiante/reporte_critico.txt", "grep 'CRITICAL' /var/log/mail.log > reporte_critico.txt", 'grep -i critical /var/log/mail.log > /home/estudiante/reporte_critico.txt'],
      description: 'Filtrar y redirigir las líneas CRITICAL.' },
    { id: 'c4_s2', label: 'Contar líneas del reporte', command: 'wc -l /home/estudiante/reporte_critico.txt',
      altCommands: ['wc -l reporte_critico.txt', 'wc -l /home/estudiante/reporte_critico.txt'],
      description: 'Verificar cuántas incidencias críticas hay.' },
  ],
  vfsChecks: [
    { type: 'exists', path: '/home/estudiante/reporte_critico.txt' },
  ],
  customChecks: [
    {
      id: 'c4_content',
      label: 'El reporte contiene exactamente las líneas CRITICAL de mail.log',
      test: (vfs: VFSNode): boolean => {
        const mail = findNode(vfs, '/var/log/mail.log');
        const report = findNode(vfs, '/home/estudiante/reporte_critico.txt');
        if (!mail || mail.type !== 'file' || !report || report.type !== 'file') return false;
        const expected = (mail.content || '').split('\n').filter((l) => l.includes('CRITICAL'));
        const actual = (report.content || '').split('\n').filter((l) => l.trim().length > 0);
        if (expected.length === 0 || actual.length !== expected.length) return false;
        return expected.every((line) => actual.includes(line));
      },
    },
  ],
  historyChecks: [],
};

export const CONTRACT_5: ContractDefinition = {
  id: 'contrato-5', number: 5,
  title: 'Fuga de Datos y Cierre de Accesos',
  client: 'Departamento de Finanzas',
  role: 'Especialista SysAdmin y Seguridad',
  difficulty: 'Avanzado',
  commands: ['chmod', 'tar'],
  briefing: '¡Emergencia de seguridad! Alguien dejó el archivo confidencial nomina_2026.csv con permisos abiertos (777) en /srv/compartido. Restringe sus permisos para que solo el propietario pueda leerlo y escribirlo (600) y empaquétalo en nomina_segura.tar.gz.',
  mascotHint: 'El permiso octal 600 equivale a rw-------. Luego usa tar -czvf para crear el paquete comprimido.',
  successMessage: '¡Cierre total! nomina_2026.csv blindada en modo 600 y empaquetada en nomina_segura.tar.gz.',
  steps: [
    { id: 'c5_s1', label: 'Ir a /srv/compartido', command: 'cd /srv/compartido',
      altCommands: ['cd /srv/compartido/'],
      description: 'Ubicarse en el recurso compartido.' },
    { id: 'c5_s2', label: 'Restringir a 600', command: 'chmod 600 nomina_2026.csv',
      altCommands: ['chmod u=rw,go= nomina_2026.csv'],
      description: 'Dejar solo lectura/escritura al propietario.' },
    { id: 'c5_s3', label: 'Empaquetar seguro', command: 'tar -czvf nomina_segura.tar.gz nomina_2026.csv',
      altCommands: ['tar -czf nomina_segura.tar.gz nomina_2026.csv', 'tar czvf nomina_segura.tar.gz nomina_2026.csv'],
      description: 'Crear el paquete nomina_segura.tar.gz.' },
  ],
  vfsChecks: [
    { type: 'perms', path: '/srv/compartido/nomina_2026.csv', expected: '600' },
    { type: 'exists', path: '/srv/compartido/nomina_segura.tar.gz' },
  ],
  historyChecks: [],
};

export const CONTRACT_6: ContractDefinition = {
  id: 'contrato-6', number: 6,
  title: 'Diagnóstico de Caída de Base de Datos',
  client: 'Plataforma E-Commerce',
  role: 'Especialista SysAdmin y Seguridad',
  difficulty: 'Avanzado',
  commands: ['systemctl', 'ss', 'tail'],
  briefing: 'El sistema de facturación no logra conectarse a MySQL. Verifica el estado del servicio mysql con systemctl status, comprueba si el puerto 3306 está escuchando conexiones y revisa las últimas 10 líneas de /var/log/mysql/error.log.',
  mascotHint: 'Consulta el servicio con systemctl status mysql, los puertos abiertos con ss -tulnp y el final del registro con tail -n 10.',
  successMessage: '¡Diagnóstico clínico! Servicio, puerto y log verificados con salida limpia.',
  steps: [
    { id: 'c6_s1', label: 'Estado de MySQL', command: 'systemctl status mysql',
      altCommands: ['systemctl status mysql.service'],
      description: 'Ver si el servicio está caído o activo.' },
    { id: 'c6_s2', label: 'Puerto 3306', command: 'ss -tulnp',
      altCommands: ['ss -tln', 'ss -tuln', 'ss -lntp', 'ss -ltnp', 'ss -tulpn'],
      description: 'Comprobar qué puertos escuchan conexiones.' },
    { id: 'c6_s3', label: 'Últimas líneas del error.log', command: 'tail -n 10 /var/log/mysql/error.log',
      altCommands: ['tail -10 /var/log/mysql/error.log', 'tail -n 10 /var/log/mysql/error.log'],
      description: 'Revisar los últimos errores registrados.' },
  ],
  vfsChecks: [],
  historyChecks: [
    ['systemctl status mysql', 'systemctl status mysql.service'],
    ['ss -tulnp', 'ss -tuln', 'ss -tln', 'ss -lntp', 'ss -ltnp', 'ss -tulpn'],
    ['tail -n 10 /var/log/mysql/error.log', 'tail -10 /var/log/mysql/error.log'],
  ],
};

export const MISSION_INTEGRADORA: ContractDefinition = {
  id: 'mision-integradora', number: 7, isMission: true,
  title: 'Auditoría de Seguridad, Red y Salud del Servidor',
  client: 'Consejo Directivo',
  role: 'Especialista SysAdmin · Auditoría Técnica',
  difficulty: 'Avanzado',
  commands: ['mkdir', 'getent', 'ip', 'ss', 'ps', 'journalctl', 'tar'],
  briefing: 'Deja lista la auditoría técnica del servidor antes del pase a producción: verifica permisos de acceso (grupo sudo vía getent), comprueba qué puertos escuchan (ip -br a y ss -tuln), captura los 5 procesos con mayor consumo de memoria (ps aux --sort=-%mem | head -n 6) y documenta los errores recientes del diario (journalctl -p err -n 15). Todo empaquetado en reporte_sysadmin.tar.gz.',
  mascotHint: 'Trabaja dentro de /tmp/auditoria_sys: primero el grupo sudo en usuarios_sudo.txt, luego la red en red_estado.txt, después la memoria en top_memoria.txt y los errores en errores_sistema.txt. Empaqueta todo al final con tar.',
  successMessage: '¡Auditoría de élite! reporte_sysadmin.tar.gz contiene los 4 informes verificados.',
  steps: [
    { id: 'mi_s1', label: 'Directorio + grupo sudo', command: 'mkdir -p /tmp/auditoria_sys && cd /tmp/auditoria_sys',
      altCommands: ['mkdir -p /tmp/auditoria_sys'],
      description: 'Crear /tmp/auditoria_sys y ubicarse en él.' },
    { id: 'mi_s2', label: 'Miembros del grupo sudo', command: 'getent group sudo > usuarios_sudo.txt',
      altCommands: ['getent group sudo > /tmp/auditoria_sys/usuarios_sudo.txt'],
      description: 'Guardar la lista del grupo sudo.' },
    { id: 'mi_s3', label: 'Estado de red', command: 'ip -br a > red_estado.txt && ss -tuln >> red_estado.txt',
      altCommands: ['ip -br a >> red_estado.txt', '{ ip -br a; echo "--- PUERTOS ---"; ss -tuln; } > red_estado.txt'],
      description: 'Registrar interfaces y puertos en escucha.' },
    { id: 'mi_s4', label: 'Procesos por memoria', command: 'ps aux --sort=-%mem | head -n 6 > top_memoria.txt',
      altCommands: ['ps aux --sort=-%mem | head -n 6 > /tmp/auditoria_sys/top_memoria.txt'],
      description: 'Capturar el top de memoria RAM.' },
    { id: 'mi_s5', label: 'Errores del diario', command: 'journalctl -p err -n 15 --no-pager > errores_sistema.txt',
      altCommands: ['journalctl -p err -n 15 > errores_sistema.txt', 'dmesg -T | tail -n 15 > errores_sistema.txt'],
      description: 'Guardar los últimos 15 errores del sistema.' },
    { id: 'mi_s6', label: 'Empaquetar auditoría', command: 'tar -czvf reporte_sysadmin.tar.gz usuarios_sudo.txt red_estado.txt top_memoria.txt errores_sistema.txt',
      altCommands: ['tar -czf reporte_sysadmin.tar.gz usuarios_sudo.txt red_estado.txt top_memoria.txt errores_sistema.txt'],
      description: 'Empaquetar los 4 informes en un solo .tar.gz.' },
  ],
  vfsChecks: [
    { type: 'exists', path: '/tmp/auditoria_sys' },
    { type: 'exists', path: '/tmp/auditoria_sys/usuarios_sudo.txt' },
    { type: 'contains', path: '/tmp/auditoria_sys/usuarios_sudo.txt', expected: 'sudo' },
    { type: 'exists', path: '/tmp/auditoria_sys/red_estado.txt' },
    { type: 'contains', path: '/tmp/auditoria_sys/red_estado.txt', expected: 'eth0' },
    { type: 'exists', path: '/tmp/auditoria_sys/top_memoria.txt' },
    { type: 'contains', path: '/tmp/auditoria_sys/top_memoria.txt', expected: '%MEM' },
    { type: 'exists', path: '/tmp/auditoria_sys/errores_sistema.txt' },
    { type: 'exists', path: '/tmp/auditoria_sys/reporte_sysadmin.tar.gz' },
  ],
  customChecks: [
    {
      id: 'mi_errores_no_vacios',
      label: 'errores_sistema.txt contiene al menos un error del diario',
      test: (vfs: VFSNode): boolean => {
        const node = findNode(vfs, '/tmp/auditoria_sys/errores_sistema.txt');
        if (!node || node.type !== 'file') return false;
        return (node.content || '').split('\n').some((l) => l.trim().length > 0);
      },
    },
  ],
  historyChecks: [],
};

/** Todos los encargos del simulador (Contratos 1–6 + Misión Integradora) */
export const ALL_PRACTICAS: ContractDefinition[] = [
  CONTRACT_1, CONTRACT_2, CONTRACT_3, CONTRACT_4, CONTRACT_5, CONTRACT_6, MISSION_INTEGRADORA,
];

/** Normaliza un comando para comparación tolerante (espacios + minúsculas) */
export function normalizeCommand(input: string): string {
  return input.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface ContractStepResult extends ContractStep {
  done: boolean;
}

export interface ContractCheckResult {
  label: string;
  passed: boolean;
}

export interface ContractEvaluation {
  def: ContractDefinition;
  steps: ContractStepResult[];
  checks: ContractCheckResult[];
  /** true cuando TODAS las validaciones pasan → contrato completado */
  completed: boolean;
}

function matchesCommand(executed: string, variants: string[]): boolean {
  const norm = normalizeCommand(executed);
  return variants.some((v) => normalizeCommand(v) === norm);
}

/**
 * Evalúa un contrato/misión contra el estado actual del VFS y la
 * bitácora de comandos (con códigos de salida reales del parser).
 */
export function evaluateContract(
  def: ContractDefinition,
  vfs: VFSNode,
  commandLog: CommandLogEntry[],
): ContractEvaluation {
  const steps: ContractStepResult[] = def.steps.map((step) => ({
    ...step,
    done: commandLog.some((entry) =>
      entry.exitCode === 0 && matchesCommand(entry.command, [step.command, ...(step.altCommands || [])]),
    ),
  }));

  const checks: ContractCheckResult[] = [];

  for (const chk of def.vfsChecks) {
    checks.push({
      label: vfsCheckLabel(chk),
      passed: validateVfsChecks(vfs, [chk]),
    });
  }
  for (const custom of def.customChecks ?? []) {
    let passed = false;
    try {
      passed = custom.test(vfs);
    } catch {
      passed = false;
    }
    checks.push({ label: custom.label, passed });
  }
  for (const variants of def.historyChecks) {
    checks.push({
      label: `Historial OK (exitCode 0): ${variants[0]}`,
      passed: commandLog.some((entry) => entry.exitCode === 0 && matchesCommand(entry.command, variants)),
    });
  }

  const completed = checks.every((c) => c.passed);
  return { def, steps, checks, completed };
}

function vfsCheckLabel(chk: VfsCheck): string {
  switch (chk.type) {
    case 'exists': return `Existe ${chk.path}`;
    case 'not_exists': return `No existe ${chk.path}`;
    case 'perms': return `Permisos ${chk.expected ?? '?'} en ${chk.path}`;
    case 'contains': return `${chk.path} contiene «${chk.expected ?? ''}»`;
    case 'owner': return `Propietario ${chk.expected ?? ''} en ${chk.path}`;
    case 'acl': return `ACL ${chk.expected ?? ''} en ${chk.path}`;
    default: return chk.path;
  }
}

/** Primer paso pendiente del contrato (para «Cargar Contrato» en el simulador) */
export function firstPendingStep(evaluation: ContractEvaluation): ContractStep | null {
  return evaluation.steps.find((s) => !s.done) ?? evaluation.steps[0] ?? null;
}

// ─── Persistencia local de contratos por estudiante ────

export interface ContractProgress {
  completedIds: string[];
  completedAt: Record<string, string>;
}

function contractKey(email: string): string {
  return `upta_contracts_v1_${email.trim().toLowerCase()}`;
}

export function loadContractProgress(email: string | null | undefined): ContractProgress {
  const empty: ContractProgress = { completedIds: [], completedAt: {} };
  if (!email) return empty;
  try {
    const raw = localStorage.getItem(contractKey(email));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ContractProgress>;
    const ids = Array.isArray(parsed.completedIds) ? parsed.completedIds.filter((i): i is string => typeof i === 'string') : [];
    return { completedIds: ids, completedAt: parsed.completedAt && typeof parsed.completedAt === 'object' ? parsed.completedAt : {} };
  } catch {
    return empty;
  }
}

export function saveContractProgress(email: string, progress: ContractProgress): void {
  try {
    localStorage.setItem(contractKey(email), JSON.stringify(progress));
  } catch { /* ignore quota */ }
}

export function resetContractProgress(email: string): ContractProgress {
  const fresh: ContractProgress = { completedIds: [], completedAt: {} };
  saveContractProgress(email, fresh);
  return fresh;
}

/** Marca contratos como completados; devuelve los recién completados */
export function markContractsCompleted(
  email: string,
  evaluations: ContractEvaluation[],
): { progress: ContractProgress; newlyCompleted: ContractDefinition[] } {
  const current = loadContractProgress(email);
  const newlyCompleted: ContractDefinition[] = [];
  const completedSet = new Set(current.completedIds);
  const completedAt = { ...current.completedAt };

  for (const evaluation of evaluations) {
    if (!evaluation.completed) continue;
    if (completedSet.has(evaluation.def.id)) continue;
    completedSet.add(evaluation.def.id);
    completedAt[evaluation.def.id] = new Date().toISOString();
    newlyCompleted.push(evaluation.def);
  }

  const progress: ContractProgress = { completedIds: [...completedSet], completedAt };
  if (newlyCompleted.length > 0) saveContractProgress(email, progress);
  return { progress, newlyCompleted };
}

export interface DifficultySummary {
  total: number;
  completed: number;
  percent: number;
}

export interface ContractSummary {
  total: number;
  completed: number;
  percent: number;
  missionCompleted: boolean;
  byDifficulty: Record<ContractDifficulty, DifficultySummary>;
}

export function summarizeContracts(progress: ContractProgress): ContractSummary {
  const byDifficulty: Record<ContractDifficulty, DifficultySummary> = {
    'Básico': { total: 0, completed: 0, percent: 0 },
    'Intermedio': { total: 0, completed: 0, percent: 0 },
    'Avanzado': { total: 0, completed: 0, percent: 0 },
  };
  let completed = 0;
  for (const def of ALL_PRACTICAS) {
    const bucket = byDifficulty[def.difficulty];
    bucket.total += 1;
    if (progress.completedIds.includes(def.id)) {
      bucket.completed += 1;
      completed += 1;
    }
  }
  for (const key of Object.keys(byDifficulty) as ContractDifficulty[]) {
    const b = byDifficulty[key];
    b.percent = b.total === 0 ? 0 : Math.round((b.completed / b.total) * 100);
  }
  const total = ALL_PRACTICAS.length;
  return {
    total,
    completed,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
    missionCompleted: progress.completedIds.includes(MISSION_INTEGRADORA.id),
    byDifficulty,
  };
}
