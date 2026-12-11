import { useEffect, useState } from 'react';
import { api } from './api.js';
import { GlucosePanels } from './Dashboard.jsx';

export function DoctorDashboard({ onSessionExpired }) {
  const [patients, setPatients] = useState(null);
  const [patientId, setPatientId] = useState('');
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api('/doctor/patients', { signal: controller.signal })
      .then(({ patients }) => {
        if (controller.signal.aborted) return;
        setPatients(patients);
        setPatientId(patients.length ? String(patients[0].id) : '');
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onSessionExpired();
        else setError(failure.message);
      });
    return () => controller.abort();
  }, [retryCount, onSessionExpired]);

  return (
    <main className="shell dashboard">
      <header className="page-heading">
        <h1>Patient reports</h1>
        <p>Review glucose readings for your assigned patients.</p>
      </header>
      <section className="card patient-picker" aria-label="Assigned patients">
        {error ? (
          <div>
            <p className="error" role="alert">{error}</p>
            <button className="secondary" onClick={() => setRetryCount((value) => value + 1)}>Try again</button>
          </div>
        ) : !patients ? (
          <p role="status">Loading assigned patients…</p>
        ) : patients.length === 0 ? (
          <p>No patients assigned yet.</p>
        ) : (
          <div className="field">
            <label htmlFor="assigned-patient">Assigned patient</label>
            <select id="assigned-patient" value={patientId} onChange={(event) => setPatientId(event.target.value)}>
              {patients.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
        )}
      </section>
      {patientId && !error && <GlucosePanels key={patientId} patientId={patientId} onSessionExpired={onSessionExpired} />}
    </main>
  );
}
