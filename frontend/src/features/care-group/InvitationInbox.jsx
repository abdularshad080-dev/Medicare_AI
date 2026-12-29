import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

export default function InvitationInbox() {
  const { user } = useAuth();
  const [invitations, setInvitations] = useState([]);
  const [message, setMessage] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (!user.emailVerified) return;
    api('/invitations').then((d) => setInvitations(d.invitations)).catch((e) => setMessage(e.message));
  }, [user]);

  async function run(action) {
    try {
      await action();
    } catch (e) {
      setMessage(e.message);
    }
  }
  const resend = () => run(async () => {
    await api('/auth/resend-verification', { method: 'POST' });
    setMessage('Verification link sent.');
  });
  const respond = (id, choice) => run(async () => {
    const data = await api(`/invitations/${id}/${choice}`, { method: 'POST' });
    if (choice === 'accept') navigate(`/patients/${data.patientId}`);
    else setInvitations((list) => list.filter((i) => i.id !== id));
  });

  return (
    <>
      {!user.emailVerified && (
        <Card>
          <p>Verify your email to see invitations here.</p>
          <p><Button onClick={resend}>Send verification link</Button></p>
        </Card>
      )}
      {message && <p role="status">{message}</p>}
      {invitations.map((i) => (
        <Card key={i.id}>
          <p>{i.invitedBy} invited you to help care for <strong>{i.patientName}</strong>.</p>
          <p>
            <Button onClick={() => respond(i.id, 'accept')}>Accept</Button>{' '}
            <button type="button" className="link" onClick={() => respond(i.id, 'reject')}>Decline</button>
          </p>
        </Card>
      ))}
    </>
  );
}
