// ============================================================
// 📁 VFS ENGINE — Virtual File System en memoria
// Archivos completos para los 4 Trayectos, Contratos 1–6 y
// Misión Integradora («Auditoría de Seguridad, Red y Salud»)
// ============================================================

export interface VFSNode {
  type: 'file' | 'directory';
  name: string;
  permissions: string;
  owner: string;
  group: string;
  size: number;
  content?: string;
  children?: Map<string, VFSNode>;
  modified: Date;
  /** ACL POSIX extendidas (ej. 'u:auditor:r--', 'g:soporte:rx') */
  acl?: Record<string, string>;
  /**
   * true cuando el nodo fue creado o modificado por el estudiante.
   * El Explorador VFS solo muestra estos nodos (empieza vacío).
   */
  userCreated?: boolean;
}

export interface VFSState {
  root: VFSNode;
  cwd: string;
}

export interface VfsCheck {
  type: 'exists' | 'not_exists' | 'perms' | 'contains' | 'owner' | 'acl';
  path: string;
  expected?: string;
}

function ensureDir(parent: VFSNode, name: string, owner = 'root', group = 'root', permissions = 'drwxr-xr-x'): VFSNode {
  if (!parent.children) parent.children = new Map();
  let dir = parent.children.get(name);
  if (!dir) {
    dir = {
      type: 'directory',
      name,
      permissions,
      owner,
      group,
      size: 4096,
      children: new Map(),
      modified: new Date(),
    };
    parent.children.set(name, dir);
  }
  return dir;
}

export function buildBaseVFS(): VFSNode {
  const now = new Date();

  const root: VFSNode = {
    type: 'directory', name: '/', permissions: 'drwxr-xr-x',
    owner: 'root', group: 'root', size: 4096, children: new Map(), modified: now,
  };

  // ─── Standard Linux directories ─────────────────────
  const dirs: Record<string, { owner: string; group: string }> = {
    bin:  { owner: 'root', group: 'root' },
    boot: { owner: 'root', group: 'root' },
    dev:  { owner: 'root', group: 'root' },
    etc:  { owner: 'root', group: 'root' },
    home: { owner: 'root', group: 'root' },
    lib:  { owner: 'root', group: 'root' },
    media:{ owner: 'root', group: 'root' },
    mnt:  { owner: 'root', group: 'root' },
    opt:  { owner: 'root', group: 'root' },
    proc: { owner: 'root', group: 'root' },
    root: { owner: 'root', group: 'root' },
    run:  { owner: 'root', group: 'root' },
    sbin: { owner: 'root', group: 'root' },
    srv:  { owner: 'root', group: 'root' },
    sys:  { owner: 'root', group: 'root' },
    tmp:  { owner: 'root', group: 'root' },
    usr:  { owner: 'root', group: 'root' },
    var:  { owner: 'root', group: 'root' },
  };

  for (const [name, meta] of Object.entries(dirs)) {
    root.children!.set(name, {
      type: 'directory', name, permissions: 'drwxr-xr-x',
      owner: meta.owner, group: meta.group, size: 4096,
      children: new Map(), modified: now,
    });
  }

  // ─── /home/estudiante ──────────────────────────────
  const homeDir = root.children!.get('home')!;
  const estudianteDir: VFSNode = {
    type: 'directory', name: 'estudiante', permissions: 'drwxr-xr-x',
    owner: 'estudiante', group: 'estudiante', size: 4096,
    children: new Map(), modified: now,
  };
  homeDir.children!.set('estudiante', estudianteDir);

  const subdirs = ['documentos', 'practicas', 'proyectos', 'descargas', 'musica', 'imagenes'];
  for (const sub of subdirs) {
    estudianteDir.children!.set(sub, {
      type: 'directory', name: sub, permissions: 'drwxr-xr-x',
      owner: 'estudiante', group: 'estudiante', size: 4096,
      children: new Map(), modified: now,
    });
  }

  // ─── /home/estudiante/documentos ──────────────────
  const docsDir = estudianteDir.children!.get('documentos')!;
  const docsFiles: { name: string; content: string; perms: string; size?: number }[] = [
    {
      name: 'bienvenido.txt',
      content: '🐧 ¡Bienvenido al UPTA Terminal Lab!\n\n' +
        'Este es un simulador educativo de Linux para la comunidad UPTA.\n' +
        'Practica comandos libremente — nada afecta a tu equipo real.\n\n' +
        'Comandos disponibles: pwd, ls, cd, cat, mkdir, whoami, clear, help\n' +
        'Escribe "help" en cualquier momento para ver la lista completa.\n\n' +
        '— Tu mascota guía',
      perms: '-rw-r--r--',
    },
    {
      name: 'tarea.sh',
      content: '#!/bin/bash\n# Practica de comandos Linux\n# UPTA - Terminal Lab\n\necho "¡Hola desde el VFS!"\necho "Directorio actual: $(pwd)"\necho "Fecha: $(date)"\nls -la\n',
      perms: '-rwxr-xr-x',
    },
    {
      name: 'notas_upta.txt',
      content: '📚 NOTAS DE ESTUDIO — Linux Fundamentals\n\n' +
        'FHS: Filesystem Hierarchy Standard\n' +
        '/    → Raíz del sistema\n' +
        '/home → Directorios de usuarios\n' +
        '/etc  → Archivos de configuración\n' +
        '/var  → Datos variables (logs)\n' +
        '/tmp  → Archivos temporales\n\n' +
        'Permisos: r=lectura w=escritura x=ejecución\n' +
        'Formato: rwx para owner, group, others',
      perms: '-rw-r--r--',
    },
    {
      name: 'reporte.txt',
      content: 'Sistema Operativo Linux UPTA\n\nEste es el reporte de trabajo del módulo 1.\nFecha: ' + now.toLocaleDateString('es-VE') + '\nAutor: estudiante\nEstado: En progreso',
      perms: '-rw-r--r--',
    },
    {
      name: 'diario.txt',
      content: generateDiarioContent(),
      perms: '-rw-r--r--',
    },
  ];

  for (const f of docsFiles) {
    docsDir.children!.set(f.name, {
      type: 'file', name: f.name, permissions: f.perms,
      owner: 'estudiante', group: 'estudiante',
      size: f.size || f.content.length, content: f.content, modified: now,
    });
  }

  // ─── /home/estudiante/practicas ────────────────────
  const practDir = estudianteDir.children!.get('practicas')!;
  practDir.children!.set('LEEME.txt', {
    type: 'file', name: 'LEEME.txt', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'estudiante', size: 56,
    content: 'Directorio de prácticas.\nColoca aquí tus ejercicios de terminal.',
    modified: now,
  });

  // ─── /home/estudiante/config (Trayecto II) ─────────
  const configDir = ensureDir(estudianteDir, 'config', 'estudiante', 'estudiante');
  configDir.children!.set('red.conf', {
    type: 'file', name: 'red.conf', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'estudiante', size: 120,
    content: '# Configuración de red UPTA\nHOSTNAME=servidor-upta\nIP=192.168.1.50\nGATEWAY=192.168.1.1\nDNS=8.8.8.8',
    modified: now,
  });
  configDir.children!.set('app.conf', {
    type: 'file', name: 'app.conf', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'estudiante', size: 85,
    content: '# Configuración de aplicación\nAPP_NAME=UPTA Terminal Lab\nVERSION=2.0\nDEBUG=false\nLOG_LEVEL=INFO',
    modified: now,
  });

  // ─── /home/estudiante/presupuesto.txt (Contrato 1) ────
  const presupuestoTxt = [
    '# PRESUPUESTO INFRAESTRUCTURA UPTA 2026',
    'PARTIDA_01 | Servidores Rack | 4500 USD | APROBADO',
    'PARTIDA_02 | Licencias OpenSource | 0 USD | APROBADO',
    'PARTIDA_03 | Enlace Fibra Óptica | 1200 USD | PENDIENTE',
    'PARTIDA_04 | Respaldo NAS 20TB | 1850 USD | APROBADO',
    'TOTAL_ESTIMADO: 7550 USD',
  ].join('\n');
  estudianteDir.children!.set('presupuesto.txt', {
    type: 'file', name: 'presupuesto.txt', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'estudiante', size: presupuestoTxt.length,
    content: presupuestoTxt, modified: now,
  });

  // ─── /home/estudiante/configuracion/.secreto_db (Contrato 1) ──
  const configuracionDir = ensureDir(estudianteDir, 'configuracion', 'estudiante', 'estudiante');
  const secretoDb = [
    '# Credenciales internas Base de Datos UPTA',
    'DB_ENGINE=postgresql',
    'DB_HOST=10.0.0.15',
    'DB_PORT=5432',
    'DB_NAME=upta_prod',
    'DB_USER=auditor_db',
    'DB_PASS=Upta_2026_Segura!',
  ].join('\n');
  configuracionDir.children!.set('.secreto_db', {
    type: 'file', name: '.secreto_db', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'estudiante', size: secretoDb.length,
    content: secretoDb, modified: now,
  });

  // ─── /home/estudiante/usuarios.txt (Trayecto II) ───
  estudianteDir.children!.set('usuarios.txt', {
    type: 'file', name: 'usuarios.txt', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'estudiante', size: 280,
    content: 'carlos\nmaria\nestudiante\nana\npedro\nlucia\nestudiante\nmateo\nsofia\ncarlos\nvalentina\nmateo\ndiego\ncamila\nandres\nisabella\nmateo\nestudiante\ndiego\npablo\n',
    modified: now,
  });

  // ─── /home/estudiante/auditoria.sh (Trayecto IV) ──
  estudianteDir.children!.set('auditoria.sh', {
    type: 'file', name: 'auditoria.sh', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'estudiante', size: 0,
    content: '', modified: now,
  });

  // ─── /var/www/app (Contrato 2) ─────────────────────
  const varDir = root.children!.get('var')!;
  const wwwDir = ensureDir(varDir, 'www', 'www-data', 'www-data');
  const appDir = ensureDir(wwwDir, 'app', 'estudiante', 'www-data');
  const deploySh = [
    '#!/bin/bash',
    '# Script de despliegue automático UPTA Web',
    'echo "Iniciando despliegue en /var/www/app..."',
    'echo "Verificando variables de entorno..."',
    'echo "Despliegue completado con éxito."',
  ].join('\n');
  appDir.children!.set('deploy.sh', {
    type: 'file', name: 'deploy.sh', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'www-data', size: deploySh.length,
    content: deploySh, modified: now,
  });
  const envFile = [
    'APP_ENV=production',
    'APP_KEY=base64:uP7aS3cR3tK3y2026==',
    'DB_CONNECTION=pgsql',
    'DB_HOST=10.0.0.15',
    'API_TOKEN=upta_live_98f7a1c2',
  ].join('\n');
  appDir.children!.set('.env', {
    type: 'file', name: '.env', permissions: '-rw-r--r--',
    owner: 'estudiante', group: 'www-data', size: envFile.length,
    content: envFile, modified: now,
  });

  // ─── /srv/compartido/nomina_2026.csv (Contrato 4) ─
  const srvDir = root.children!.get('srv')!;
  const compartidoDir = ensureDir(srvDir, 'compartido', 'estudiante', 'estudiante', 'drwxrwxr-x');
  const nominaCsv = [
    'id,nombre,departamento,cargo,salario,estado',
    '101,Ana Rodriguez,Redes,Ingeniera Senior,1850,activo',
    '102,Carlos Mendez,Sistemas,Administrador Linux,2100,activo',
    '103,Sofia Perez,Seguridad,Analista SOC,1950,activo',
    '104,Mateo Silva,Soporte,Tecnico N1,950,activo',
    '105,Valentina Diaz,Redes,Especialista Fibra,1700,activo',
    '106,Diego Torres,BaseDatos,DBA PostgreSQL,2300,activo',
    '107,Lucia Gomez,Sistemas,DevOps Junior,1450,activo',
    '108,Andres Castro,Seguridad,Auditor Forense,2200,activo',
    '109,Camila Rojas,Soporte,Tecnico N2,1150,inactivo',
    '110,Pablo Navarro,BaseDatos,Analista Datos,1600,activo',
  ].join('\n');
  compartidoDir.children!.set('nomina_2026.csv', {
    type: 'file', name: 'nomina_2026.csv', permissions: '-rwxrwxrwx',
    owner: 'estudiante', group: 'estudiante', size: nominaCsv.length,
    content: nominaCsv, modified: now,
  });

  // ─── /var/log (Trayectos + Contratos 3, 6 & Misión Integradora) ──
  const varLogDir = ensureDir(varDir, 'log');
  ensureDir(varDir, 'backups');

  // sys_events.log (Trayecto II)
  varLogDir.children!.set('sys_events.log', {
    type: 'file', name: 'sys_events.log', permissions: '-rw-r-----',
    owner: 'root', group: 'root', size: 4096,
    content: generateSysEventsLog(),
    modified: now,
  });

  // auth.log (Trayecto IV)
  varLogDir.children!.set('auth.log', {
    type: 'file', name: 'auth.log', permissions: '-rw-r-----',
    owner: 'root', group: 'root', size: 3072,
    content: generateAuthLog(),
    modified: now,
  });

  // mail.log (Contrato 3 — contiene líneas CRITICAL)
  const mailLog = generateMailLog();
  varLogDir.children!.set('mail.log', {
    type: 'file', name: 'mail.log', permissions: '-rw-r-----',
    owner: 'root', group: 'adm', size: mailLog.length,
    content: mailLog,
    modified: now,
  });

  // /var/log/mysql/error.log (Contrato 6)
  const mysqlLogDir = ensureDir(varLogDir, 'mysql', 'mysql', 'adm');
  const mysqlErrLog = generateMysqlErrorLog();
  mysqlLogDir.children!.set('error.log', {
    type: 'file', name: 'error.log', permissions: '-rw-r-----',
    owner: 'mysql', group: 'adm', size: mysqlErrLog.length,
    content: mysqlErrLog,
    modified: now,
  });

  // /var/log/syslog (Misión Integradora)
  const syslogTxt = [
    'Dec  4 07:45:01 upta-terminal systemd[1]: Started Daily apt download activities.',
    'Dec  4 08:00:12 upta-terminal kernel: [    0.000000] Linux version 5.15.0-lab (gcc 11.4.0)',
    'Dec  4 08:12:44 upta-terminal sshd[512]: Server listening on 0.0.0.0 port 22.',
    'Dec  4 09:10:03 upta-terminal postfix/qmgr[910]: warning: queue file size limit exceeded',
    'Dec  4 09:22:18 upta-terminal kernel: [ 4912.110] Out of memory: Killed process 4099 (java) total-vm:1843200kB',
    'Dec  4 10:05:31 upta-terminal systemd[1]: mysql.service: Main process exited, code=exited, status=1/FAILURE',
  ].join('\n');
  varLogDir.children!.set('syslog', {
    type: 'file', name: 'syslog', permissions: '-rw-r-----',
    owner: 'root', group: 'adm', size: syslogTxt.length,
    content: syslogTxt, modified: now,
  });

  // ─── /tmp ─────────────────────────────────────────
  const tmpDir = root.children!.get('tmp')!;

  tmpDir.children!.set('respaldos', {
    type: 'directory', name: 'respaldos', permissions: 'drwxrwxrwt',
    owner: 'root', group: 'root', size: 4096,
    children: new Map(), modified: now,
  });

  const malwareDir: VFSNode = {
    type: 'directory', name: 'malware_temp', permissions: 'drwxr-xr-x',
    owner: 'root', group: 'root', size: 4096,
    children: new Map(), modified: new Date(now.getTime() - 86400000),
  };
  malwareDir.children!.set('payload.exe', {
    type: 'file', name: 'payload.exe', permissions: '-rwxr-xr-x',
    owner: 'root', group: 'root', size: 666,
    content: '[MALWARE DETECTED - QUARANTINE PENDING]',
    modified: new Date(now.getTime() - 86400000),
  });
  malwareDir.children!.set('keylog.dat', {
    type: 'file', name: 'keylog.dat', permissions: '-rw-r--r--',
    owner: 'root', group: 'root', size: 2048,
    content: '[INTERCEPTED DATA - FORENSIC EVIDENCE]',
    modified: new Date(now.getTime() - 86400000),
  });
  tmpDir.children!.set('malware_temp', malwareDir);

  // ─── /etc (configs, usuarios, sudoers, hosts) ─────
  const etcDir = root.children!.get('etc')!;
  etcDir.children!.set('hostname', {
    type: 'file', name: 'hostname', permissions: '-rw-r--r--',
    owner: 'root', group: 'root', size: 17,
    content: 'upta-terminal-lab',
    modified: now,
  });
  etcDir.children!.set('hosts', {
    type: 'file', name: 'hosts', permissions: '-rw-r--r--',
    owner: 'root', group: 'root', size: 140,
    content: '127.0.0.1\tlocalhost\n192.168.1.50\tupta-terminal-lab\n10.0.0.15\tdb-upta.local\n192.168.1.10\tmail.upta.edu.ve',
    modified: now,
  });
  etcDir.children!.set('passwd', {
    type: 'file', name: 'passwd', permissions: '-rw-r--r--',
    owner: 'root', group: 'root', size: 512,
    content: [
      'root:x:0:0:root:/root:/bin/bash',
      'estudiante:x:1000:1000:Estudiante UPTA:/home/estudiante:/bin/bash',
      'docente_upta:x:1001:1001:Docente UPTA:/home/docente_upta:/bin/bash',
      'mysql:x:27:27:MySQL Server:/var/lib/mysql:/usr/sbin/nologin',
      'www-data:x:33:33:www-data:/var/www:/usr/sbin/nologin',
    ].join('\n'),
    modified: now,
  });
  etcDir.children!.set('group', {
    type: 'file', name: 'group', permissions: '-rw-r--r--',
    owner: 'root', group: 'root', size: 180,
    content: [
      'root:x:0:',
      'sudo:x:27:estudiante',
      'www-data:x:33:estudiante',
      'adm:x:4:estudiante',
      'estudiante:x:1000:',
      'auditoria:x:1005:estudiante',
    ].join('\n'),
    modified: now,
  });
  etcDir.children!.set('sudoers', {
    type: 'file', name: 'sudoers', permissions: '-r--r-----',
    owner: 'root', group: 'root', size: 240,
    content: [
      '# /etc/sudoers — Política de privilegios UPTA',
      'Defaults\tenv_reset',
      'Defaults\tmail_badpass',
      'root\tALL=(ALL:ALL) ALL',
      '%sudo\tALL=(ALL:ALL) ALL',
      'estudiante\tALL=(ALL) NOPASSWD: /usr/bin/systemctl status *, /usr/bin/journalctl',
    ].join('\n'),
    modified: now,
  });
  etcDir.children!.set('nginx', {
    type: 'directory', name: 'nginx', permissions: 'drwxr-xr-x',
    owner: 'root', group: 'root', size: 4096,
    children: new Map(), modified: now,
  });
  etcDir.children!.get('nginx')!.children!.set('nginx.conf', {
    type: 'file', name: 'nginx.conf', permissions: '-rw-r--r--',
    owner: 'root', group: 'root', size: 256,
    content: 'worker_processes 1;\nevents { worker_connections 1024; }\nhttp { server { listen 80; server_name upta.edu.ve; } }',
    modified: now,
  });

  // /usr/bin básicos para whereis / which
  const usrDir = root.children!.get('usr')!;
  const usrBinDir = ensureDir(usrDir, 'bin');
  for (const binName of ['bash', 'grep', 'awk', 'sed', 'curl', 'dig', 'ss', 'systemctl', 'journalctl']) {
    usrBinDir.children!.set(binName, {
      type: 'file', name: binName, permissions: '-rwxr-xr-x',
      owner: 'root', group: 'root', size: 49152,
      content: `[ELF executable: /usr/bin/${binName}]`, modified: now,
    });
  }

  return root;
}

// ─── Generadores de contenido ──────────────────────────

function generateDiarioContent(): string {
  const lines = [
    'Log entry 1: [2026-01-10 08:00:01] Sistema iniciado correctamente.',
    'Log entry 2: [2026-01-10 08:00:03] Servicio de red eth0 activo — 192.168.1.50',
    'Log entry 3: [2026-01-10 08:00:05] Montaje de /home completado.',
    'Log entry 4: [2026-01-10 08:00:07] Demonio SSH iniciado en puerto 22.',
    'Log entry 5: [2026-01-10 08:00:10] Servidor Nginx en escucha puerto 80.',
    'Log entry 6: [2026-01-10 09:15:22] Usuario estudiante inició sesión.',
    'Log entry 7: [2026-01-10 09:30:45] Proceso python (PID 4092) consumo CPU elevado.',
    'Log entry 8: [2026-01-10 10:00:00] Copia de seguridad automática ejecutada.',
    'Log entry 9: [2026-01-10 10:05:12] Actualización de paquetes pendiente.',
    'Log entry 10: [2026-01-10 11:20:33] Conexión SSH desde 192.168.1.100 aceptada.',
    'Log entry 11: [2026-01-10 12:00:00] Rotación de logs completada.',
    'Log entry 12: [2026-01-10 13:45:10] Almacenamiento al 72% de capacidad.',
    'Log entry 13: [2026-01-10 14:30:00] Auditoría de seguridad ejecutada.',
    'Log entry 14: [2026-01-10 15:00:00] Estadísticas: 847 paquetes procesados.',
    'Log entry 15: [2026-01-10 16:00:00] Fin del día operacional.',
  ];
  return lines.join('\n');
}

function generateSysEventsLog(): string {
  // 14 WARNING + 7 ERROR + 9 INFO (el currículo espera `wc -l` = 14)
  const lines: string[] = [];
  const levels = [
    'INFO', 'WARNING', 'ERROR', 'INFO', 'WARNING', 'INFO', 'ERROR', 'WARNING', 'INFO', 'WARNING',
    'INFO', 'ERROR', 'WARNING', 'INFO', 'WARNING', 'INFO', 'ERROR', 'WARNING', 'INFO', 'WARNING',
    'WARNING', 'ERROR', 'WARNING', 'WARNING', 'WARNING', 'ERROR', 'WARNING', 'INFO', 'WARNING', 'ERROR',
  ];
  const msgs: Record<string, string[]> = {
    INFO: [
      'Network interface eth0 is up',
      'Scheduled backup completed',
      'Service nginx restarted',
      'User login from 192.168.1.100',
      'Firewall rule updated',
      'DNS resolution working',
      'Package cache updated',
      'Cron job executed',
      'Log rotation completed',
      'System health check passed',
    ],
    WARNING: [
      'High CPU usage detected on PID 4092',
      'Disk usage at 85% capacity',
      'Memory pressure detected',
      'Slow response from gateway 192.168.1.1',
      'Certificate expires in 30 days',
      'Unusual login pattern detected',
      'Rate limit approaching threshold',
      'Temporary file cleanup pending',
    ],
    ERROR: [
      'Connection refused on port 443',
      'Authentication failure for user admin',
      'Segmentation fault in process 4092',
      'Filesystem corruption detected on /dev/sda1',
      'Kernel panic - not syncing',
      'Service nginx failed to start',
      'Permission denied: /etc/shadow',
    ],
  };

  for (let i = 0; i < 30; i++) {
    const level = levels[i];
    const pool = msgs[level];
    const msg = pool[i % pool.length];
    const h = String(8 + Math.floor(i / 3)).padStart(2, '0');
    const m = String((i * 7) % 60).padStart(2, '0');
    lines.push(`[${level}] 2026-01-${String(10 + Math.floor(i / 6)).padStart(2, '0')} ${h}:${m}:00 ${msg}`);
  }
  return lines.join('\n');
}

function generateAuthLog(): string {
  const lines: string[] = [
    'Jan 10 08:00:01 upta-terminal sshd[1234]: Accepted password for estudiante from 192.168.1.50 port 52341',
    'Jan 10 09:12:33 upta-terminal sshd[1234]: FAILED LOGIN FROM 203.45.67.89 for root',
    'Jan 10 09:12:34 upta-terminal sshd[1234]: FAILED LOGIN FROM 203.45.67.89 for root',
    'Jan 10 09:12:35 upta-terminal sshd[1234]: FAILED LOGIN FROM 203.45.67.89 for root',
    'Jan 10 10:45:12 upta-terminal sshd[1234]: FAILED LOGIN FROM 185.22.33.44 for admin',
    'Jan 10 10:45:13 upta-terminal sshd[1234]: FAILED LOGIN FROM 185.22.33.44 for admin',
    'Jan 10 11:00:00 upta-terminal sudo: estudiante : TTY=pts/0 ; COMMAND=/usr/bin/apt update',
    'Jan 10 12:30:22 upta-terminal sshd[1234]: FAILED LOGIN FROM 91.121.44.37 for root',
    'Jan 10 12:30:23 upta-terminal sshd[1234]: FAILED LOGIN FROM 91.121.44.37 for root',
    'Jan 10 13:00:00 upta-terminal sudo: estudiante : TTY=pts/0 ; COMMAND=/usr/bin/systemctl restart nginx',
    'Jan 10 14:15:44 upta-terminal sshd[1234]: FAILED LOGIN FROM 45.33.32.156 for test',
    'Jan 10 14:15:45 upta-terminal sshd[1234]: FAILED LOGIN FROM 45.33.32.156 for test',
    'Jan 10 15:00:00 upta-terminal sshd[1234]: Accepted publickey for estudiante from 192.168.1.50 port 52800',
    'Jan 10 16:22:11 upta-terminal sshd[1234]: FAILED LOGIN FROM 77.88.99.11 for guest',
    'Jan 10 16:22:12 upta-terminal sshd[1234]: FAILED LOGIN FROM 77.88.99.11 for guest',
    'Jan 10 17:05:33 upta-terminal sshd[1234]: FAILED LOGIN FROM 103.21.44.55 for root',
    'Jan 10 17:05:34 upta-terminal sshd[1234]: FAILED LOGIN FROM 103.21.44.55 for root',
    'Jan 10 17:05:35 upta-terminal sshd[1234]: FAILED LOGIN FROM 103.21.44.55 for root',
    'Jan 10 18:00:00 upta-terminal sshd[1234]: Accepted password for estudiante from 192.168.1.50 port 53100',
    'Jan 10 19:45:12 upta-terminal sshd[1234]: FAILED LOGIN FROM 58.69.42.17 for admin',
  ];
  return lines.join('\n');
}

function generateMailLog(): string {
  return [
    'Dec  4 08:01:10 upta-mail postfix/qmgr[912]: INFO: queue manager started',
    'Dec  4 08:14:22 upta-mail postfix/smtp[941]: INFO: to=<docente@upta.edu.ve>, status=sent (250 2.0.0 Ok)',
    'Dec  4 08:30:05 upta-mail postfix/smtpd[955]: WARNING: hostname mail-relay-unknown.net does not resolve to address 185.44.12.9',
    'Dec  4 08:45:19 upta-mail postfix/smtp[961]: CRITICAL: TLS handshake failed with mx.upta.edu.ve (certificate expired)',
    'Dec  4 09:02:11 upta-mail postfix/qmgr[912]: INFO: 4B2F1A0034: from=<sistema@upta.edu.ve>, size=1840',
    'Dec  4 09:17:44 upta-mail dovecot[980]: CRITICAL: auth-worker timeout connecting to LDAP backend 10.0.0.15:389',
    'Dec  4 09:28:50 upta-mail postfix/smtp[990]: WARNING: connect to alt1.mail.upta.edu.ve[192.168.1.12]:25: Connection timed out',
    'Dec  4 09:41:02 upta-mail postfix/smtpd[1002]: CRITICAL: SASL authentication brute-force detected from 203.0.113.77',
    'Dec  4 10:05:15 upta-mail postfix/cleanup[1015]: INFO: message-id=<20261204100515@upta.edu.ve>',
    'Dec  4 10:19:38 upta-mail postfix/local[1024]: CRITICAL: cannot open mailbox /var/mail/root: Permission denied',
    'Dec  4 10:33:00 upta-mail postfix/smtp[1039]: INFO: to=<estudiante@upta.edu.ve>, status=sent (250 2.0.0 Ok)',
    'Dec  4 10:48:12 upta-mail dovecot[980]: CRITICAL: disk quota exceeded for mailbox backup@upta.edu.ve',
  ].join('\n');
}

function generateMysqlErrorLog(): string {
  return [
    '2026-12-04T08:00:02.114201Z 0 [Note] mysqld (mysqld 8.0.36-0ubuntu0.22.04.1) starting as process 1420 ...',
    '2026-12-04T08:00:02.845120Z 0 [Note] InnoDB: Buffer pool(s) load completed at 261204  8:00:02',
    '2026-12-04T08:00:03.001912Z 0 [Note] Server socket created on IP: 127.0.0.1, port: 3306.',
    '2026-12-04T09:15:11.450112Z 4 [Warning] Access denied for user \'backup\'@\'192.168.1.99\' (using password: YES)',
    '2026-12-04T09:40:28.991204Z 0 [ERROR] [MY-012681] [InnoDB] Cannot allocate memory for the buffer pool (requested 2048MB)',
    '2026-12-04T09:40:29.012441Z 0 [ERROR] [MY-010119] [Server] Aborting mysqld due to InnoDB initialization failure',
    '2026-12-04T10:05:30.551200Z 0 [ERROR] [MY-010020] [Server] Data Dictionary initialization failed; check /var/lib/mysql/ibdata1',
    '2026-12-04T10:05:31.004123Z 0 [Note] mysqld: Shutdown complete (port 3306 offline).',
  ].join('\n');
}

// ─── PATH RESOLUTION ──────────────────────────────────

export function resolvePath(
  root: VFSNode,
  cwd: string,
  rawPath: string,
): { node: VFSNode | null; fullPath: string } {
  if (!rawPath || rawPath === '') return { node: findNode(root, cwd), fullPath: cwd };
  if (rawPath === '/') return { node: root, fullPath: '/' };

  let segments: string[];

  if (rawPath.startsWith('/')) {
    segments = rawPath.split('/').filter(Boolean);
  } else if (rawPath.startsWith('~')) {
    const home = '/home/estudiante';
    const rest = rawPath.slice(1);
    segments = [...home.split('/').filter(Boolean), ...rest.split('/').filter(Boolean)];
  } else {
    const cwdClean = cwd === '/' ? '' : cwd;
    segments = [...cwdClean.split('/').filter(Boolean), ...rawPath.split('/').filter(Boolean)];
  }

  const resolved: string[] = [];
  for (const seg of segments) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') {
      resolved.pop();
      continue;
    }
    resolved.push(seg);
  }

  const fullPath = '/' + resolved.join('/');

  let current: VFSNode | undefined = root;
  for (const seg of resolved) {
    if (!current.children) return { node: null, fullPath };
    current = current.children.get(seg);
    if (!current) return { node: null, fullPath };
  }

  return { node: current || null, fullPath };
}

export function findNode(root: VFSNode, path: string): VFSNode | null {
  if (path === '/' || path === '') return root;
  if (path.startsWith('~')) {
    return findNode(root, '/home/estudiante' + path.slice(1));
  }
  const segments = path.split('/').filter(Boolean);
  let current: VFSNode | undefined = root;
  for (const seg of segments) {
    if (!current.children) return null;
    current = current.children.get(seg);
    if (!current) return null;
  }
  return current || null;
}

export function listDirectory(node: VFSNode): string[] {
  if (!node.children) return [];
  const entries: string[] = [];
  for (const [name, child] of node.children) {
    const prefix = child.type === 'directory' ? 'd' : '-';
    const permStr = child.permissions;
    const ownerStr = child.owner.padEnd(10);
    const groupStr = child.group.padEnd(10);
    const sizeStr = String(child.size).padStart(8);
    const colorName = child.type === 'directory'
      ? `\x1b[1;34m${name}/\x1b[0m`
      : child.permissions.includes('x')
        ? `\x1b[1;32m${name}\x1b[0m`
        : name;
    entries.push(`${prefix}${permStr.slice(1)}  ${ownerStr} ${groupStr} ${sizeStr} ${colorName}`);
  }
  entries.sort((a, b) => {
    const aDir = a.startsWith('d') ? 0 : 1;
    const bDir = b.startsWith('d') ? 0 : 1;
    if (aDir !== bDir) return aDir - bDir;
    return a.localeCompare(b);
  });
  return entries;
}

// ─── VALIDACIÓN DE ESTADO DEL VFS ─────────────────────

export function permissionsToOctal(perms: string): string {
  const slice = perms.length >= 10 ? perms.slice(1, 10) : perms.slice(0, 9);
  const triplets = [slice.slice(0, 3), slice.slice(3, 6), slice.slice(6, 9)];
  return triplets
    .map((t) => {
      let val = 0;
      if (t[0] === 'r') val += 4;
      if (t[1] === 'w') val += 2;
      if (t[2] === 'x') val += 1;
      return String(val);
    })
    .join('');
}

export function validateVfsChecks(root: VFSNode, checks: VfsCheck[]): boolean {
  for (const chk of checks) {
    const node = findNode(root, chk.path);
    switch (chk.type) {
      case 'exists':
        if (!node) return false;
        break;
      case 'not_exists':
        if (node) return false;
        break;
      case 'perms':
        if (!node) return false;
        if (chk.expected === '+x') {
          if (!node.permissions.includes('x')) return false;
        } else if (chk.expected && permissionsToOctal(node.permissions) !== chk.expected && node.permissions !== chk.expected) {
          return false;
        }
        break;
      case 'contains':
        if (!node || node.type !== 'file') return false;
        if (chk.expected && !(node.content || '').includes(chk.expected)) return false;
        break;
      case 'owner':
        if (!node) return false;
        if (chk.expected) {
          const [u, g] = chk.expected.split(':');
          if (u && node.owner !== u) return false;
          if (g && node.group !== g) return false;
        }
        break;
      case 'acl':
        if (!node || !node.acl) return false;
        if (chk.expected) {
          const entries = Object.entries(node.acl).map(([k, v]) => `${k}:${v}`);
          if (!entries.some((e) => e.includes(chk.expected!))) return false;
        }
        break;
    }
  }
  return true;
}
