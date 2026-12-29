import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { useAppShell } from '../../layouts/AppLayout.jsx';

export default function InvitationsPage() {
  const { user } = useAuth();
  const { refreshShell } = useAppShell();
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = useCallback(async () => {
    if (!user.emailVerified) {
      setLoading(false);
      return;
    }
    const d = await api('/invitations');
    setInvitations(d.invitations);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    load().catch((e) => {
      setError(e.message);
      setLoading(false);
    });
  }, [load]);

  async function resend() {
    setError('');
    try {
      await api('/auth/resend-verification', { method: 'POST' });
      setMessage('Verification link sent. Check your backend terminal in dev mode.');
    } catch (e) {
      setError(e.message);
    }
  }

  async function respond(id, choice) {
    setError('');
    try {
      const data = await api(`/invitations/${id}/${choice}`, { method: 'POST' });
      await refreshShell();
      if (choice === 'accept') {
        navigate(`/patients/${data.patientId}`);
      } else {
        setInvitations((list) => list.filter((i) => i.id !== id));
        setMessage('Invitation declined.');
      }
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Invitations</h1>
          <p className="page-subtitle">Pending care group requests sent to {user.email}.</p>
        </div>
      </div>

      {message && <div className="banner banner-success mb-3" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{message}</span></div></div>}
      {error && <div className="banner banner-danger mb-3" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}

      {!user.emailVerified ? (
        <Card>
          <EmptyState
            icon={Icon.Mail}
            title="Verify your email first"
            description="To protect patient privacy, you must confirm you own this email address before viewing or accepting invitations."
            action={<Button onClick={resend}>Send verification link</Button>}
          />
        </Card>
      ) : loading ? (
        <p className="muted">Loading invitations…</p>
      ) : invitations.length === 0 ? (
        <Card>
          <EmptyState
            icon={Icon.Mail}
            title="No pending invitations"
            description="When a family member invites you to help care for someone, their request will appear here."
          />
        </Card>
      ) : (
        <div className="stack">
          {invitations.map((i) => (
            <Card key={i.id}>
              <div className="row-between">
                <div>
                  <div className="row-inline">
                    <h3 className="card-title">{i.patientName}</h3>
                    <Badge status={i.role} />
                  </div>
                  <p className="muted small mt-1">
                    <strong>{i.invitedBy}</strong> invited you to join this care group.
                  </p>
                </div>
                <div className="row-inline">
                  <Button onClick={() => respond(i.id, 'accept')}>
                    <Icon.Check size={15} /> Accept
                  </Button>
                  <Button variant="secondary" onClick={() => respond(i.id, 'reject')}>Decline</Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
