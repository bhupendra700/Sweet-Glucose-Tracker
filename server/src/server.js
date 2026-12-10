import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createPool } from './db.js';

const pool = createPool(process.env.DATABASE_URL);
const port = Number(process.env.PORT ?? 3000);

await pool.query('SELECT 1');

createApp(pool, {
  timeZone: process.env.APP_TIME_ZONE,
  secureCookies: process.env.NODE_ENV === 'production',
  clientDirectory: fileURLToPath(new URL('../../client/dist/', import.meta.url)),
}).listen(port, () => {
  console.log(`Sweety API listening on port ${port}`);
});
