import bcrypt from 'bcrypt';
import { dateInZone } from '../src/dates.js';
import { createPool } from '../src/db.js';
import { reportRanges } from '../src/reports.js';

const email = 'demo@example.test';
const password = 'sweety-demo';
const today = dateInZone(new Date(), process.env.APP_TIME_ZONE ?? 'Asia/Kolkata');
const { monthToDate, previousMonth } = reportRanges(today);
const samples = [
  [today, 1, 96], [today, 2, 132], [today, 3, 141],
  [monthToDate.start, 1, 101], [monthToDate.start, 2, 128],
  [previousMonth.start, 1, 104], [previousMonth.start, 3, 138],
  [previousMonth.end, 2, 146], [previousMonth.end, 4, 116],
];

if (process.env.NODE_ENV === 'production') {
  throw new Error('Use a development database for demo data.');
}

const pool = createPool(process.env.DATABASE_URL);

try {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const { rows: [demo] } = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
       RETURNING id`,
      ['Demo Patient', email, await bcrypt.hash(password, 12)],
    );

    for (const [date, slot, value] of samples) {
      await db.query(
        `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, reading_date, slot) DO NOTHING`,
        [demo.id, date, slot, value],
      );
    }
    await db.query('COMMIT');
    console.log(`Demo account: ${email} / ${password}`);
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
} finally {
  await pool.end();
}
