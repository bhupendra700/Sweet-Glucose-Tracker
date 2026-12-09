import pg from 'pg';

export function createPool(connectionString) {
  if (!connectionString) {
    throw new Error('Set DATABASE_URL before starting the server.');
  }

  return new pg.Pool({ connectionString });
}
