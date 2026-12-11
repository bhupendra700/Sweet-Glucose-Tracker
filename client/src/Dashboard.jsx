import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { MonthlyChart } from './MonthlyChart.jsx';
import { ReadingHistory } from './ReadingHistory.jsx';
import { displayDate, slots } from './readingFormat.js';

const periods = [
  ['daily', 'Daily'],
  ['monthToDate', 'Month to date'],
  ['previousMonth', 'Previous month'],
];

function Report({ report, period, onPeriod, selectedDate, today, onDate, error, retry, readOnly }) {
  const summary = report?.[period];
  const trend = report?.trends?.[period];
  const metrics = summary && [
    ['Average', summary.average?.toFixed(1), true],
    ['Lowest', summary.lowest, true],
    ['Highest', summary.highest, true],
    ['Readings', summary.count, false],
  ];

  return (
    <section className="card report-card" aria-labelledby="report-heading">
      <div className="section-head">
        <div>
          <h2 id="report-heading">Glucose reports</h2>
          {summary && <p className="subtle">
            {displayDate(summary.start)}{summary.start !== summary.end && ` – ${displayDate(summary.end)}`}
          </p>}
        </div>
        <label className="date-picker">
          <span>Report date</span>
          <input type="date" value={selectedDate} min="1000-01-01" max={today || undefined}
            onChange={(event) => { if (event.target.value) onDate(event.target.value); }} />
        </label>
      </div>
      <div className="periods" role="group" aria-label="Report period">
        {periods.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={key === period} onClick={() => onPeriod(key)}>{label}</button>
        ))}
      </div>
      {error ? (
        <div className="empty">
          <p className="error" role="alert">{error}</p>
          <button className="secondary" onClick={retry}>Try again</button>
        </div>
      ) : !summary ? (
        <p className="empty" role="status">Loading readings…</p>
      ) : !summary.count ? (
        <div className="empty" role="status">
          <strong>No readings in this period</strong>
          <p>{readOnly ? 'Choose another date.' : 'Choose another date or add a reading.'}</p>
        </div>
      ) : (
        <dl className="metrics">
          {metrics.map(([label, value, withUnit]) => (
            <div key={label} className="metric">
              <dt>{label}</dt>
              <dd>{value}{withUnit && <span>mg/dL</span>}</dd>
            </div>
          ))}
        </dl>
      )}
      {trend?.length > 0 && !error && <MonthlyChart readings={trend} start={summary.start} end={summary.end} />}
    </section>
  );
}

function ReadingForm({ editing, selectedDate, today, busy, error, notice, onSave, onCancel }) {
  const valueInput = useRef(null);
  useEffect(() => { if (editing) valueInput.current?.focus(); }, [editing]);

  return (
    <section className="card entry-card" aria-labelledby="entry-heading">
      <h2 id="entry-heading">{editing ? 'Edit reading' : 'Add a reading'}</h2>
      <form key={editing?.id ?? selectedDate} onSubmit={onSave}>
        <fieldset disabled={busy || !selectedDate}>
          <label>
            Reading date
            <input name="date" type="date" defaultValue={editing?.date ?? selectedDate}
              min="1000-01-01" max={today || undefined} required />
          </label>
          <div className="field">
            <label htmlFor="reading-slot">Time slot</label>
            <select id="reading-slot" name="slot" defaultValue={editing?.slot ?? ''} required>
              <option value="" disabled>Choose a time slot</option>
              {slots.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="glucose-value">Glucose value</label>
            <span className="value-field">
              <input ref={valueInput} id="glucose-value" name="value" type="number" inputMode="numeric"
                placeholder="e.g. 110" aria-describedby="glucose-unit"
                min="40" max="600" step="1" defaultValue={editing?.value ?? ''} required />
              <span id="glucose-unit">mg/dL</span>
            </span>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {notice && <p className="notice" role="status">{notice}</p>}
          <div className="form-actions">
            <button className="primary">{editing ? 'Save changes' : 'Save reading'}</button>
            {editing && <button className="secondary" type="button" onClick={onCancel}>Cancel</button>}
          </div>
        </fieldset>
      </form>
    </section>
  );
}

function DailyReadings({ report, busy, onEdit, onDelete, readOnly }) {
  if (!report) return null;
  return (
    <section className="card daily-card" aria-labelledby="daily-heading">
      <div className="section-head">
        <div>
          <h2 id="daily-heading">Daily readings</h2>
          <p className="subtle">{displayDate(report.date)}</p>
        </div>
        <span className="reading-count">{report.daily.count} of 4 slots</span>
      </div>
      {report.daily.count === 0 ? <p className="empty">No readings saved for this day.</p> : (
        <table>
          <thead><tr><th scope="col">Time slot</th><th scope="col">Glucose (mg/dL)</th>
            {!readOnly && <th scope="col">Actions</th>}
          </tr></thead>
          <tbody>
            {report.daily.readings.map((reading) => (
              <tr key={reading.id}>
                <th scope="row">{slots[reading.slot - 1]}</th>
                <td>{reading.value}</td>
                {!readOnly && <td>
                  <div className="row-actions">
                    <button className="text-button" type="button" disabled={busy} onClick={() => onEdit(reading)}
                      aria-label={`Edit ${slots[reading.slot - 1]} reading`}>Edit</button>
                    <button className="text-button danger" type="button" disabled={busy} onClick={() => onDelete(reading)}
                      aria-label={`Delete ${slots[reading.slot - 1]} reading`}>Delete</button>
                  </div>
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function GlucosePanels({ onSessionExpired, patientId }) {
  const readOnly = patientId !== undefined;
  const [date, setDate] = useState('');
  const [period, setPeriod] = useState('daily');
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setReportError('');
    const query = new URLSearchParams();
    if (date) query.set('date', date);
    if (readOnly) query.set('patientId', patientId);
    api(query.size ? `/reports?${query}` : '/reports', { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setReport(data); })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onSessionExpired();
        else setReportError(failure.message);
      });
    return () => controller.abort();
  }, [date, patientId, readOnly, refresh, onSessionExpired]);

  const selectedDate = date || report?.date || '';
  const currentReport = report?.date === selectedDate ? report : null;
  function clearFormState() {
    setFormError('');
    setNotice('');
  }

  async function changeReading(path, options) {
    setBusy(true);
    clearFormState();
    try {
      const result = await api(path, options);
      setEditing(null);
      if (result) setDate(result.reading.date);
      setRefresh((value) => value + 1);
      setNotice(result ? 'Reading saved.' : 'Reading deleted.');
      return true;
    } catch (failure) {
      if (failure.status === 401) onSessionExpired();
      else setFormError(failure.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const saved = await changeReading(editing ? `/readings/${editing.id}` : '/readings', {
      method: editing ? 'PUT' : 'POST',
      body: {
        date: fields.get('date'),
        slot: Number(fields.get('slot')),
        value: Number(fields.get('value')),
      },
    });
    if (saved && !editing) form.reset();
  }

  function remove(reading) {
    if (window.confirm(`Delete your ${slots[reading.slot - 1]} reading?`)) {
      void changeReading(`/readings/${reading.id}`, { method: 'DELETE' });
    }
  }

  return (
    <div className={readOnly ? 'dashboard-grid doctor-grid' : 'dashboard-grid'}>
      <Report report={currentReport} period={period} onPeriod={setPeriod} selectedDate={selectedDate}
        today={report?.today} error={reportError} retry={() => setRefresh((value) => value + 1)} readOnly={readOnly}
        onDate={(value) => { setDate(value); setEditing(null); clearFormState(); }} />
      {!readOnly && <ReadingForm editing={editing} selectedDate={selectedDate} today={report?.today} busy={busy}
        error={formError} notice={notice} onSave={save}
        onCancel={() => { setEditing(null); clearFormState(); }} />}
      <DailyReadings report={reportError ? null : currentReport} busy={busy} onDelete={remove}
        readOnly={readOnly} onEdit={(reading) => {
          setEditing(reading);
          clearFormState();
        }} />
      {!readOnly && <ReadingHistory refresh={refresh} onSessionExpired={onSessionExpired} />}
    </div>
  );
}

export function Dashboard({ onSessionExpired }) {
  return (
    <main className="shell dashboard">
      <header className="page-heading">
        <h1>Glucose overview</h1>
        <p>Log readings and review your daily and monthly results.</p>
      </header>
      <GlucosePanels onSessionExpired={onSessionExpired} />
    </main>
  );
}
