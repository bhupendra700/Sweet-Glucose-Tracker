import { Router } from 'express';
import { isDate } from './dates.js';

export function reportRanges(date) {
  const monthStart = `${date.slice(0, 7)}-01`;
  const previousEnd = new Date(`${monthStart}T00:00:00Z`);
  previousEnd.setUTCDate(0);
  const end = previousEnd.toISOString().slice(0, 10);

  return {
    daily: { start: date, end: date },
    monthToDate: { start: monthStart, end: date },
    previousMonth: { start: `${end.slice(0, 7)}-01`, end },
  };
}

function summarize(readings) {
  const values = readings.map(({ value }) => value);
  const count = values.length;
  if (count === 0) return { count, lowest: null, highest: null, average: null };

  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    count,
    lowest: Math.min(...values),
    highest: Math.max(...values),
    average: Math.round((total * 10) / count) / 10,
  };
}

function dailyAverages(readings) {
  const days = new Map();
  for (const { date, value } of readings) {
    const day = days.get(date) ?? { total: 0, count: 0 };
    days.set(date, { total: day.total + value, count: day.count + 1 });
  }
  return [...days].map(([date, { total, count }]) => ({
    date,
    average: Math.round((total * 10) / count) / 10,
    count,
  }));
}

export function reportsRouter(db, today) {
  const router = Router();
  router.get('/', async (req, res) => {
    const currentDate = today();
    const date = req.query.date === undefined ? currentDate : req.query.date;
    if (!isDate(date)) return res.status(400).json({ error: 'Enter a valid date.' });
    if (date > currentDate) return res.status(400).json({ error: 'Date cannot be in the future.' });

    const { patientId } = req.query;
    const isDoctor = req.user.role === 'doctor';
    if (!isDoctor && patientId !== undefined) {
      return res.status(403).json({ error: 'You can only view your own reports.' });
    }
    if (isDoctor && (typeof patientId !== 'string' || !/^[1-9]\d{0,9}$/.test(patientId) || Number(patientId) > 2147483647)) {
      return res.status(400).json({ error: 'Choose an assigned patient.' });
    }

    const ranges = reportRanges(date);
    const { rows } = await db.query(
      `SELECT readings.id, to_char(reading_date, 'YYYY-MM-DD') AS date, slot, value
       FROM users AS patient
       LEFT JOIN readings ON readings.user_id = patient.id AND reading_date BETWEEN $2 AND $3
       WHERE patient.id = $1 AND patient.role = 'patient'
         AND ($4::int IS NULL OR EXISTS (
           SELECT 1 FROM doctor_patients
           JOIN users AS doctor ON doctor.id = doctor_id AND doctor.role = 'doctor'
           WHERE doctor_id = $4 AND patient_id = patient.id
         ))
       ORDER BY reading_date, slot`,
      [isDoctor ? patientId : req.user.id, ranges.previousMonth.start, date, isDoctor ? req.user.id : null],
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Patient report not found.' });
    const readings = rows.filter((reading) => reading.id !== null);
    const dailyReadings = readings.filter((reading) => reading.date === date);
    const monthToDate = readings.filter((reading) => reading.date >= ranges.monthToDate.start);
    const previousMonth = readings.filter((reading) => reading.date <= ranges.previousMonth.end);

    return res.json({
      date,
      today: currentDate,
      daily: { ...ranges.daily, ...summarize(dailyReadings), readings: dailyReadings },
      monthToDate: { ...ranges.monthToDate, ...summarize(monthToDate) },
      previousMonth: { ...ranges.previousMonth, ...summarize(previousMonth) },
      trends: {
        monthToDate: dailyAverages(monthToDate),
        previousMonth: dailyAverages(previousMonth),
      },
    });
  });
  return router;
}
