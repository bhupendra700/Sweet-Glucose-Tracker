import { Router } from 'express';
import { isDate } from './dates.js';

const slots = {
  1: 'Morning (fasting)',
  2: 'After breakfast',
  3: 'After lunch',
  4: 'After dinner',
};
const readingFields = "id, to_char(reading_date, 'YYYY-MM-DD') AS date, slot, value";

export function validateReading(body, today) {
  const { date, slot, value } = body ?? {};

  if (!isDate(date)) return 'Enter a valid date.';
  if (date > today) return 'Date cannot be in the future.';
  if (!Number.isInteger(slot) || !Object.hasOwn(slots, slot)) return 'Choose a time slot.';
  if (value === undefined || value === null || value === '') return 'Please enter a glucose value.';
  if (!Number.isInteger(value) || value < 40 || value > 600) {
    return 'Enter a whole number between 40 and 600 mg/dl.';
  }
  return null;
}

export function readingsRouter(db, today) {
  const router = Router();

  router.get('/', async (req, res) => {
    if (req.query.date !== undefined && !isDate(req.query.date)) {
      return res.status(400).json({ error: 'Enter a valid date.' });
    }
    const { page: pageParam, limit: limitParam } = req.query;
    const paginated = pageParam !== undefined || limitParam !== undefined;
    const page = pageParam ?? '1';
    const limit = limitParam ?? '20';
    if (typeof page !== 'string' || !/^[1-9]\d{0,8}$/.test(page)
      || typeof limit !== 'string' || !/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100) {
      return res.status(400).json({ error: 'Use a positive page number and a limit between 1 and 100.' });
    }

    const pageSize = paginated ? Number(limit) : null;
    const { rows: [result] } = await db.query(
      `WITH filtered AS NOT MATERIALIZED (
         SELECT id, reading_date, slot, value FROM readings
         WHERE user_id = $1 AND ($2::date IS NULL OR reading_date = $2)
       ),
       page_rows AS (
         SELECT ${readingFields} FROM filtered ORDER BY reading_date DESC, slot
         LIMIT $3::int OFFSET $4
       )
       SELECT COALESCE(json_agg(page_rows ORDER BY date DESC, slot), '[]') AS readings,
              CASE WHEN $3::int IS NOT NULL THEN (SELECT count(*)::int FROM filtered) END AS total
       FROM page_rows`,
      [req.user.id, req.query.date ?? null, pageSize, (Number(page) - 1) * Number(limit)],
    );
    const { readings, total } = result;
    return res.json(paginated ? {
      readings,
      pagination: { page: Number(page), limit: pageSize, total, totalPages: Math.ceil(total / pageSize) },
    } : { readings });
  });

  router.post('/', async (req, res) => {
    const error = validateReading(req.body, today());
    if (error) return res.status(400).json({ error });

    const { date, slot, value } = req.body;
    const { rows: [reading] } = await db.query(
      `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)
       ON CONFLICT ON CONSTRAINT readings_user_date_slot_key DO NOTHING
       RETURNING ${readingFields}`,
      [req.user.id, date, slot, value],
    );
    if (reading) return res.status(201).json({ reading });

    const { rowCount } = await db.query(
      'SELECT 1 FROM readings WHERE user_id = $1 AND reading_date = $2',
      [req.user.id, date],
    );
    const conflict = rowCount === 4
      ? 'You can add only 4 readings per day. All slots are filled.'
      : `You already have a reading for ${slots[slot]} on this date.`;
    return res.status(409).json({ error: conflict });
  });

  router.param('id', (req, res, next, id) => {
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
      return res.status(404).json({ error: 'Reading not found.' });
    }
    return next();
  });

  router.put('/:id', async (req, res) => {
    const error = validateReading(req.body, today());
    if (error) return res.status(400).json({ error });

    const { date, slot, value } = req.body;
    try {
      const { rows: [reading] } = await db.query(
        `UPDATE readings SET reading_date = $1, slot = $2, value = $3
         WHERE id = $4 AND user_id = $5 RETURNING ${readingFields}`,
        [date, slot, value, req.params.id, req.user.id],
      );
      if (!reading) return res.status(404).json({ error: 'Reading not found.' });
      return res.json({ reading });
    } catch (error) {
      if (error.constraint !== 'readings_user_date_slot_key') throw error;
      return res.status(409).json({ error: `You already have a reading for ${slots[slot]} on this date.` });
    }
  });

  router.delete('/:id', async (req, res) => {
    const { rowCount } = await db.query(
      'DELETE FROM readings WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id],
    );
    if (!rowCount) return res.status(404).json({ error: 'Reading not found.' });
    return res.sendStatus(204);
  });

  return router;
}
