// Current frontend code + fresh demo data + the app on port 3048. Two-factor codes are read from its console (server.log).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../backend', import.meta.url));
const dist = fileURLToPath(new URL('../test-results/.dist', import.meta.url));
const env = {
  ...process.env,
  PORT: '3048',
  FRONTEND_DIST: dist,
  APP_BASE_URL: 'http://localhost:3048',
  LOCAL_STORAGE_PATH: './tests/.storage/e2e', // demo mode adds "-demo"
  LOCAL_DB_PATH: '',
  DATAHUB_URL: '',
  SCHEDULER_ENABLED: 'false',
  NOTIFICATIONS_DRY_RUN: 'true',
  TEAMS_2FA_WEBHOOK_URL: '',
  TEAMS_NOTIFY_WEBHOOK_URL: '',
  ADMIN_EMAIL: '',
  ADMIN_USERNAME: '',
  ADMIN_PASSWORD: '',
};
fs.rmSync(`${cwd}/tests/.storage/e2e-demo`, { recursive: true, force: true });
const frontend = fileURLToPath(new URL('..', import.meta.url));
for (const [args, options] of [
  [['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir'], { cwd: frontend }],
  [['scripts/seed.js', '--demo'], { cwd, env }],
]) {
  const step = spawnSync(process.execPath, args, { ...options, encoding: 'utf8' });
  if (step.status !== 0) {
    console.error(step.stdout, step.stderr);
    process.exit(1);
  }
}
const log = fs.createWriteStream(`${cwd}/tests/.storage/e2e-demo/server.log`);
const app = spawn(process.execPath, ['src/server.js', '--demo'], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
app.stdout.pipe(log);
app.stderr.pipe(log);
app.on('exit', (code) => process.exit(code ?? 1));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.kill());
