/**
 * Repository implementations.
 *
 * Both implementations expose the same interface so the auth service can run
 * against PostgreSQL in production and in-memory maps in unit tests.
 */
export { createPgRepositories } from './pg.js';
export { createMemoryRepositories } from './memory.js';
