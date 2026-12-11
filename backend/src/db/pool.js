import pg from 'pg';

const { Pool } = pg;

/** Create the shared PostgreSQL connection pool used by the repositories. */
export function createPool(config) {
  return new Pool({
    connectionString: config.databaseUrl,
    max: 10,
  });
}
