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

export function reportsRouter(db, today) {
  const router = Router();
  router.get('/', async (req, res) => {
    const currentDate = today();
    const date = req.query.date === undefined ? currentDate : req.query.date;
    if (!isDate(date)) return res.status(400).json({ error: 'Enter a valid date.' });
    if (date > currentDate) return res.status(400).json({ error: 'Date cannot be in the future.' });

    const ranges = reportRanges(date);
    const { rows } = await db.query(
      `SELECT id, to_char(reading_date, 'YYYY-MM-DD') AS date, slot, value FROM readings
       WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3
       ORDER BY reading_date, slot`,
      [req.user.id, ranges.previousMonth.start, date],
    );
    const dailyReadings = rows.filter((reading) => reading.date === date);
    const monthToDate = rows.filter((reading) => reading.date >= ranges.monthToDate.start);
    const previousMonth = rows.filter((reading) => reading.date <= ranges.previousMonth.end);

    return res.json({
      date,
      today: currentDate,
      daily: { ...ranges.daily, ...summarize(dailyReadings), readings: dailyReadings },
      monthToDate: { ...ranges.monthToDate, ...summarize(monthToDate) },
      previousMonth: { ...ranges.previousMonth, ...summarize(previousMonth) },
    });
  });
  return router;
}
