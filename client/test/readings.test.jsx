import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../src/api.js';
import { Dashboard } from '../src/Dashboard.jsx';

vi.mock('../src/api.js', () => ({ api: vi.fn() }));

const date = '2026-12-11';
const reading = { id: 1, date, slot: 1, value: 104 };
const summary = { start: date, end: date, count: 1, lowest: 104, highest: 104, average: 104 };

beforeEach(() => {
  api.mockImplementation(async (path) => {
    if (path.startsWith('/reports')) {
      return { today: date, date, daily: { ...summary, readings: [reading] } };
    }
    if (path === '/readings?page=1&limit=10') {
      return { readings: [reading], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } };
    }
    throw new Error(`Unexpected request: ${path}`);
  });
});

afterEach(() => {
  cleanup();
  api.mockReset();
});

async function openDashboard() {
  render(<Dashboard onSessionExpired={vi.fn()} />);
  await screen.findByText('1 of 4 slots');
  return userEvent.setup();
}

test('submits the selected date, slot, and numeric glucose value', async () => {
  const get = api.getMockImplementation();
  api.mockImplementation(async (path, options) => {
    if (options?.method === 'POST') return { reading: { ...reading, slot: 2, value: 115 } };
    return get(path);
  });

  const user = await openDashboard();
  await user.selectOptions(screen.getByLabelText('Time slot'), '2');
  await user.type(screen.getByRole('spinbutton', { name: 'Glucose value' }), '115');
  await user.click(screen.getByRole('button', { name: 'Save reading' }));

  await screen.findByText('Reading saved.');
  expect(api).toHaveBeenCalledWith('/readings', {
    method: 'POST', body: { date, slot: 2, value: 115 },
  });
});

test('requires a whole number from 40 to 600 before submitting', async () => {
  const user = await openDashboard();
  const input = screen.getByRole('spinbutton', { name: 'Glucose value' });
  const save = screen.getByRole('button', { name: 'Save reading' });
  await user.selectOptions(screen.getByLabelText('Time slot'), '2');
  await user.click(save);
  expect(input.validity.valueMissing).toBe(true);

  for (const [value, issue] of [['39', 'rangeUnderflow'], ['601', 'rangeOverflow'], ['115.5', 'stepMismatch']]) {
    await user.clear(input);
    await user.type(input, value);
    await user.click(save);
    expect(input.validity[issue]).toBe(true);
  }
  expect(api.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
});

test('shows a duplicate slot error and keeps the form values', async () => {
  const get = api.getMockImplementation();
  const message = 'You already have a reading for Morning (fasting) on this date.';
  api.mockImplementation(async (path, options) => {
    if (options?.method === 'POST') throw Object.assign(new Error(message), { status: 409 });
    return get(path);
  });

  const user = await openDashboard();
  await user.selectOptions(screen.getByLabelText('Time slot'), '1');
  const input = screen.getByRole('spinbutton', { name: 'Glucose value' });
  await user.type(input, '115');
  await user.click(screen.getByRole('button', { name: 'Save reading' }));

  expect((await screen.findByRole('alert')).textContent).toBe(message);
  expect(input.value).toBe('115');
});

test('pre-fills an existing reading and sends an update', async () => {
  const get = api.getMockImplementation();
  api.mockImplementation(async (path, options) => {
    if (options?.method === 'PUT') return { reading: { ...reading, value: 109 } };
    return get(path);
  });

  const user = await openDashboard();
  await user.click(screen.getByRole('button', { name: 'Edit Morning (fasting) reading' }));
  const input = screen.getByRole('spinbutton', { name: 'Glucose value' });
  expect(input.value).toBe('104');
  expect(screen.getByLabelText('Time slot').value).toBe('1');
  await user.clear(input);
  await user.type(input, '109');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));

  await screen.findByText('Reading saved.');
  expect(api).toHaveBeenCalledWith('/readings/1', {
    method: 'PUT', body: { date, slot: 1, value: 109 },
  });
});
