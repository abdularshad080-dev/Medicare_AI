import { useState } from 'react';
import { Navigate } from 'react-router';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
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
    <>
      <h1>{isNew ? 'Create your account' : 'Log in'}</h1>
      <Card>
        <form onSubmit={handleSubmit}>
          {isNew && <Field label="Your name" name="fullName" required minLength={2} autoComplete="name" />}
          <Field label="Email" name="email" type="email" required autoComplete="email" />
          <Field label={isNew ? 'Password (10 or more characters)' : 'Password'} name="password" type="password"
            required minLength={isNew ? 10 : 1} autoComplete={isNew ? 'new-password' : 'current-password'} />
          {error && <p role="alert" className="error">{error}</p>}
          <Button type="submit" disabled={busy}>{isNew ? 'Create account' : 'Log in'}</Button>
        </form>
      </Card>
      <button type="button" className="link" onClick={() => { setMode(isNew ? 'login' : 'register'); setError(''); }}>
        {isNew ? 'I already have an account' : 'Create a new account'}
      </button>
    </>
  );
}
