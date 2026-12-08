// PM2, from the project root:  pm2 start ecosystem.config.mjs && pm2 save
// Build the frontend first (cd frontend && npm run build).
//
// ONE process, ONE port (PORT in backend/.env, 3045): web app (frontend/dist) + REST API + job scheduler
// (daily notifications, weekly digest, year close).
//
// Keep exactly ONE instance (spec 11.2): the scheduler runs inside this process, so more instances would
// mean more schedulers. Jobs are protected by a MongoDB lock, but do not scale this app; if you ever need
// more API copies, start them with SCHEDULER_ENABLED=false.
//
// Upgrading from the old two-process setup: run `pm2 delete audit-worker` once, then start this file.
//
// PM2 reads the named `apps` export (it does not unwrap `export default`).
// exec_mode 'fork' is explicit: with `instances` set and no exec_mode, PM2 silently uses cluster mode.
import path from 'node:path';

const backend = path.join(import.meta.dirname, 'backend');

export const apps = [
  {
    name: 'AuditsSchedule_App',
    cwd: backend,
    script: 'src/server.js',
    exec_mode: 'fork',
    instances: 1,
    env: { NODE_ENV: 'production' },
    max_memory_restart: '600M', // headroom for Excel/PDF exports, imports and the scheduled jobs
    time: true,
  },
];
