import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Modal from '../../components/ui/Modal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import PatientForm from './PatientForm.jsx';
import { useAppShell } from '../../layouts/AppLayout.jsx';

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'P';
}

function calcAge(dob) {
  if (!dob) return null;
  const d = new Date(dob);
  const diff = Date.now() - d.getTime();
  return Math.max(0, Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000)));
}

export default function PatientsPage() {
  const { refreshShell } = useAppShell();
  const [patients, setPatients] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = useCallback(async () => {
    const res = await api(`/patients${showArchived ? '?archived=true' : ''}`);
    setPatients(res.patients);
  }, [showArchived]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function addPatient(values) {
    const { patient } = await api('/patients', { method: 'POST', body: values });
    await refreshShell();
    setAddOpen(false);
    navigate(`/patients/${patient.id}`);
  }

  const filtered = (patients || []).filter((p) =>
    p.fullName.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>People you care for</h1>
          <p className="page-subtitle">Each profile keeps medications, prescriptions, permissions, and history isolated.</p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" size="sm" onClick={() => setShowArchived((v) => !v)}>
            <Icon.Archive size={15} /> {showArchived ? 'Hide archived' : 'Show archived'}
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Icon.Plus size={16} /> Add person
          </Button>
        </div>
      </div>

      {error && <div className="banner banner-danger mb-3" role="alert">{error}</div>}

      {patients && patients.length > 0 && (
        <div className="mb-3" style={{ maxWidth: 360, position: 'relative' }}>
          <input
            aria-label="Search people"
            placeholder="Search by name…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              width: '100%', minHeight: 40, padding: '8px 12px 8px 36px',
              borderRadius: 8, border: '1px solid var(--line-strong)', background: 'var(--surface)', font: 'inherit',
            }}
          />
          <span style={{ position: 'absolute', left: 11, top: 11, color: 'var(--ink-muted)' }}>
            <Icon.Search size={16} />
          </span>
        </div>
      )}

      {!patients ? (
        <p className="muted">Loading people…</p>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={Icon.Users}
            title={patients.length === 0 ? 'No profiles yet' : 'No matching people'}
            description={patients.length === 0
              ? 'Create a profile for your father, mother, or anyone you help care for. They never need to create an account.'
              : 'Try a different search term or toggle archived profiles.'}
            action={patients.length === 0 && <Button onClick={() => setAddOpen(true)}><Icon.Plus size={16} /> Add the first person</Button>}
          />
        </Card>
      ) : (
        <div className="patient-grid">
          {filtered.map((p) => {
            const age = calcAge(p.dateOfBirth);
            const role = p.members?.[0]?.role;
            return (
              <Link key={p.id} to={`/patients/${p.id}`} className="patient-card">
                <div className="row-inline" style={{ alignItems: 'flex-start' }}>
                  <span className="avatar avatar-lg">{initials(p.fullName)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="bold" style={{ fontSize: '1.05rem' }}>{p.fullName}</div>
                    <div className="tiny muted mt-1">
                      {age !== null ? `${age} yrs` : 'Age not set'}
                      {p.bloodGroup ? ` · ${p.bloodGroup}` : ''}
                    </div>
                  </div>
                  {p.archivedAt ? <Badge status="SKIPPED">Archived</Badge> : role && <Badge status={role} />}
                </div>
                <div className="patient-card-stats">
                  <span><Icon.Pill size={13} /> {p._count?.medications ?? 0} active med(s)</span>
                  <span>
                    <Icon.AlertTriangle size={13} /> {p._count?.allergies ?? 0} allergy(s)
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <Modal
        open={addOpen}
        title="Add a person to care for"
        subtitle="They do not need a login or email address — caregivers can manage everything."
        onClose={() => setAddOpen(false)}
      >
        <PatientForm submitLabel="Create profile" onSubmit={addPatient} />
      </Modal>
    </>
  );
}
