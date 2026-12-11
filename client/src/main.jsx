import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import { Dashboard } from './Dashboard.jsx';
import { DoctorDashboard } from './DoctorDashboard.jsx';
import './style.css';

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true"><span /></span>
      <span>Sweety</span>
    </div>
  );
}

function AccountForm({ onLogin }) {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const { email, password } = fields;
    setBusy(true);
    setError('');

    try {
      if (creating) await api('/auth/signup', { method: 'POST', body: fields });
      const { user } = await api('/auth/login', { method: 'POST', body: { email, password } });
      onLogin(user);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-intro">
        <Brand />
        <h1>Your glucose log, all in one place.</h1>
        <p>Record readings throughout the day and see how they change over time.</p>
      </section>
      <section className="auth-panel">
        <h2>{creating ? 'Create an account' : 'Sign in'}</h2>
        <form key={String(creating)} onSubmit={submit}>
          {creating && <label>Name<input name="name" autoComplete="name" maxLength={100} required /></label>}
          <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
          <label>
            Password
            <input name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'}
              minLength={creating ? 8 : undefined} required />
          </label>
          {creating && <p className="field-note">Use at least 8 characters.</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'Please wait…' : creating ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="switch-account">
          {creating ? 'Already registered? ' : 'New to Sweety? '}
          <button type="button" className="text-button" disabled={busy} onClick={() => {
            setError('');
            setCreating(!creating);
          }}>{creating ? 'Sign in' : 'Create an account'}</button>
        </p>
      </section>
    </main>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessionCheck, setSessionCheck] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const expireSession = useCallback(() => { setError(''); setUser(null); }, []);

  useEffect(() => {
    const controller = new AbortController();
    api('/auth/me', { signal: controller.signal })
      .then((data) => setUser(data.user))
      .catch((failure) => {
        if (failure.name !== 'AbortError' && failure.status !== 401) setError(failure.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [sessionCheck]);

  async function logout() {
    setSigningOut(true);
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
      setUser(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSigningOut(false);
    }
  }

  if (loading) return <main className="session-message" role="status">Loading Sweety…</main>;
  if (!user && error) {
    return (
      <main className="session-message">
        <p role="alert">{error}</p>
        <button className="secondary" onClick={() => {
          setLoading(true);
          setError('');
          setSessionCheck((attempt) => attempt + 1);
        }}>Try again</button>
      </main>
    );
  }
  if (!user) return <AccountForm onLogin={setUser} />;

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <Brand />
          <div className="account-menu">
            <span className="avatar" aria-hidden="true">{Array.from(user.name)[0]?.toUpperCase()}</span>
            <span className="account-name">{user.name}</span>
            <button type="button" className="secondary" onClick={logout} disabled={signingOut}>Sign out</button>
          </div>
        </div>
      </header>
      {error && <p className="shell error" role="alert">{error}</p>}
      {user.role === 'doctor'
        ? <DoctorDashboard onSessionExpired={expireSession} />
        : <Dashboard onSessionExpired={expireSession} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
