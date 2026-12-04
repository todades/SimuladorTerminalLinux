# DEPLOY RENDER — SUBIR ESTOS 11 ARCHIVOS

Repo: todades/SimuladorTerminalLinux  ·  Rama: main
Servicio: SimuladorTerminalLinux (Static Site)
Build Command: npm install && npm run build   ·   Publish Directory: dist

## Por qué falló
Render 12:51 PM (commit f77f66f):
  ContractsPanel.tsx (11:55): 'loadContractProgress' is not exported by
  'src/engine/progressEngine.ts'

→ Las vistas (SimulatorView/MascotCompanion) y los paneles llegaron bien,
  pero los motores del repo están DESACTUALIZADOS.

## Subir (sobreescribir TODO, estado garantizado y verificado)
1. GitHub → todades/SimuladorTerminalLinux → rama main
2. Botón «Add file» → «Upload files»
3. Arrastra la carpeta src (COMPLETA desde este paquete) O archivo por archivo
   conservando la ruta (src/engine/…, src/components/…, src/utils/…)
   O arrastra carpeta entera (el navegador acepta carpetas; se suben con su ruta)
4. Commit directo a main → Render re-deploya automáticamente
   (o Render → Manual Deploy → Clear build cache & deploy)

## Checklist de archivos
- [x] src/components/CensoPanel.tsx        (NUEVO)
- [x] src/components/ContractsPanel.tsx    (NUEVO)
- [x] src/components/SimulatorView.tsx     (riel: Mision/Censo/Contratos)
- [x] src/components/MascotCompanion.tsx   (voz mascota + toggle)
- [x] src/engine/mascotEngine.ts           (CENSO_PRACTICO, filtros)
- [x] src/engine/progressEngine.ts         (CONTRATOS 1-6 + Misión + evaluateContract)
- [x] src/engine/terminalEngine.ts         (exitCode real, pipelines, 120+ comandos)
- [x] src/engine/vfs.ts                    (preloads + validateVfsChecks)
- [x] src/utils/soundSynth.ts              (API de voz: speakMascotMessage...)
- [x] vite.config.ts                       (build singlefile)
- [x] .gitignore                           (node_modules/ y dist/ fuera del repo)

## Verificación post-deploy en Render (log esperado)
  ✓ 56 modules transformed.
  ✓ built in ~2.5s
  dist/index.html ~679 kB
Sin errores «is not exported by».

## Smoke test en la app (producción)
1. Iniciar sesión → pestaña «📜 Contratos» en el simulador
2. Contrato #4 → ejecutar:
   grep "CRITICAL" /var/log/mail.log > /home/estudiante/reporte_critico.txt
   wc -l /home/estudiante/reporte_critico.txt
   → badge «✅ CUMPLIDO»
3. Misión Integradora → secuencia getent/ip/ss/ps/journalctl/tar
   → badge «👑 CUMPLIDO» + mascota celebra
