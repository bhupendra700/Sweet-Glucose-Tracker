import bcrypt from 'bcrypt';
import { dateInZone } from '../src/dates.js';
import { createPool } from '../src/db.js';
import { reportRanges } from '../src/reports.js';

const email = 'demo@example.test';
const doctorEmail = 'doctor@example.test';
const password = 'sweety-demo';
const today = dateInZone(new Date(), process.env.APP_TIME_ZONE ?? 'Asia/Kolkata');
const { monthToDate, previousMonth } = reportRanges(today);
const samples = [
  [today, 1, 96], [today, 2, 132], [today, 3, 141],
  [monthToDate.start, 1, 101], [monthToDate.start, 2, 128],
  [`${today.slice(0, 7)}-05`, 1, 110], [`${today.slice(0, 7)}-08`, 2, 152],
  [previousMonth.start, 1, 104], [previousMonth.start, 3, 138],
  [`${previousMonth.start.slice(0, 7)}-08`, 1, 105],
  [`${previousMonth.start.slice(0, 7)}-16`, 3, 155],
  [`${previousMonth.start.slice(0, 7)}-23`, 4, 113],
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
    const passwordHash = await bcrypt.hash(password, 12);
    const { rows: [demo] } = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
       WHERE users.role = 'patient' RETURNING id`,
      ['Demo Patient', email, passwordHash],
    );
    const { rows: [doctor] } = await db.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'doctor')
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
       WHERE users.role = 'doctor' RETURNING id`,
      ['Demo Doctor', doctorEmail, passwordHash],
    );
    if (!demo || !doctor) throw new Error('A demo email is already in use by an account with a different role.');

    for (const [date, slot, value] of samples) {
      if (date > today) continue;
      await db.query(
        `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, reading_date, slot) DO NOTHING`,
        [demo.id, date, slot, value],
      );
    }
    await db.query(
      'INSERT INTO doctor_patients (doctor_id, patient_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [doctor.id, demo.id],
    );
    await db.query('COMMIT');
    console.log(`Demo patient: ${email} / ${password}`);
    console.log(`Demo doctor: ${doctorEmail} / ${password}`);
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
} finally {
  await pool.end();
}
