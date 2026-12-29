import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import AuthPage from './AuthPage.jsx';
import { useAuth } from './AuthContext.jsx';

function ActionForm({ title, subtitle, button, done, send, backTo = '/', backLabel = 'Continue', children }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await send(Object.fromEntries(new FormData(event.target)));
      setSent(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content-narrow">
      <div className="mb-3">
        <Link to="/" className="brand">
          <Icon.Logo size={26} /><span>MediCare AI</span>
        </Link>
      </div>
      <h1 style={{ fontSize: '1.55rem' }}>{title}</h1>
      {subtitle && <p className="muted mt-1">{subtitle}</p>}
      <Card className="mt-3">
        {sent ? (
          <div className="stack-sm">
            <div className="banner banner-success" role="status">
              <div className="banner-body"><Icon.CheckCircle size={18} /><span>{done}</span></div>
            </div>
            <div><Link to={backTo} className="btn btn-primary">{backLabel}</Link></div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={handleSubmit}>
            {children}
            {error && <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
            <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : button}</Button>
          </form>
        )}
      </Card>
    </div>
  );
}

export function VerifyEmailPage() {
  const { user, loading, refresh } = useAuth();
  const token = useLocation().hash.slice(1);
  if (loading) return <p className="muted">Loading…</p>;
  if (!user) return <AuthPage />;
  return (
    <ActionForm
      title="Verify your email"
      subtitle="Confirm your address so you can view and accept care group invitations."
      button="Verify email"
      done="Your email is verified."
      send={async () => {
        await api('/auth/verify-email', { method: 'POST', body: { token } });
        await refresh();
      }}
    />
  );
}

export function ForgotPasswordPage() {
  return (
    <ActionForm
      title="Reset your password"
      subtitle="We’ll send a one-time reset link if an account exists for this email."
      button="Send reset link"
      done="If that account exists, a reset link was sent. Check your backend terminal in dev mode."
      backTo="/login"
      backLabel="Back to login"
      send={(body) => api('/auth/forgot-password', { method: 'POST', body })}
    >
      <Field label="Email address" name="email" type="email" required placeholder="you@example.com" />
    </ActionForm>
  );
}

export function ResetPasswordPage() {
  const { refresh } = useAuth();
  const token = useLocation().hash.slice(1);
  return (
    <ActionForm
      title="Choose a new password"
      subtitle="All existing sessions will be signed out for security."
      button="Save new password"
      done="Password changed successfully. Please log in with your new password."
      backTo="/login"
      backLabel="Go to login"
      send={async ({ password }) => {
        await api('/auth/reset-password', { method: 'POST', body: { token, password } });
        await refresh();
      }}
    >
      <Field label="New password (10 or more characters)" name="password" type="password" required minLength={10} autoComplete="new-password" />
    </ActionForm>
  );
}
