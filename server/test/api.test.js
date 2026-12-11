import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { reportRanges } from '../src/reports.js';

test('report ranges handle the previous year and leap day', () => {
  assert.deepEqual(reportRanges('2026-01-15'), {
    daily: { start: '2026-01-15', end: '2026-01-15' },
    monthToDate: { start: '2026-01-01', end: '2026-01-15' },
    previousMonth: { start: '2025-12-01', end: '2025-12-31' },
  });
  assert.equal(reportRanges('2024-03-01').previousMonth.end, '2024-02-29');
});

const connectionString = process.env.TEST_DATABASE_URL;

test('API with PostgreSQL', { skip: !connectionString && 'Set TEST_DATABASE_URL to run the API tests.' }, async (t) => {
  const schema = `sweety_test_${randomBytes(8).toString('hex')}`;
  const admin = new pg.Pool({ connectionString });
  const db = new pg.Pool({ connectionString, options: `-c search_path=${schema}` });
  let server;
  t.after(async () => {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await db.end();
    try {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  });

  await admin.query(`CREATE SCHEMA ${schema}`);
  await db.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  server = createApp(db, { now: () => new Date('2026-12-09T12:00:00Z') }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  function request(path, { method = 'GET', body, cookie } = {}) {
    const headers = new Headers();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (cookie) headers.set('Cookie', cookie);
    return fetch(baseUrl + path, { method, headers, body: JSON.stringify(body) });
  }

  async function login(email, password) {
    const response = await request('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i);
    return cookie.split(';')[0];
  }

  const password = 'fixture-password';
  const patient = { name: 'First Patient', email: 'first@example.test', password };
  let firstCookie;
  let secondCookie;

  await t.test('registers and logs in with bcrypt-backed credentials', async () => {
    assert.equal((await request('/auth/signup', { method: 'POST', body: patient })).status, 201);
    assert.equal((await request('/auth/signup', { method: 'POST', body: patient })).status, 409);
    const { rows: [user] } = await db.query('SELECT password_hash FROM users WHERE email = $1', [patient.email]);
    assert.notEqual(user.password_hash, password);
    assert.equal(await bcrypt.compare(password, user.password_hash), true);
    assert.equal((await request('/auth/login', {
      method: 'POST', body: { email: patient.email, password: 'wrong-password' },
    })).status, 401);
    firstCookie = await login(patient.email.toUpperCase(), password);
    const response = await request('/auth/me', { cookie: firstCookie });
    assert.deepEqual((await response.json()).user, {
      id: 1, name: patient.name, email: patient.email, role: 'patient',
    });
  });

  await t.test('rejects duplicate and fifth daily readings and lets owners edit or delete', async () => {
    const reading = { date: '2026-12-09', slot: 1, value: 104 };
    const add = (body) => request('/readings', { method: 'POST', cookie: firstCookie, body });
    const attempts = await Promise.all([add(reading), add(reading)]);
    assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409]);
    const created = (await attempts.find(({ status }) => status === 201).json()).reading;
    for (const slot of [2, 3, 4]) assert.equal((await add({ ...reading, slot })).status, 201);
    const fifth = await add(reading);
    assert.equal(fifth.status, 409);
    assert.match((await fifth.json()).error, /only 4 readings/);
    assert.equal((await add({ ...reading, date: '2026-12-10' })).status, 400);

    const conflict = await request(`/readings/${created.id}`, {
      method: 'PUT', cookie: firstCookie, body: { ...reading, slot: 2 },
    });
    assert.equal(conflict.status, 409);
    const edit = await request(`/readings/${created.id}`, {
      method: 'PUT', cookie: firstCookie, body: { ...reading, value: 110 },
    });
    assert.equal(edit.status, 200);
    assert.equal((await edit.json()).reading.value, 110);

    const day = await request('/readings?date=2026-12-09', { cookie: firstCookie });
    assert.deepEqual((await day.json()).readings.map(({ slot }) => slot), [1, 2, 3, 4]);
    assert.equal((await request(`/readings/${created.id}`, {
      method: 'DELETE', cookie: firstCookie,
    })).status, 204);
  });

  await t.test('isolates readings between users and revokes sessions on logout', async () => {
    const second = { ...patient, name: 'Second Patient', email: 'second@example.test' };
    assert.equal((await request('/auth/signup', { method: 'POST', body: second })).status, 201);
    secondCookie = await login(second.email, password);
    assert.equal((await request('/readings')).status, 401);
    const ownList = await request('/readings', { cookie: firstCookie });
    const [reading] = (await ownList.json()).readings;
    const otherList = await request('/readings', { cookie: secondCookie });
    assert.deepEqual((await otherList.json()).readings, []);
    assert.equal((await request(`/readings/${reading.id}`, {
      method: 'PUT', cookie: secondCookie, body: reading,
    })).status, 404);
    assert.equal((await request(`/readings/${reading.id}`, {
      method: 'DELETE', cookie: secondCookie,
    })).status, 404);
    assert.equal((await request('/auth/logout', { method: 'POST', cookie: secondCookie })).status, 204);
    assert.equal((await request('/auth/me', { cookie: secondCookie })).status, 401);
  });

  await t.test('reports are scoped to the patient and the exact selected periods', async () => {
    for (const [date, slot, value] of [
      ['2026-10-31', 1, 599],
      ['2026-11-01', 1, 81],
      ['2026-11-30', 1, 100],
      ['2026-12-01', 1, 85],
      ['2026-12-08', 1, 95],
      ['2026-12-08', 4, 120],
    ]) {
      const added = await request('/readings', {
        method: 'POST', cookie: firstCookie, body: { date, slot, value },
      });
      assert.equal(added.status, 201);
    }
    const response = await request('/reports?date=2026-12-08', { cookie: firstCookie });
    assert.equal(response.status, 200);
    const report = await response.json();
    assert.equal(report.today, '2026-12-09');
    assert.deepEqual(report.daily.readings.map(({ slot, value }) => [slot, value]), [[1, 95], [4, 120]]);
    const { readings, ...daily } = report.daily;
    assert.deepEqual(daily, {
      start: '2026-12-08', end: '2026-12-08', count: 2, lowest: 95, highest: 120, average: 107.5,
    });
    assert.deepEqual(report.monthToDate, {
      start: '2026-12-01', end: '2026-12-08', count: 3, lowest: 85, highest: 120, average: 100,
    });
    assert.deepEqual(report.previousMonth, {
      start: '2026-11-01', end: '2026-11-30', count: 2, lowest: 81, highest: 100, average: 90.5,
    });
    assert.deepEqual(report.trends.monthToDate, [
      { date: '2026-12-01', average: 85, count: 1 },
      { date: '2026-12-08', average: 107.5, count: 2 },
    ]);
    assert.deepEqual(report.trends.previousMonth, [
      { date: '2026-11-01', average: 81, count: 1 },
      { date: '2026-11-30', average: 100, count: 1 },
    ]);
    const otherCookie = await login('second@example.test', password);
    const otherReport = await request('/reports?date=2026-12-08', { cookie: otherCookie });
    assert.deepEqual((await otherReport.json()).daily, {
      start: '2026-12-08', end: '2026-12-08', count: 0, lowest: null, highest: null, average: null, readings: [],
    });
    assert.equal((await request('/reports?date=2026-12-10', { cookie: firstCookie })).status, 400);
    assert.equal((await request('/reports')).status, 401);
  });

  await t.test('paginates newest readings in stable slot order and validates the page parameters', async () => {
    const fetchPage = (query) => request(`/readings?${query}`, { cookie: firstCookie });
    const first = await fetchPage('page=1&limit=2');
    const second = await fetchPage('page=2&limit=2');
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const firstPage = await first.json();
    const secondPage = await second.json();
    assert.deepEqual(firstPage.pagination, { page: 1, limit: 2, total: 9, totalPages: 5 });
    assert.deepEqual(firstPage.readings.map(({ date, slot }) => [date, slot]), [['2026-12-09', 2], ['2026-12-09', 3]]);
    assert.deepEqual(secondPage.readings.map(({ date, slot }) => [date, slot]), [['2026-12-09', 4], ['2026-12-08', 1]]);

    const filtered = await fetchPage('date=2026-12-08&page=2&limit=1');
    const result = await filtered.json();
    assert.deepEqual(result.pagination, { page: 2, limit: 1, total: 2, totalPages: 2 });
    assert.deepEqual(result.readings.map(({ slot }) => slot), [4]);
    const pastEnd = await fetchPage('page=9&limit=2');
    assert.deepEqual(await pastEnd.json(), { readings: [], pagination: { page: 9, limit: 2, total: 9, totalPages: 5 } });
    for (const query of ['page=0', 'page=1.2', 'page=1&page=2', 'limit=101']) {
      assert.equal((await fetchPage(query)).status, 400);
    }
  });

  await t.test('doctors get read-only reports for assigned patients and cannot self-register as doctors', async () => {
    const email = 'doctor@example.test';
    const signup = await request('/auth/signup', {
      method: 'POST', body: { name: 'Doctor Fixture', email, password, role: 'doctor' },
    });
    const { user } = await signup.json();
    assert.equal(user.role, 'patient');
    const cookie = await login(email, password);
    assert.equal((await request('/doctor/patients', { cookie })).status, 403);
    assert.equal((await request('/reports?patientId=1', { cookie })).status, 403);

    await db.query('UPDATE users SET role = $1 WHERE id = $2', ['doctor', user.id]);
    assert.deepEqual(await (await request('/doctor/patients', { cookie })).json(), { patients: [] });
    assert.equal((await request('/reports?patientId=1', { cookie })).status, 404);
    await db.query('INSERT INTO doctor_patients (doctor_id, patient_id) VALUES ($1, $2)', [user.id, 1]);

    const patients = await request('/doctor/patients', { cookie });
    assert.deepEqual(await patients.json(), { patients: [{ id: 1, name: patient.name }] });
    const report = await request('/reports?patientId=1&date=2026-12-08', { cookie });
    assert.equal(report.status, 200);
    assert.equal((await report.json()).daily.count, 2);
    const { rows: [other] } = await db.query('SELECT id FROM users WHERE email = $1', ['second@example.test']);
    assert.equal((await request(`/reports?patientId=${other.id}`, { cookie })).status, 404);
    assert.equal((await request('/reports?patientId=1&patientId=2', { cookie })).status, 400);

    for (const [method, path] of [['GET', '/readings'], ['POST', '/readings'], ['PUT', '/readings/1'], ['DELETE', '/readings/1']]) {
      assert.equal((await request(path, { method, cookie })).status, 403);
    }
    await db.query('DELETE FROM doctor_patients WHERE doctor_id = $1', [user.id]);
    assert.equal((await request('/reports?patientId=1', { cookie })).status, 404);
  });
});
