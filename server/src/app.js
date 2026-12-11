import cookieParser from 'cookie-parser';
import express from 'express';
import { authRouter, requireRole, requireUser } from './auth.js';
import { doctorRouter } from './doctor.js';
import { dateInZone } from './dates.js';
import { readingsRouter } from './readings.js';
import { reportsRouter } from './reports.js';

export function createApp(db, {
  timeZone = 'Asia/Kolkata',
  secureCookies = false,
  now = () => new Date(),
  clientDirectory,
} = {}) {
  const app = express();
  const today = () => dateInZone(now(), timeZone);

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/auth', authRouter(db, { secureCookies }));
  app.use('/api/readings', requireUser(db), requireRole('patient'), readingsRouter(db, today));
  app.use('/api/reports', requireUser(db), reportsRouter(db, today));
  app.use('/api/doctor', requireUser(db), requireRole('doctor'), doctorRouter(db));
  if (clientDirectory) app.use(express.static(clientDirectory));
  app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must contain valid JSON.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large.' });
    }
    console.error(error);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}
