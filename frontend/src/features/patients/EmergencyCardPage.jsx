import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

export default function EmergencyCardPage() {
  const { id } = useParams();
  const [patient, setPatient] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/patients/${id}/emergency`).then((d) => setPatient(d.patient)).catch((e) => setError(e.message));
  }, [id]);

  if (error) return <div className="banner banner-danger" role="alert">{error}</div>;
  if (!patient) return <p className="muted">Loading emergency card…</p>;

  return (
    <div className="stack">
      <div className="row-between no-print">
        <Link to={`/patients/${id}`} className="back-link"><Icon.ArrowLeft size={15} /> Back to {patient.fullName}</Link>
        <Button variant="secondary" onClick={() => window.print()}><Icon.Printer size={15} /> Print / Save PDF</Button>
      </div>

      <div className="emergency-hero">
        <div className="row-between">
          <div>
            <Badge tone="red">Emergency Information Card</Badge>
            <h1 style={{ fontSize: '2rem', marginTop: 10 }}>{patient.fullName}</h1>
            <p className="secondary mt-1">
              {patient.dateOfBirth ? `DOB: ${patient.dateOfBirth.slice(0, 10)}` : 'DOB not recorded'}
              {patient.gender ? ` · ${patient.gender}` : ''}
              {patient.phone ? ` · ${patient.phone}` : ''}
            </p>
          </div>
          <div style={{ textAlign: 'center', padding: '12px 20px', background: '#fff', border: '2px solid var(--red-border)', borderRadius: 14 }}>
            <div className="tiny muted bold">BLOOD GROUP</div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--red)' }}>{patient.bloodGroup || '—'}</div>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <Card title="Allergies" subtitle="Critical sensitivities to flag immediately.">
          {patient.allergies.length === 0 ? (
            <p className="muted small">No allergies recorded.</p>
          ) : (
            <div className="stack-sm">
              {patient.allergies.map((a) => (
                <div key={a.id} className="banner banner-danger">
                  <div className="banner-body">
                    <Icon.AlertTriangle size={16} />
                    <div><strong>{a.substance}</strong>{a.reaction && <div className="tiny">{a.reaction}</div>}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Emergency contacts" subtitle="Ordered by call priority.">
          {patient.emergencyContacts.length === 0 ? (
            <p className="muted small">No emergency contacts recorded.</p>
          ) : (
            <div className="stack-sm">
              {patient.emergencyContacts.map((c) => (
                <div key={c.id} className="row-between" style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)' }}>
                  <div>
                    <div className="bold">{c.name} <span className="tiny muted">({c.relation})</span></div>
                    <div className="small muted tnum">{c.phone}</div>
                  </div>
                  <a href={`tel:${c.phone}`} className="btn btn-primary btn-sm no-print">
                    <Icon.Phone size={14} /> Call
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card noPad title="Active medications" subtitle="Current prescribed medicines on file.">
        {patient.medications.length === 0 ? (
          <div style={{ padding: 20 }} className="muted small">No active medications recorded.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Medication</th><th>Strength</th><th>Schedule</th><th>Instructions</th></tr></thead>
              <tbody>
                {patient.medications.map((m) => {
                  const sched = m.schedules?.[0];
                  const times = sched?.times?.map((t) => `${t.localTime} (${t.doseAmount})`).join(', ');
                  return (
                    <tr key={m.id}>
                      <td className="bold">{m.name}</td>
                      <td>{m.strength || '—'}</td>
                      <td className="tnum">{times || (sched?.frequency === 'AS_NEEDED' ? 'As needed' : '—')}</td>
                      <td>{m.instructions || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid-2">
        <Card title="Ongoing conditions">
          {patient.conditions.length === 0 ? (
            <p className="muted small">None recorded.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {patient.conditions.map((c) => (
                <li key={c.id} className="small"><strong>{c.name}</strong>{c.notes ? ` — ${c.notes}` : ''}</li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Care notes">
          <p className="small secondary">{patient.careNotes || 'No extra care notes.'}</p>
        </Card>
      </div>
    </div>
  );
}
