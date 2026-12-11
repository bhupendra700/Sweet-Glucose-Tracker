import { useEffect, useState } from 'react';
import { api } from './api.js';
import { displayDate, slots } from './readingFormat.js';

const pageSize = 10;

export function ReadingHistory({ refresh, onSessionExpired }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api(`/readings?page=${page}&limit=${pageSize}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, data.pagination.totalPages);
        if (page > lastPage) setPage(lastPage);
        else setResult(data);
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure.status === 401) onSessionExpired();
        else setError(failure.message);
      });
    return () => controller.abort();
  }, [page, retryCount, refresh, onSessionExpired]);

  const current = result?.pagination.page === page ? result : null;
  return (
    <section className="card history-card" aria-labelledby="history-heading">
      <h2 id="history-heading">Reading history</h2>
      {error ? (
        <div className="history-state">
          <p className="error" role="alert">{error}</p>
          <button className="secondary" onClick={() => setRetryCount((value) => value + 1)}>Try again</button>
        </div>
      ) : !current ? (
        <p className="empty history-state" role="status">Loading history…</p>
      ) : current.readings.length === 0 ? (
        <p className="empty history-state">No readings saved yet.</p>
      ) : (
        <>
          <table>
            <thead><tr><th scope="col">Date</th><th scope="col">Time slot</th><th scope="col">Glucose (mg/dL)</th></tr></thead>
            <tbody>
              {current.readings.map((reading) => (
                <tr key={reading.id}>
                  <th scope="row">{displayDate(reading.date)}</th>
                  <td>{slots[reading.slot - 1]}</td>
                  <td>{reading.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <nav className="history-pages" aria-label="Reading history pages">
            <button className="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span className="subtle" aria-live="polite">Page {page} of {current.pagination.totalPages}</span>
            <button className="secondary" disabled={page >= current.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </nav>
        </>
      )}
    </section>
  );
}
