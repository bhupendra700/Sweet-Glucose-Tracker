import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { Router } from 'express';

const sessionCookie = 'sweety_session';
const sessionDuration = 7 * 24 * 60 * 60 * 1000;

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function userDetails({ id, name, email, role }) {
  return { id, name, email, role };
}

function authInput(body) {
  return {
    name: typeof body?.name === 'string' ? body.name.trim() : '',
    email: typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '',
    password: typeof body?.password === 'string' ? body.password : '',
  };
}

export function requireUser(db) {
  return async (req, res, next) => {
    const token = req.cookies[sessionCookie];
    if (!token) return res.status(401).json({ error: 'Please log in.' });

    const { rows: [user] } = await db.query(
      `SELECT users.id, users.name, users.email, users.role
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE token_hash = $1 AND expires_at > now()`,
      [hashToken(token)],
    );

    if (!user) return res.status(401).json({ error: 'Please log in.' });
    req.user = user;
    return next();
  };
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) return res.status(403).json({ error: 'This action is not available for your account.' });
    return next();
  };
}

export function authRouter(db, { secureCookies }) {
  const router = Router();
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };

  router.post('/signup', async (req, res) => {
    const { name, email, password } = authInput(req.body);
    if (!name || name.length > 100) {
      return res.status(400).json({ error: 'Enter a name up to 100 characters.' });
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ error: 'Use at least 8 characters and at most 72 UTF-8 bytes for your password.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const { rows: [user] } = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email, role`,
      [name, email, passwordHash],
    );
    if (!user) return res.status(409).json({ error: 'That email address is already registered.' });

    return res.status(201).json({ user });
  });

  router.post('/login', async (req, res) => {
    const { email, password } = authInput(req.body);
    const { rows: [user] } = await db.query(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
      [email],
    );
    if (!user || Buffer.byteLength(password) > 72 || !await bcrypt.compare(password, user.password_hash)) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const token = randomBytes(32).toString('hex');
    await db.query(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
      [hashToken(token), user.id, new Date(Date.now() + sessionDuration)],
    );
    res.cookie(sessionCookie, token, { ...cookieOptions, maxAge: sessionDuration });
    return res.json({ user: userDetails(user) });
  });

  router.get('/me', requireUser(db), (req, res) => {
    res.json({ user: req.user });
  });

  router.post('/logout', async (req, res) => {
    const token = req.cookies[sessionCookie];
    if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
    res.clearCookie(sessionCookie, cookieOptions);
    return res.sendStatus(204);
  });

  return router;
}
