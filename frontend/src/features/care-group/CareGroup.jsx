import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import MemberRow from './MemberRow.jsx';

const label = (text) => text.toLowerCase().replaceAll('_', ' ');

export default function CareGroup({ patientId, myPermissions }) {
  const [group, setGroup] = useState(null);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const base = `/patients/${patientId}`;

  const load = useCallback(async () => setGroup(await api(`${base}/care-group`)), [base]);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  // Runs a change, then reloads so the screen matches the server.
  async function run(action) {
    setError('');
    try {
      await action();
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  function handleInvite(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.target));
    run(async () => {
      const { token } = await api(`${base}/invitations`, { method: 'POST', body });
      setLink(`${window.location.origin}/invite#${token}`);
    });
  }

  return (
    <>
      <h2>Care group</h2>
      {error && <p role="alert" className="error">{error}</p>}
      {group && (
        <Card>
          {group.members.map((m) => (
            <MemberRow key={m.id} member={m} myPermissions={myPermissions}
              onSave={(permissions) => run(() => api(`${base}/members/${m.id}`, { method: 'PUT', body: { permissions } }))}
              onRemove={() => window.confirm(`Remove ${m.fullName}?`)
                && run(() => api(`${base}/members/${m.id}`, { method: 'DELETE' }))} />
          ))}
          {group.invitations.map((i) => (
            <div key={i.id} className="row">
              <span>{i.email} (invited)</span>
              <button type="button" className="link"
                onClick={() => run(() => api(`${base}/invitations/${i.id}`, { method: 'DELETE' }))}>Cancel</button>
            </div>
          ))}
        </Card>
      )}
      <Card>
        <form onSubmit={handleInvite}>
          <Field label="Their email" name="email" type="email" required />
          <Field label="Role" name="role" as="select">
            <option value="FAMILY_CAREGIVER">Family caregiver</option>
            <option value="DOCTOR">Doctor</option>
          </Field>
          <Button type="submit">Create invitation</Button>
        </form>
        {link && <Field label="Send this link privately. It expires in 7 days." value={link} readOnly
          onFocus={(e) => e.target.select()} />}
      </Card>
      {group && (
        <details>
          <summary>Recent activity</summary>
          {group.activity.map((a) => (
            <p key={a.id}>{a.actor?.fullName}: {label(a.action)}, {new Date(a.createdAt).toLocaleString()}</p>
          ))}
        </details>
      )}
    </>
  );
}
