# Programa General de Auditorías

Web app de Calidad — ZF El Salto que reemplaza el calendario anual en Excel y los recordatorios manuales.
Especificación: `Programa_General_Auditorias_SPEC.md` (no versionado).

| | |
|---|---|
| Frontend | React 19 + Vite 8 + Tailwind 4, TanStack Query, react-hook-form + zod, recharts (`frontend/`, puerto **5190**) |
| Backend | Node 22.13+ / Express 5, zod, pino, exceljs, pdfkit (`backend/`, puerto **3045**, base `/api/v1`) |
| Tareas programadas | Dentro del mismo proceso del API (un solo proceso, un solo puerto): recordatorios, escalaciones, resumen semanal, cierre de año. `SCHEDULER_ENABLED=false` las apaga |
| Datos | **Data-Hub** de la planta (auditorías y su historial) + un archivo **SQLite** local (cuentas, configuración, notificaciones). Ver [Data-Hub](#data-hub) |
| Notificaciones | **Solo Microsoft Teams** (flujos de Workflows), con copia por correo opcional enviada por el mismo flujo |

## Funcionalidad (fases 1–4)

- **Acceso:** login propio, auto-registro (dominios de `ALLOWED_EMAIL_DOMAINS`, entran como Consulta), **2FA por Teams** en cada inicio de sesión, recuperación de contraseña con código por Teams.
- **Programa:** catálogo de auditorías, fechas programadas, matriz anual con los colores del Excel, KPI con **N/A** (no 0 %) cuando nada es exigible.
- **Ciclo de cada fecha:** registrar realizada con evidencia → validar/rechazar → reprogramar (solicitud/aprobación o directa) → cancelar / no realizada / reabrir.
- **Notificaciones (Teams):** recordatorios D-14/7/3/1, «vence hoy», aviso diario de vencida, escalación N1 (jefe) D+3, N2 (supervisores) D+7, N3 (gerente de planta) D+15, avisos por eventos (validación, reprogramación, reasignación), resumen semanal los lunes. Sin envíos en fines de semana ni días no laborables. Idempotente: nunca se envía lo mismo dos veces el mismo día.
- **Reportes:** cumplimiento por mes, tipo, cliente, grupo y responsable; exportación a **Excel** (mismo formato que el archivo actual) y **PDF** A3.
- **Administración:** usuarios y roles, grupos, días no laborables, importación del Excel, **cambio de año**, reglas de notificación, bitácora de notificaciones (con reintento), bitácora de cambios (la app nunca la modifica), configuración.

## Puesta en marcha (desarrollo)

```bash
# Backend
cd backend
cp .env.example .env        # ajusta DATAHUB_URL, JWT_SECRET (≥32 caracteres), ALLOWED_EMAIL_DOMAINS
npm install
npm run create-admin        # opcional: el API ya crea/repara el administrador fijo de .env al arrancar
npm run seed:demo           # opcional: datos de demostración (no usa el Data-Hub)
npm run dev                 # API + tareas programadas → http://localhost:3045/api/v1/health

# Frontend (otra terminal)
cd frontend
cp .env.example .env
npm install
npm run dev                 # http://localhost:5190  (proxy /api → 3045)
```

### Administrador fijo
`ADMIN_EMAIL`, `ADMIN_NAME` y `ADMIN_PASSWORD` en `.env` definen la cuenta de administrador, que el API **crea o repara en cada arranque**: roles Administrador + Responsable, supervisor de calidad, activa y con esa contraseña. Si alguien cambia la contraseña desde la app, vuelve a `ADMIN_PASSWORD` al reiniciar el API y las sesiones abiertas se cierran.
`ADMIN_EMAIL` es el correo real de la cuenta: ahí llegan sus códigos de Teams y sus avisos. `ADMIN_USERNAME` (por ejemplo `admin@zf.com`) es solo el **nombre de usuario para iniciar sesión** en esa misma cuenta; no es otro usuario y nadie puede registrarlo.
Para otros administradores, con el API detenido: `npm run create-admin -- --email x@zf.com --name "Nombre" --password "Clave-2026-ok"`.

En desarrollo, sin URLs de Teams: el código de 2FA se imprime en la consola del API y las notificaciones quedan **simuladas** (`NOTIFICATIONS_DRY_RUN=true`), visibles en *Administración → Notificaciones enviadas*.

Ejecutar un trabajo manualmente, **con el API detenido** (por ejemplo, para probar con una fecha fija; se ejecuta aunque ya haya corrido ese día, y los avisos ya enviados no se repiten):
```bash
npm run job:daily  -- --date 2026-10-05
npm run job:digest
npm run job:year-close -- 2025
```

## Los dos flujos de Teams (sin TI)

Ambos se crean desde **Teams → Workflows (Flujos de trabajo)** con el disparador **«When a Teams webhook request is received»**. No requiere licencia premium ni aprobación de TI; el flujo se ejecuta con tu cuenta (mejor: una cuenta compartida de Calidad, para que no dependa de una persona). La URL que genera el disparador va en `.env`; inventa un token largo para `*_API_TOKEN` (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`).

En cada flujo, el primer paso después del disparador es una **Condición**: `triggerOutputs()?['headers']?['x-api-key']` es igual a tu token. Si no lo es, termina el flujo (Terminate). Trata la URL del disparador como secreto.

### Flujo 1 — Códigos de verificación (2FA) → `TEAMS_2FA_WEBHOOK_URL`

```json
{ "email": "nombre.apellido@zf.com", "name": "Nombre Apellido", "code": "483920",
  "purpose": "LOGIN", "expiresInMinutes": 5, "appName": "Programa General de Auditorías" }
```
`purpose` puede ser `LOGIN` o `PASSWORD_RESET`. Acción: **Post message in a chat or channel** → *Post as:* Flow bot, *Post in:* Chat with Flow bot, *Recipient:* `email`, mensaje: «Tu código para {appName} es **{code}**. Vence en {expiresInMinutes} minutos.»

### Flujo 2 — Notificaciones → `TEAMS_NOTIFY_WEBHOOK_URL`

La aplicación arma el mensaje completo (tarjeta adaptativa en español con botón «Ver auditoría»); el flujo solo lo entrega:

```json
{
  "type": "REMINDER | DUE_TODAY | OVERDUE | ESCALATION | VALIDATION_REQUEST | VALIDATION_RESULT | RESCHEDULE_REQUEST | RESCHEDULE_RESULT | REASSIGNED | DIGEST | TEST",
  "level": 0,
  "recipient": { "email": "…", "name": "…" },
  "postToChat": true,
  "postToChannel": false,
  "sendEmail": false,
  "subject": "[Programa de Auditorías] Recordatorio: CQI-15 … — vence 30/09/2026",
  "summary": "…",
  "link": "https://…/occurrences/…",
  "card": { "type": "AdaptiveCard", "version": "1.4", "…": "…" },
  "email": { "to": ["…"], "cc": ["…"], "subject": "…", "html": "…", "text": "…" }
}
```

Pasos del flujo (después de la condición del token):
1. **Si `postToChat` = true** → *Post card in a chat or channel*: Flow bot, Chat with Flow bot, Recipient `recipient.email`, Adaptive Card = `card`.
2. **Si `postToChannel` = true** → *Post card in a chat or channel*: Flow bot, **Channel**, elige el equipo y canal de Calidad, Adaptive Card = `card`.
3. **Si `sendEmail` = true** (opcional) → *Office 365 Outlook – Send an email (V2)*: To = `join(email.to, ';')`, CC = `join(email.cc, ';')`, Subject = `email.subject`, Body = `email.html` (Is HTML = Yes). El correo sale de la cuenta dueña del flujo.

Prueba: *Administración → Configuración → «Enviarme un mensaje»*. Con el flujo listo, pon `NOTIFICATIONS_DRY_RUN=false` y reinicia el API.

### Copia por correo (opcional)
Llega solo si se cumplen las tres: **Configuración → «Permitir copia por correo»**, la **regla** incluye «copia por correo», y el **usuario** lo activa en *Mi perfil*. Las escalaciones por correo incluyen en copia al responsable, su jefe y, en N3, a los supervisores.

## Producción

```bash
cd frontend && npm ci && npm run build      # genera frontend/dist; audit-api lo sirve junto con /api en el mismo puerto (3045)
cd ../backend && npm ci --omit=dev && cd ..
pm2 start ecosystem.config.mjs && pm2 save && pm2 startup     # desde la raíz: un solo proceso (audit-api: app web + API + tareas programadas), una sola instancia; la app queda en http://<servidor>:3045
```
Si venías de la versión con dos procesos, ejecuta una vez `pm2 delete audit-worker` y luego `pm2 save`.
En producción el API no arranca sin `TEAMS_2FA_WEBHOOK_URL`. `GET /api/v1/health` informa `worker: degraded` (estado de las tareas programadas) si el envío diario no corre en 26 h.

## Data-Hub

Los datos de auditorías viven en el Data-Hub de la planta, categoría **Auditoria**, aplicación **Audits Schedule** (`audits_schedule`), en colecciones MongoDB con llave `id`:
`people` (solo id y nombre), `audit_definitions`, `audit_occurrences`, `groups`, `non_working_days`, `evidence` (lista de archivos, sin los archivos) y `change_log`.
Fechas de calendario `AAAA-MM-DD`; momentos `AAAA-MM-DD HH:MM:SS` en hora de México.

**El Data-Hub no tiene contraseña:** cualquiera en la red puede leer y cambiar esas colecciones, y la app mostrará el cambio. Por eso se quedan en este servidor, en `backend/storage/app.db`: correos, roles, contraseñas, códigos 2FA, configuración, reglas y bitácora de notificaciones, historial de cuentas y configuración, ubicación y huella (SHA-256) de las evidencias, vistas previas de importación, preguntas de OTTO y la cola de envíos.

- **Leer:** la app carga las colecciones al arrancar y cada 30 s (`DATAHUB_REFRESH_SECONDS`) trae lo que cambió. Un documento que no cumple el formato se ignora y se conserva la última versión buena.
- **Guardar:** cada cambio se guarda primero en la cola local y se envía de inmediato.
- **Si el Data-Hub no responde:** la app sigue con lo último que cargó y reintenta sola. Si además se reinicia la app, el acceso funciona pero las auditorías responden 503 hasta que vuelva la conexión.
- **Estado:** `GET /api/v1/health` → `dataHub`: `status`, `pending` (por enviar) y `rejected` (rechazados; el motivo queda en el log).
- **Una sola copia de la app:** `app.db` solo acepta un proceso; una segunda copia o un script se niega a arrancar.
- **Respaldo:** detén la app y copia la carpeta `backend/storage/` completa (`app.db` + evidencias). Debe estar en disco local, no en carpeta de red.

Código: `backend/src/data/` (`dataHub.js` es el único módulo que llama al Data-Hub; `hubSync.js` maneja la cola y la actualización). Los modelos de `backend/src/models/` con `hub: '…'` van al Data-Hub; los demás son locales.
`npm run migrate:datahub` movió los datos desde la base MongoDB anterior (sin `--send` solo muestra).

## Pruebas

**Cómo funciona la app por rol:** [docs/APP_WORKFLOW_BY_ROLE.md](docs/APP_WORKFLOW_BY_ROLE.md).

**Pruebas manuales por rol:** `npm run seed:demo` + `npm run dev:demo` levantan una base de demostración separada (`backend/storage-demo/app.db`, sin Data-Hub) con usuarios de todos los roles y auditorías en todos los estados. Lista de verificación completa en [docs/GUIA_DE_PRUEBAS.md](docs/GUIA_DE_PRUEBAS.md).

**Pruebas automáticas:**
```bash
cd backend  && npm test     # 211 pruebas: reglas, KPI, parser, flujos HTTP, seguridad, integridad, tareas, exportaciones, Data-Hub (simulado)
cd backend  && npm run test:coverage   # lo mismo, con el porcentaje de código probado
cd backend  && npm run check:datahub   # conexión con el Data-Hub REAL, solo lectura (con `-- --write` crea, revisa y borra un registro por colección)
cd frontend && npm test     # 45 pruebas: componentes y todas las páginas con datos simulados
cd frontend && npm run test:e2e        # 25 pruebas en Chrome: compila y levanta su propia copia con datos de demostración (puerto 3048)
```
- Las pruebas nunca usan el Data-Hub real ni `app.db`. La prueba con el Excel real corre si existe `~/Downloads/Programa General de Auditorías.xlsx` (o `PROGRAM_XLSX`).
- En Windows ejecuta las pruebas desde una terminal cuya ruta empiece con `C:\` en mayúscula (con `c:\` Vitest carga módulos duplicados y todo falla con `reading 'config'`).

## Diferencias respecto a la especificación
- Sin SSO de Microsoft ni Microsoft Graph: login propio + registro + 2FA por Teams; todas las notificaciones por flujos de Teams; el correo es una copia opcional enviada por el flujo. Sin sincronización con Entra ID: el jefe directo se asigna en *Usuarios*.
- La URL del flujo vive en `.env` (no cifrada en la base de datos).
- Carpetas `backend/` y `frontend/`; nombres de variables de entorno propios.
- En el Excel real, las filas #3–#13 están en la celda combinada de CSR y se importan como CSR (el apéndice A las lista como Sistema de Calidad); se pueden corregir en la vista previa.
- Febrero 2026: #9 (CQI-15) está en amarillo, así que el cumplimiento **a tiempo** de febrero es 80 % y el **total** 100 % (el Excel mostraba 100 %).
- Si el día de vencimiento cae en día no laborable, el aviso «vence hoy» se envía el día hábil anterior y sustituye al recordatorio de ese día.
