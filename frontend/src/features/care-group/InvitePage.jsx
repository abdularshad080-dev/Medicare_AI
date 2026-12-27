import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import AuthPage from '../auth/AuthPage.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

export default function InvitePage() {
  const { user, loading } = useAuth();
  const token = useLocation().hash.slice(1); // the part after # is not sent in the page request
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    if (!user) return;
    api('/invitations/preview', { method: 'POST', body: { token } })
      .then(setInvite)
      .catch((e) => setError(e.message));
  }, [user, token]);

  async function respond(choice) {
    try {
      const data = await api(`/invitations/${choice}`, { method: 'POST', body: { token } });
      navigate(choice === 'accept' ? `/patients/${data.patientId}` : '/');
    } catch (e) {
      setError(e.message);
    }
  }

  if (loading) return <p>Loading…</p>;
  if (!user) {
    return (
      <>
        <p>Log in or register with the email that was invited.</p>
        <AuthPage />
      </>
    );
  }
  if (error) return <p role="alert" className="error">{error}</p>;
  if (!invite) return <p>Loading…</p>;

  return (
    <Card>
      <p>{invite.invitedBy} invited you to help care for <strong>{invite.patientName}</strong>.</p>
      <p>
        <Button onClick={() => respond('accept')}>Accept</Button>{' '}
        <button type="button" className="link" onClick={() => respond('reject')}>Decline</button>
      </p>
    </Card>
  );
}
