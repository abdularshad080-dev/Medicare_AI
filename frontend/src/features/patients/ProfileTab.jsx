import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import PatientForm from './PatientForm.jsx';
import PatientDetails from './PatientDetails.jsx';

export default function ProfileTab({ patient, permissions, onUpdated }) {
  const canEdit = permissions.includes('EDIT_PATIENT') && !patient.archivedAt;
  const canWriteNotes = permissions.includes('WRITE_CLINICAL_NOTES') && !patient.archivedAt;
  const [notes, setNotes] = useState([]);
  const [consents, setConsents] = useState([]);
  const [prefs, setPrefs] = useState({ pushEnabled: true, dailySummary: false });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [archiveModal, setArchiveModal] = useState(false);

  const loadExtras = useCallback(async () => {
    const [nRes, cRes, pRes] = await Promise.all([
      api(`/patients/${patient.id}/clinical-notes`).catch(() => ({ notes: [] })),
      api(`/patients/${patient.id}/consents`).catch(() => ({ consents: [] })),
      api(`/patients/${patient.id}/notification-preferences`).catch(() => ({ preference: { pushEnabled: true, dailySummary: false } })),
    ]);
    setNotes(nRes.notes);
    setConsents(cRes.consents);
    setPrefs(pRes.preference);
  }, [patient.id]);

  useEffect(() => {
    loadExtras();
  }, [loadExtras]);

  async function saveProfile(values) {
    await api(`/patients/${patient.id}`, { method: 'PUT', body: values });
    await onUpdated();
  }

  async function mutate(fn, okMsg = '') {
    setError('');
    setNotice('');
    try {
      await fn();
      await Promise.all([onUpdated(), loadExtras()]);
      if (okMsg) setNotice(okMsg);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="stack">
      {error && <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {notice && <div className="banner banner-success" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{notice}</span></div></div>}

      <div className="grid-main-side">
        <div className="stack">
          <Card title="Patient details" subtitle={canEdit ? 'Edit demographics, blood group, and time zone.' : 'Read-only view based on your permissions.'}>
            {canEdit ? <PatientForm patient={patient} submitLabel="Save changes" onSubmit={saveProfile} /> : <PatientDetails patient={patient} />}
          </Card>

          <Card title="Allergies" subtitle="Shown on the emergency card and to the read-only AI assistant.">
            {patient.allergies?.length > 0 && (
              <div className="stack-sm mb-3">
                {patient.allergies.map((a) => (
                  <div key={a.id} className="banner banner-danger">
                    <div className="banner-body">
                      <Icon.AlertTriangle size={16} />
                      <div><strong>{a.substance}</strong>{a.reaction && <div className="tiny">{a.reaction}</div>}</div>
                    </div>
                    {canEdit && (
                      <button type="button" className="icon-btn" aria-label={`Remove ${a.substance}`}
                        onClick={() => mutate(() => api(`/patients/${patient.id}/allergies/${a.id}`, { method: 'DELETE' }), 'Allergy removed.')}>
                        <Icon.Trash size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canEdit && (
              <form className="form-stack" onSubmit={(e) => {
                e.preventDefault();
                const form = e.target;
                const body = Object.fromEntries(new FormData(form));
                mutate(async () => {
                  await api(`/patients/${patient.id}/allergies`, { method: 'POST', body });
                  form.reset();
                }, 'Allergy recorded.');
              }}>
                <div className="grid-2">
                  <Field label="Substance" name="substance" required placeholder="e.g. Penicillin" />
                  <Field label="Reaction (optional)" name="reaction" placeholder="e.g. Rash" />
                </div>
                <div><Button type="submit" variant="secondary" size="sm"><Icon.Plus size={14} /> Add allergy</Button></div>
              </form>
            )}
          </Card>

          <Card title="Medical conditions">
            {patient.conditions?.length > 0 && (
              <div className="stack-sm mb-3">
                {patient.conditions.map((c) => (
                  <div key={c.id} className="row-between" style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)' }}>
                    <div>
                      <div className="bold small">{c.name}</div>
                      {c.notes && <div className="tiny muted">{c.notes}</div>}
                    </div>
                    {canEdit && (
                      <button type="button" className="icon-btn" aria-label={`Remove ${c.name}`}
                        onClick={() => mutate(() => api(`/patients/${patient.id}/conditions/${c.id}`, { method: 'DELETE' }))}>
                        <Icon.Trash size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canEdit && (
              <form className="form-stack" onSubmit={(e) => {
                e.preventDefault();
                const form = e.target;
                const body = Object.fromEntries(new FormData(form));
                mutate(async () => {
                  await api(`/patients/${patient.id}/conditions`, { method: 'POST', body });
                  form.reset();
                }, 'Condition recorded.');
              }}>
                <div className="grid-2">
                  <Field label="Condition" name="name" required placeholder="e.g. Hypertension" />
                  <Field label="Notes (optional)" name="notes" placeholder="e.g. Managed with diet & medication" />
                </div>
                <div><Button type="submit" variant="secondary" size="sm"><Icon.Plus size={14} /> Add condition</Button></div>
              </form>
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title="Emergency contacts" subtitle="Priority order for quick calling.">
            {patient.emergencyContacts?.length > 0 && (
              <div className="stack-sm mb-3">
                {patient.emergencyContacts.map((c) => (
                  <div key={c.id} className="row-between" style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid var(--line)' }}>
                    <div>
                      <div className="bold small">{c.name} · <span className="muted">{c.relation}</span></div>
                      <a href={`tel:${c.phone}`} className="tiny tnum">{c.phone}</a>
                    </div>
                    {canEdit && (
                      <button type="button" className="icon-btn" aria-label={`Remove ${c.name}`}
                        onClick={() => mutate(() => api(`/patients/${patient.id}/emergency-contacts/${c.id}`, { method: 'DELETE' }))}>
                        <Icon.Trash size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canEdit && (
              <form className="form-stack" onSubmit={(e) => {
                e.preventDefault();
                const form = e.target;
                const body = Object.fromEntries(new FormData(form));
                mutate(async () => {
                  await api(`/patients/${patient.id}/emergency-contacts`, { method: 'POST', body });
                  form.reset();
                }, 'Emergency contact added.');
              }}>
                <Field label="Name" name="name" required placeholder="e.g. Priya Rao" />
                <div className="grid-2">
                  <Field label="Relation" name="relation" required placeholder="Daughter" />
                  <Field label="Phone" name="phone" required placeholder="+91 98765 43210" />
                </div>
                <div><Button type="submit" variant="secondary" size="sm"><Icon.Plus size={14} /> Add contact</Button></div>
              </form>
            )}
          </Card>

          <Card title="Clinical notes" subtitle="Observations written by authorized doctors.">
            {canWriteNotes && (
              <form className="form-stack mb-3" onSubmit={(e) => {
                e.preventDefault();
                const form = e.target;
                const body = Object.fromEntries(new FormData(form));
                mutate(async () => {
                  await api(`/patients/${patient.id}/clinical-notes`, { method: 'POST', body });
                  form.reset();
                }, 'Clinical note saved.');
              }}>
                <Field as="textarea" name="body" rows={3} required placeholder="Add a clinical observation or follow-up note…" />
                <div><Button type="submit" size="sm"><Icon.Plus size={14} /> Post note</Button></div>
              </form>
            )}
            {notes.length === 0 ? (
              <p className="tiny muted">No clinical notes yet.</p>
            ) : (
              <div className="stack-sm">
                {notes.map((n) => (
                  <div key={n.id} style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--surface-subtle)', border: '1px solid var(--line)' }}>
                    <p className="small">{n.body}</p>
                    <div className="tiny muted mt-1">{n.author.fullName} · {new Date(n.createdAt).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Your alert preferences">
            <div className="stack-sm">
              <label className="check">
                <input
                  type="checkbox"
                  checked={prefs.pushEnabled}
                  disabled={Boolean(patient.archivedAt)}
                  onChange={(e) => {
                    const next = { ...prefs, pushEnabled: e.target.checked };
                    setPrefs(next);
                    mutate(() => api(`/patients/${patient.id}/notification-preferences`, { method: 'PUT', body: next }), 'Preferences updated.');
                  }}
                />
                <span>Enable push reminders on my devices</span>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={prefs.dailySummary}
                  disabled={Boolean(patient.archivedAt)}
                  onChange={(e) => {
                    const next = { ...prefs, dailySummary: e.target.checked };
                    setPrefs(next);
                    mutate(() => api(`/patients/${patient.id}/notification-preferences`, { method: 'PUT', body: next }), 'Preferences updated.');
                  }}
                />
                <span>Include daily care summary digest</span>
              </label>
              {canEdit && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={Boolean(patient.showMedicineInPush)}
                    onChange={(e) =>
                      mutate(
                        () => api(`/patients/${patient.id}`, {
                          method: 'PUT',
                          body: { fullName: patient.fullName, showMedicineInPush: e.target.checked },
                        }),
                        'Push notification privacy preference updated.',
                      )
                    }
                  />
                  <span>Show medication name, dose & time on phone push notifications (uncheck for generic lock-screen text)</span>
                </label>
              )}
            </div>
          </Card>

          {consents.length > 0 && (
            <Card title="Consent log">
              <div className="stack-sm">
                {consents.map((c) => (
                  <div key={c.id} className="tiny secondary">
                    <Badge tone="teal">{c.purpose.replaceAll('_', ' ')}</Badge>{' '}
                    Recorded by {c.recordedBy.fullName} on {new Date(c.grantedAt).toLocaleDateString()} ({c.noticeVersion})
                  </div>
                ))}
              </div>
            </Card>
          )}

          {permissions.includes('EDIT_PATIENT') && (
            <Card title={patient.archivedAt ? 'Restore profile' : 'Archive profile'}
              subtitle={patient.archivedAt
                ? 'Restoring makes this profile active again so new doses can be scheduled.'
                : 'Archiving hides the profile from daily lists and cancels future pending doses without deleting history.'}>
              {patient.archivedAt ? (
                <Button variant="primary" onClick={() => mutate(() => api(`/patients/${patient.id}/restore`, { method: 'POST' }), 'Patient profile restored.')}>
                  <Icon.Refresh size={15} /> Restore profile
                </Button>
              ) : (
                <Button variant="danger" onClick={() => setArchiveModal(true)}>
                  <Icon.Archive size={15} /> Archive profile
                </Button>
              )}
            </Card>
          )}
        </div>
      </div>

      <Modal open={archiveModal} title={`Archive ${patient.fullName}?`}
        subtitle="Past logs and prescriptions are preserved. Future pending doses and reminders will be cancelled."
        onClose={() => setArchiveModal(false)}>
        <div className="row-inline">
          <Button variant="danger" onClick={async () => {
            setArchiveModal(false);
            await mutate(() => api(`/patients/${patient.id}/archive`, { method: 'POST' }), 'Profile archived.');
          }}>
            Yes, archive profile
          </Button>
          <Button variant="secondary" onClick={() => setArchiveModal(false)}>Cancel</Button>
        </div>
      </Modal>
    </div>
  );
}
