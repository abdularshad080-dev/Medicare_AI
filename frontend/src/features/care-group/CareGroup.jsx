import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import MemberRow from './MemberRow.jsx';

const formatLabel = (text) => text.toLowerCase().replaceAll('_', ' ');

export default function CareGroup({ patientId, myPermissions }) {
  const [group, setGroup] = useState(null);
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(null);
  const base = `/patients/${patientId}`;

  const load = useCallback(async () => setGroup(await api(`${base}/care-group`)), [base]);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function run(action, okMsg = '') {
    setError('');
    setSuccess('');
    try {
      await action();
      await load();
      if (okMsg) setSuccess(okMsg);
    } catch (e) {
      setError(e.message);
    }
  }

  function handleInvite(event) {
    event.preventDefault();
    const form = event.target;
    const body = Object.fromEntries(new FormData(form));
    run(async () => {
      const { token } = await api(`${base}/invitations`, { method: 'POST', body });
      setLink(`${window.location.origin}/invite#${token}`);
      setCopied(false);
      form.reset();
    }, 'Invitation created. Link also logged to the dev email outbox.');
  }

  async function copyLink() {
    await navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="stack">
      {error && <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {success && <div className="banner banner-success" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{success}</span></div></div>}

      <div className="grid-main-side">
        <div className="stack">
          <Card noPad title="Care team members" subtitle="Click any member to adjust granular per-patient permissions.">
            {!group ? (
              <div style={{ padding: 20 }} className="muted">Loading team…</div>
            ) : (
              group.members.map((m) => (
                <MemberRow
                  key={m.id}
                  member={m}
                  myPermissions={myPermissions}
                  onSave={(permissions) =>
                    run(() => api(`${base}/members/${m.id}`, { method: 'PUT', body: { permissions } }), `Updated permissions for ${m.fullName}.`)
                  }
                  onRequestRemove={(member) => setConfirmRemove(member)}
                />
              ))
            )}
          </Card>

          {group && group.invitations.length > 0 && (
            <Card noPad title="Invitation history" subtitle="Recent pending, accepted, expired, and removed invitations.">
              {group.invitations.map((i) => (
                <div key={i.id} className="list-row">
                  <div>
                    <div className="bold small">{i.email}</div>
                    <div className="tiny muted">{formatLabel(i.role)}</div>
                  </div>
                  <div className="row-inline">
                    <Badge status={i.status} />
                    {i.status === 'PENDING' && (
                      <Button variant="ghost" size="sm" onClick={() => run(() => api(`${base}/invitations/${i.id}`, { method: 'DELETE' }), 'Invitation cancelled.')}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          )}
        </div>

        <div className="stack">
          <Card title="Invite someone" subtitle="They must verify their email before joining.">
            <form className="form-stack" onSubmit={handleInvite}>
              <Field label="Email address" name="email" type="email" required placeholder="family.or.doctor@example.com" />
              <Field label="Starting role preset" name="role" as="select" defaultValue="FAMILY_CAREGIVER"
                hint="Role sets initial permissions only; you can customise them afterward.">
                <option value="FAMILY_CAREGIVER">Family caregiver</option>
                <option value="DOCTOR">Doctor</option>
              </Field>
              <Button type="submit"><Icon.UserPlus size={15} /> Create invitation</Button>
            </form>
            {link && (
              <div className="mt-3">
                <div className="field-label mb-2">Private invite link (expires in 7 days)</div>
                <div className="copy-box">
                  <input value={link} readOnly onFocus={(e) => e.target.select()} aria-label="Invite link" />
                  <Button variant="secondary" size="sm" onClick={copyLink}>
                    <Icon.Copy size={14} /> {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {group && (
            <Card noPad title="Recent audit log" subtitle="Immutable trail of care-group and clinical events.">
              <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                {group.activity.map((a) => (
                  <div key={a.id} className="list-row">
                    <div>
                      <div className="small bold" style={{ textTransform: 'capitalize' }}>{formatLabel(a.action)}</div>
                      <div className="tiny muted">{a.actor?.fullName || 'System'}</div>
                    </div>
                    <span className="tiny muted tnum">{new Date(a.createdAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(confirmRemove)}
        title="Remove member from care group?"
        subtitle={confirmRemove ? `${confirmRemove.fullName} will lose access immediately on their next request.` : ''}
        onClose={() => setConfirmRemove(null)}
      >
        <div className="row-inline">
          <Button
            variant="danger"
            onClick={async () => {
              const member = confirmRemove;
              setConfirmRemove(null);
              await run(() => api(`${base}/members/${member.id}`, { method: 'DELETE' }), `${member.fullName} was removed.`);
            }}
          >
            Yes, remove access
          </Button>
          <Button variant="secondary" onClick={() => setConfirmRemove(null)}>Cancel</Button>
        </div>
      </Modal>
    </div>
  );
}
