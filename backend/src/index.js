import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { createConsoleMailer } from './mailer/index.js';
import { createPgRepositories } from './repositories/pg.js';
import { runDeletionWorker } from './services/deletionWorker.js';
import { runNotificationPurgeWorker } from './services/notificationWorker.js';

/**
 * Process entry point: wire PostgreSQL repositories, start the HTTP server,
 * and run the periodic account-deletion worker.
 */
const config = loadConfig();

// The dev account is intended for maintenance; enabling it in production is
// risky, so surface it loudly at startup.
if (config.env === 'production' && config.devAccount.enabled) {
  console.warn('[server] WARNING: the synthetic dev account is enabled in production.');
}

if (!config.databaseUrl) {
  console.error('DATABASE_URL is required to start the server.');
  process.exit(1);
}

const pool = createPool(config);
const repos = createPgRepositories(pool);
const mailer = createConsoleMailer();
const { app } = createApp({ config, repos, mailer });

const server = app.listen(config.port, () => {
  console.log(`[server] listening on port ${config.port}`);
});

// Permanently delete accounts whose scheduled deletion time has passed. Errors
// are logged and retried on the next tick; a failed run does not stop serving.
const workerIntervalMs = Math.max(10, config.deletion.workerIntervalSeconds) * 1000;
const workerTimer = setInterval(() => {
  runDeletionWorker({ pool })
    .then((processed) => {
      if (processed > 0) console.log(`[deletion-worker] processed ${processed} account(s)`);
    })
    .catch((error) => console.error('[deletion-worker]', error));
}, workerIntervalMs);
// Do not keep the process alive solely for the timer.
if (typeof workerTimer.unref === 'function') workerTimer.unref();

// Permanently remove soft-deleted notifications past the retention period.
const notificationWorkerIntervalMs =
  Math.max(10, config.notifications.purgeIntervalSeconds) * 1000;
const notificationWorkerTimer = setInterval(() => {
  runNotificationPurgeWorker({
    pool,
    retentionDays: config.notifications.retentionDays,
  })
    .then((processed) => {
      if (processed > 0) {
        console.log(`[notification-worker] purged ${processed} notification(s)`);
      }
    })
    .catch((error) => console.error('[notification-worker]', error));
}, notificationWorkerIntervalMs);
if (typeof notificationWorkerTimer.unref === 'function') notificationWorkerTimer.unref();

// Graceful shutdown: stop accepting requests, then drain the pool.
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] received ${signal}, shutting down`);
  clearInterval(workerTimer);
  clearInterval(notificationWorkerTimer);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
