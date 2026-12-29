import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import AuthPage from '../auth/AuthPage.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

export default function InvitePage() {
  const { user, loading } = useAuth();
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setError('');
    setInvite(null);
    if (!user) return;
    api('/invitations/preview', { method: 'POST', body: { token } })
      .then(setInvite)
      .catch((e) => setError(e.message));
  }, [user, token]);

  async function respond(choice) {
    setError('');
    try {
      const data = await api(`/invitations/${choice}`, { method: 'POST', body: { token } });
      navigate(choice === 'accept' ? `/patients/${data.patientId}` : '/');
    } catch (e) {
      setError(e.message);
    }
  }

  async function resend() {
    try {
      await api('/auth/resend-verification', { method: 'POST' });
      setNotice('Verification link sent. Check your backend terminal in dev mode.');
    } catch (e) {
      setError(e.message);
    }
  }

  if (loading) return <p className="muted">Loading…</p>;
  if (!user) return <AuthPage />;
  if (error) {
    return (
      <Card>
        <div className="banner banner-danger" role="alert">
          <div className="banner-body"><Icon.AlertTriangle size={18} /><span>{error}</span></div>
        </div>
      </Card>
    );
  }
  if (!invite) return <p className="muted">Checking invitation…</p>;

  if (invite.requiresVerification) {
    return (
      <Card title="Verify your email to continue" subtitle="This invitation matches your email address.">
        <p className="secondary small">
          For patient privacy, please confirm your email before viewing the patient name or joining this care group.
        </p>
        {notice && <div className="banner banner-success mt-2" role="status">{notice}</div>}
        <div className="mt-3">
          <Button onClick={resend}><Icon.Mail size={15} /> Send verification link</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card title="You’re invited to a care group">
      <div className="row-inline mb-2">
        <Badge status={invite.role} />
      </div>
      <p className="secondary">
        <strong>{invite.invitedBy}</strong> invited you to help care for <strong>{invite.patientName}</strong>.
      </p>
      <div className="row-inline mt-3">
        <Button onClick={() => respond('accept')}><Icon.Check size={15} /> Accept invitation</Button>
        <Button variant="secondary" onClick={() => respond('reject')}>Decline</Button>
      </div>
    </Card>
  );
}
