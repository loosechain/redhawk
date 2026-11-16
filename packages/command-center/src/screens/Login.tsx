import { useState } from 'react';
import { useAuth } from '../state.js';

const USERS = [
  { email: 'lead@acme-bank.test', display_name: 'Priya Nair', role: 'Engagement Lead' },
  { email: 'approver@acme-bank.test', display_name: 'Marcus Vogel', role: 'White-cell / Approver' },
  { email: 'operator@acme-bank.test', display_name: 'Dana Okafor', role: 'Operator' },
  { email: 'soc@acme-bank.test', display_name: 'Wei Chen', role: 'Blue-team / SOC' },
  { email: 'auditor@acme-bank.test', display_name: 'Ravi Menon', role: 'Viewer / Auditor' },
  { email: 'admin@acme-bank.test', display_name: 'Sofia Alvarez', role: 'Administrator' },
];

export function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('lead@acme-bank.test');
  const [password, setPassword] = useState('redhawk');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await login(email, password); }
    catch (e) { setErr((e as Error).message || 'Login failed'); setBusy(false); }
  };

  return (
    <div className="login">
      <div className="login-card">
        <div className="bmark">R</div>
        <h1>Redhawk Command Center</h1>
        <p>Sign in with your bank account. (No SSO/AD in this build — local accounts.)</p>
        <form onSubmit={submit}>
          <div className="field"><label>Email</label><input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></div>
          <div className="field"><label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></div>
          {err && <p className="muted" style={{ color: 'var(--crit)' }}>{err}</p>}
          <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <div style={{ marginTop: 18 }}>
          <div className="muted" style={{ marginBottom: 8 }}>Quick sign-in (demo password: <code>redhawk</code>)</div>
          <div className="grid c2" style={{ gap: 6 }}>
            {USERS.map((u) => (
              <button key={u.email} className="btn ghost" style={{ justifyContent: 'flex-start', fontWeight: 500 }}
                onClick={() => { setEmail(u.email); setPassword('redhawk'); }}>
                <span style={{ textAlign: 'left' }}>{u.display_name}<br /><span className="muted" style={{ fontSize: 11 }}>{u.role}</span></span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
