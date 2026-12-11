/**
 * Create the first admin account.
 *
 * Admin accounts can normally only be created by an existing admin. This
 * script bootstraps the very first one and refuses to run once an admin exists.
 *
 * Usage (PowerShell):
 *   $env:ADMIN_EMAIL='admin@example.com'
 *   $env:ADMIN_PASSWORD='a-long-password'
 *   $env:ADMIN_USERNAME='admin'   # optional
 *   npm run bootstrap:admin
 */
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db/pool.js';
import { createPgRepositories } from '../src/repositories/pg.js';
import { createAdminService } from '../src/services/adminService.js';

const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
const username = process.env.ADMIN_USERNAME || undefined;

if (!email || !password) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables.');
  process.exit(1);
}

const config = loadConfig();
if (!config.databaseUrl) {
  console.error('DATABASE_URL is required to bootstrap an admin.');
  process.exit(1);
}

const pool = createPool(config);
const repos = createPgRepositories(pool);
const admin = createAdminService({ config, repos });

try {
  const existing = await repos.users.list({ accountType: 'admin', limit: 1 });
  if (existing.length > 0) {
    console.error('An admin account already exists; bootstrap is not needed.');
    process.exitCode = 1;
  } else {
    const user = await admin.createAdmin({ email, password, username });
    console.log(`Created first admin ${user.username} (${user.email}).`);
  }
} catch (error) {
  console.error('[bootstrap-admin] failed:', error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
