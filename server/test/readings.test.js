import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateInZone, isDate } from '../src/dates.js';
import { validateReading } from '../src/readings.js';

test('dates must exist and use the calendar date in the configured time zone', () => {
  assert.equal(isDate('2024-02-29'), true);
  assert.equal(isDate('2026-02-29'), false);
  assert.equal(isDate('2026-11-31'), false);
  assert.equal(isDate('2026-2-01'), false);
  assert.equal(dateInZone(new Date('2026-12-09T19:00:00Z'), 'Asia/Kolkata'), '2026-12-10');
});

test('reading validation accepts whole numbers from 40 to 600', () => {
  const reading = { date: '2026-12-09', slot: 1 };
  const today = '2026-12-09';
  for (const value of [40, 600]) {
    assert.equal(validateReading({ ...reading, value }, today), null);
  }
  for (const value of [39, 601, 120.5, '120']) {
    assert.match(validateReading({ ...reading, value }, today), /whole number/);
  }
  assert.match(validateReading(reading, today), /enter a glucose value/);
  assert.match(validateReading({ ...reading, value: 120, slot: 5 }, today), /time slot/);
  assert.match(validateReading({ ...reading, value: 120, date: '2026-12-10' }, today), /future/);
});
