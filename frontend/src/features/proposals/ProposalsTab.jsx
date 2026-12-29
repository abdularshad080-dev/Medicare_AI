import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Modal from '../../components/ui/Modal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

const TYPE_LABEL = {
  NEW_MEDICATION: 'New medication',
  CHANGE_SCHEDULE: 'Dosage / timing change',
  CHANGE_STATUS: 'Status change',
};

export default function ProposalsTab({ patient, permissions, role }) {
  const canPropose = permissions.includes('WRITE_CLINICAL_NOTES') && !patient.archivedAt;
  const canApprove = (role === 'PATIENT' || role === 'PRIMARY_CAREGIVER' || (role !== 'DOCTOR' && permissions.includes('MANAGE_MEDICATIONS'))) && !patient.archivedAt;

  const [proposals, setProposals] = useState(null);
  const [meds, setMeds] = useState([]);
  const [openCreate, setOpenCreate] = useState(false);
  const [propType, setPropType] = useState('NEW_MEDICATION');
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const [pRes, mRes] = await Promise.all([
      api(`/patients/${patient.id}/proposals`),
      api(`/patients/${patient.id}/medications`),
    ]);
    setProposals(pRes.proposals);
    setMeds(mRes.medications);
  }, [patient.id]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function handlePropose(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    const f = Object.fromEntries(new FormData(e.target));
    const times = (f.timesText || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((localTime) => ({ localTime, doseAmount: f.doseAmount || '1 tablet' }));

    let payload;
    if (propType === 'NEW_MEDICATION') {
      payload = {
        type: 'NEW_MEDICATION',
        name: f.name,
        strength: f.strength || null,
        form: f.form || 'tablet',
        instructions: f.instructions || null,
        reason: f.reason || undefined,
        schedule: {
          frequency: f.frequency || 'DAILY',
          times: f.frequency === 'AS_NEEDED' ? [] : times,
        },
      };
    } else if (propType === 'CHANGE_SCHEDULE') {
      payload = {
        type: 'CHANGE_SCHEDULE',
        targetMedicationId: f.targetMedicationId,
        strength: f.strength || null,
        instructions: f.instructions || null,
        reason: f.reason || undefined,
        schedule: {
          frequency: f.frequency || 'DAILY',
          times: f.frequency === 'AS_NEEDED' ? [] : times,
        },
      };
    } else {
      payload = {
        type: 'CHANGE_STATUS',
        targetMedicationId: f.targetMedicationId,
        status: f.status,
        reason: f.reason || undefined,
      };
    }

    try {
      await api(`/patients/${patient.id}/proposals`, { method: 'POST', body: payload });
      setOpenCreate(false);
      setNotice('Proposal submitted for patient review.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function act(proposalId, action, msg) {
    setBusyId(proposalId);
    setError('');
    setNotice('');
    try {
      await api(`/proposals/${proposalId}/${action}`, { method: 'POST', body: {} });
      setNotice(msg);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h2 style={{ fontSize: '1.15rem' }}>Doctor Proposals & Approvals</h2>
          <p className="muted small">Doctors propose prescription or schedule changes; the patient reviews and approves before anything becomes active.</p>
        </div>
        {canPropose && (
          <Button onClick={() => setOpenCreate(true)}>
            <Icon.Plus size={16} /> Propose change
          </Button>
        )}
      </div>

      {error && <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {notice && <div className="banner banner-success" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{notice}</span></div></div>}

      {!proposals ? (
        <p className="muted">Loading proposals…</p>
      ) : proposals.length === 0 ? (
        <Card>
          <EmptyState
            icon={Icon.Shield}
            title="No medication proposals yet"
            description="When a doctor proposes a new medication or dosage change, it will appear here for patient approval."
            action={canPropose && <Button onClick={() => setOpenCreate(true)}><Icon.Plus size={15} /> Propose change</Button>}
          />
        </Card>
      ) : (
        <div className="stack">
          {proposals.map((p) => {
            const d = p.proposedData || {};
            const medName = p.type === 'NEW_MEDICATION'
              ? `${d.name}${d.strength ? ` ${d.strength}` : ''}`
              : `${p.targetMedication?.name || 'Medication'}${d.strength ? ` → ${d.strength}` : ''}`;

            return (
              <Card key={p.id}>
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <div className="row-inline">
                      <Badge status={p.status === 'APPROVED' ? 'TAKEN' : p.status === 'REJECTED' ? 'MISSED' : p.status === 'CANCELLED' ? 'SKIPPED' : 'PENDING'}>
                        {p.status}
                      </Badge>
                      <Badge tone="blue">{TYPE_LABEL[p.type] || p.type}</Badge>
                      <span className="bold" style={{ fontSize: '1.05rem' }}>{medName}</span>
                    </div>
                    <div className="small secondary mt-2">
                      Proposed by <strong>{p.proposedBy?.fullName}</strong> · {new Date(p.createdAt).toLocaleString()}
                    </div>
                    {p.reason && <p className="small mt-1"><strong>Clinical reason:</strong> {p.reason}</p>}
                    {d.schedule && (
                      <div className="row-inline mt-2">
                        {d.schedule.frequency === 'AS_NEEDED' ? (
                          <Badge tone="slate">As needed (PRN)</Badge>
                        ) : (
                          (d.schedule.times || []).map((t, i) => (
                            <Badge key={i} tone="teal"><Icon.Clock size={12} /> {t.localTime} · {t.doseAmount}</Badge>
                          ))
                        )}
                      </div>
                    )}
                    {p.type === 'CHANGE_STATUS' && (
                      <div className="mt-2"><Badge status={d.status}>Target status: {d.status}</Badge></div>
                    )}
                    {p.reviewedBy && (
                      <div className="tiny muted mt-2">
                        Reviewed by {p.reviewedBy.fullName} on {new Date(p.reviewedAt).toLocaleString()}
                      </div>
                    )}
                  </div>

                  {p.status === 'PENDING' && (
                    <div className="row-inline">
                      {canApprove && (
                        <>
                          <Button variant="success" size="sm" disabled={busyId === p.id}
                            onClick={() => act(p.id, 'approve', 'Proposal approved and schedule activated.')}>
                            <Icon.Check size={14} /> Approve
                          </Button>
                          <Button variant="danger" size="sm" disabled={busyId === p.id}
                            onClick={() => act(p.id, 'reject', 'Proposal rejected. Current schedule unchanged.')}>
                            Reject
                          </Button>
                        </>
                      )}
                      {canPropose && !canApprove && (
                        <Button variant="ghost" size="sm" disabled={busyId === p.id}
                          onClick={() => act(p.id, 'cancel', 'Proposal cancelled.')}>
                          Cancel
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={openCreate} title="Propose medication change" subtitle="The patient must approve this request before any schedule changes." onClose={() => setOpenCreate(false)}>
        <form className="form-stack" onSubmit={handlePropose}>
          <Field label="Proposal type" as="select" value={propType} onChange={(e) => setPropType(e.target.value)}>
            <option value="NEW_MEDICATION">Add new medication</option>
            {meds.length > 0 && <option value="CHANGE_SCHEDULE">Change dosage / timing</option>}
            {meds.length > 0 && <option value="CHANGE_STATUS">Pause / resume / discontinue</option>}
          </Field>

          {propType !== 'NEW_MEDICATION' && (
            <Field label="Target medication" name="targetMedicationId" as="select" required>
              {meds.map((m) => (
                <option key={m.id} value={m.id}>{m.name} {m.strength || ''} ({m.status})</option>
              ))}
            </Field>
          )}

          {propType === 'NEW_MEDICATION' && (
            <div className="grid-2">
              <Field label="Medication name" name="name" required placeholder="e.g. Atorvastatin" />
              <Field label="Form" name="form" as="select" defaultValue="tablet">
                <option value="tablet">Tablet</option>
                <option value="capsule">Capsule</option>
                <option value="syrup">Syrup</option>
                <option value="injection">Injection</option>
              </Field>
            </div>
          )}

          {propType !== 'CHANGE_STATUS' && (
            <>
              <div className="grid-2">
                <Field label="Strength" name="strength" placeholder="e.g. 20mg" />
                <Field label="Dose amount" name="doseAmount" required defaultValue="1 tablet" />
              </div>
              <div className="grid-2">
                <Field label="Frequency" name="frequency" as="select" defaultValue="DAILY">
                  <option value="DAILY">Daily</option>
                  <option value="AS_NEEDED">As needed (PRN)</option>
                </Field>
                <Field label="Times (24h, comma-separated)" name="timesText" defaultValue="21:00" placeholder="08:00, 20:00" />
              </div>
              <Field label="Instructions" name="instructions" placeholder="e.g. Take after dinner" />
            </>
          )}

          {propType === 'CHANGE_STATUS' && (
            <Field label="Proposed status" name="status" as="select" defaultValue="PAUSED">
              <option value="PAUSED">Pause</option>
              <option value="DISCONTINUED">Discontinue</option>
              <option value="ACTIVE">Resume active</option>
            </Field>
          )}

          <Field label="Clinical reason for patient" name="reason" as="textarea" rows={2} placeholder="Explain why you recommend this update…" />

          <div className="row-inline">
            <Button type="submit">Submit for patient approval</Button>
            <Button variant="secondary" onClick={() => setOpenCreate(false)}>Cancel</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
