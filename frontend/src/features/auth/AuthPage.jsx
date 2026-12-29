import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import { useAuth } from './AuthContext.jsx';

export default function AuthPage() {
  const { user, signIn } = useAuth();
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isNew = mode === 'register';

  if (user) return <Navigate to="/" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signIn(mode, Object.fromEntries(new FormData(event.target)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-hero">
        <div className="auth-hero-brand">
          <Icon.Logo size={30} />
          <span>MediCare AI</span>
        </div>

        <div>
          <h1>Shared medication care your whole family can trust.</h1>
          <p className="lead">
            Organise prescriptions, track every dose, and stay coordinated with family caregivers and doctors — even if the patient never touches the app.
          </p>

          <div className="auth-points">
            <div className="auth-point">
              <span className="auth-point-icon"><Icon.Shield size={16} /></span>
              <div><strong>Human-verified schedules.</strong> Uploaded prescriptions are reviewed by a person before any reminder activates.</div>
            </div>
            <div className="auth-point">
              <span className="auth-point-icon"><Icon.Clock size={16} /></span>
              <div><strong>Privacy-safe reminders.</strong> Alert text never exposes medicine names on lock screens or logs.</div>
            </div>
            <div className="auth-point">
              <span className="auth-point-icon"><Icon.Sparkles size={16} /></span>
              <div><strong>Read-only AI assistant.</strong> Answers questions from care records and refuses diagnosis or dose-change advice.</div>
            </div>
          </div>
        </div>

        <div className="auth-note">
          <strong>Safety notice:</strong> MediCare AI records and organises prescribed care. It never diagnoses, prescribes, or changes doses. Use sample data only during development.
        </div>
      </div>

      <div className="auth-pane">
        <div className="auth-box">
          <h2>{isNew ? 'Create your account' : 'Welcome back'}</h2>
          <p className="muted">
            {isNew ? 'Start managing care together with your family.' : 'Log in to see what needs attention today.'}
          </p>

          <Card>
            <form className="form-stack" onSubmit={handleSubmit}>
              {isNew && (
                <>
                  <Field label="Your full name" name="fullName" required minLength={2} autoComplete="name" placeholder="e.g. Priya Sharma" />
                  <Field label="How will you use MediCare AI?" name="accountType" as="select" defaultValue="CAREGIVER"
                    hint="Chooses your home view layout only — never grants patient access.">
                    <option value="CAREGIVER">Family caregiver</option>
                    <option value="DOCTOR">Doctor</option>
                    <option value="PATIENT">Patient</option>
                  </Field>
                </>
              )}
              <Field label="Email address" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
              <Field
                label={isNew ? 'Password (10+ characters)' : 'Password'}
                name="password"
                type="password"
                required
                minLength={isNew ? 10 : 1}
                autoComplete={isNew ? 'new-password' : 'current-password'}
                placeholder="••••••••••"
              />
              {error && (
                <div className="banner banner-danger" role="alert">
                  <div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div>
                </div>
              )}
              <Button type="submit" size="lg" className="btn-block" disabled={busy}>
                {busy ? 'Please wait…' : isNew ? 'Create account' : 'Log in'}
              </Button>
            </form>
          </Card>

          <div className="row-between mt-3">
            <button type="button" className="link" onClick={() => { setMode(isNew ? 'login' : 'register'); setError(''); }}>
              {isNew ? 'I already have an account' : 'Create a new account'}
            </button>
            {!isNew && <Link to="/forgot-password" className="small">Forgot password?</Link>}
          </div>
        </div>
      </div>
    </div>
  );
}
