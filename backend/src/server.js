import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { ensureAdmin } from './services/users/ensureAdmin.js';
import { startScheduler } from './jobs/scheduler.js';

async function main() {
  await connectDb();
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) await ensureAdmin();
  else logger.warn('ADMIN_EMAIL / ADMIN_PASSWORD are empty: the fixed admin account is not enforced.');
  const app = createApp();
  let stopScheduler = null;
  const server = app.listen(env.PORT, () => {
    // No host given to listen(): it accepts connections on every network interface, not only localhost.
    logger.info(`API listening on port ${env.PORT} (all interfaces) → ${env.appBaseUrl}`);
    if (!env.TEAMS_2FA_WEBHOOK_URL) logger.warn('TEAMS_2FA_WEBHOOK_URL is empty: 2FA codes are printed to this console (development only).');
    if (!env.allowedEmailDomains.length) logger.warn('ALLOWED_EMAIL_DOMAINS is empty: any email domain can register.');
    // One process does everything: web app, REST API and the job scheduler (spec 11.2: exactly one scheduler).
    if (env.SCHEDULER_ENABLED) stopScheduler = startScheduler();
    else logger.warn('SCHEDULER_ENABLED=false: notifications, weekly digest and year close will not run in this process.');
  });

  const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down`);
    stopScheduler?.();
    server.close(async () => {
      await disconnectDb(); // also sends what is still queued for the Data-Hub
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.fatal({ err }, 'API failed to start');
  process.exit(1);
});
