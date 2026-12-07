import { useState } from 'react';
import { Eye, EyeOff } from '../icons.jsx';
import { useAuth } from '../auth.jsx';
import { BrandLockup, Spinner, Sheet } from '../components/ui.jsx';

export default function Login() {
  const { login } = useAuth();
  const [form, setForm] = useState({ login: '', password: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(form.login.trim(), form.password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="hero login-hero">
        <div className="lockup-card">
          <BrandLockup />
        </div>
      </header>

      <form className="login-card" onSubmit={submit}>
        <h2>Staff sign in</h2>
        <p className="hint" style={{ marginTop: 0, marginBottom: 18 }}>Use your school email or phone number.</p>
        {error && <div className="error">{error}</div>}
        <label className="field">
          <span>Email or phone</span>
          <input className="input" autoComplete="username" value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} placeholder="name@school.com" required />
        </label>
        <label className="field">
          <span>Password</span>
          <div style={{ position: 'relative' }}>
            <input className="input" type={show ? 'text' : 'password'} autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required style={{ paddingRight: 46 }} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} style={{ position: 'absolute', right: 8, top: 8, border: 0, background: 'none', color: 'var(--muted)', padding: 4 }}>
              {show ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
        </label>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 0 18px', fontSize: 13.5 }}>
          <span className="hint" style={{ margin: 0 }}>You stay signed in on this device</span>
          <button type="button" className="link" onClick={() => setForgot(true)}>Forgot password?</button>
        </div>
        <button className="btn primary block" disabled={busy}>{busy ? <Spinner /> : 'Sign in'}</button>
      </form>

      <Sheet open={forgot} onClose={() => setForgot(false)} title="Forgot password">
        <p style={{ color: 'var(--ink-2)', fontSize: 14 }}>Ask your school admin to reset your password from <b>Settings → Staff</b>. They can set a new one for you right away.</p>
        <button className="btn primary block" onClick={() => setForgot(false)}>OK</button>
      </Sheet>
    </>
  );
}
