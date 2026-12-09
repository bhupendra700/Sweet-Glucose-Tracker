import { readFile } from 'node:fs/promises';
import { createPool } from '../src/db.js';

const pool = createPool(process.env.DATABASE_URL);

try {
  const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await pool.query(schema);
  console.log('Database tables are ready.');
} finally {
  await pool.end();
}
