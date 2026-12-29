import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Modal from '../../components/ui/Modal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function ScheduleBuilder({ value, onChange }) {
  function updateSlot(index, patch) {
    const times = value.times.map((t, i) => (i === index ? { ...t, ...patch } : t));
    onChange({ ...value, times });
  }
  function addSlot() {
    onChange({ ...value, times: [...value.times, { localTime: '20:00', doseAmount: value.times[0]?.doseAmount || '1 tablet' }] });
  }
  function removeSlot(index) {
    onChange({ ...value, times: value.times.filter((_, i) => i !== index) });
  }
  function toggleDay(day) {
    const has = value.daysOfWeek.includes(day);
    onChange({ ...value, daysOfWeek: has ? value.daysOfWeek.filter((d) => d !== day) : [...value.daysOfWeek, day].sort() });
  }

  return (
    <div className="form-stack">
      <div className="grid-2">
        <Field label="Frequency" as="select" value={value.frequency} onChange={(e) => onChange({ ...value, frequency: e.target.value })}>
          <option value="DAILY">Every day</option>
          <option value="SPECIFIC_DAYS">Specific days of week</option>
          <option value="EVERY_N_DAYS">Every N days</option>
          <option value="AS_NEEDED">As needed (PRN)</option>
        </Field>
        {value.frequency === 'EVERY_N_DAYS' && (
          <Field label="Repeat every (days)" type="number" min={1} max={365} value={value.intervalDays}
            onChange={(e) => onChange({ ...value, intervalDays: Number(e.target.value) || 2 })} />
        )}
      </div>

      {value.frequency === 'SPECIFIC_DAYS' && (
        <div className="field">
          <span className="field-label">Days of week</span>
          <div className="day-chips">
            {DAY_LABELS.map((lbl, idx) => (
              <button key={lbl} type="button" className={`day-chip ${value.daysOfWeek.includes(idx) ? 'active' : ''}`}
                onClick={() => toggleDay(idx)}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {value.frequency !== 'AS_NEEDED' && (
        <div className="form-stack" style={{ gap: 8 }}>
          <div className="row-between">
            <span className="field-label">Times & dose amounts</span>
            <Button variant="ghost" size="sm" onClick={addSlot}><Icon.Plus size={14} /> Add time</Button>
          </div>
          {value.times.map((slot, idx) => (
            <div key={idx} className="row-inline" style={{ flexWrap: 'nowrap' }}>
              <input type="time" aria-label="Time" required value={slot.localTime}
                onChange={(e) => updateSlot(idx, { localTime: e.target.value })}
                style={{ width: 130, minHeight: 40, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--line-strong)', font: 'inherit' }} />
              <input type="text" aria-label="Dose amount" required placeholder="e.g. 1 tablet" value={slot.doseAmount}
                onChange={(e) => updateSlot(idx, { doseAmount: e.target.value })}
                style={{ flex: 1, minHeight: 40, padding: '6px 12px', borderRadius: 8, border: '1px solid var(--line-strong)', font: 'inherit' }} />
              {value.times.length > 1 && (
                <button type="button" className="icon-btn" aria-label="Remove time" onClick={() => removeSlot(idx)}>
                  <Icon.Trash size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid-2">
        <Field label="Start date (optional)" type="date" value={value.startDate}
          onChange={(e) => onChange({ ...value, startDate: e.target.value })} />
        <Field label="End date (optional)" type="date" value={value.endDate}
          onChange={(e) => onChange({ ...value, endDate: e.target.value })} />
      </div>
    </div>
  );
}

const DEFAULT_SCHEDULE = {
  frequency: 'DAILY',
  intervalDays: 2,
  daysOfWeek: [1, 3, 5],
  startDate: '',
  endDate: '',
  times: [{ localTime: '08:00', doseAmount: '1 tablet' }],
};

export default function MedicationsTab({ patient, permissions }) {
  const canManage = permissions.includes('MANAGE_MEDICATIONS') && !patient.archivedAt;
  const canSchedule = permissions.includes('MANAGE_SCHEDULES') && !patient.archivedAt;
  const [meds, setMeds] = useState(null);
  const [filter, setFilter] = useState('ACTIVE');
  const [addOpen, setAddOpen] = useState(false);
  const [scheduleFor, setScheduleFor] = useState(null);
  const [editFor, setEditFor] = useState(null);
  const [scheduleDraft, setScheduleDraft] = useState(DEFAULT_SCHEDULE);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await api(`/patients/${patient.id}/medications`);
    setMeds(res.medications);
  }, [patient.id]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  function cleanSchedulePayload(s) {
    return {
      frequency: s.frequency,
      intervalDays: s.frequency === 'EVERY_N_DAYS' ? s.intervalDays : null,
      daysOfWeek: s.frequency === 'SPECIFIC_DAYS' ? s.daysOfWeek : null,
      ...(s.startDate ? { startDate: s.startDate } : {}),
      endDate: s.endDate || null,
      times: s.frequency === 'AS_NEEDED' ? [] : s.times,
    };
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    const formData = Object.fromEntries(new FormData(e.target));
    try {
      await api(`/patients/${patient.id}/medications`, {
        method: 'POST',
        body: { ...formData, schedule: cleanSchedulePayload(scheduleDraft) },
      });
      setAddOpen(false);
      setScheduleDraft(DEFAULT_SCHEDULE);
      setNotice('Medication added and upcoming doses scheduled.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReplaceSchedule(e) {
    e.preventDefault();
    setError('');
    try {
      await api(`/medications/${scheduleFor.id}/schedules`, {
        method: 'POST',
        body: cleanSchedulePayload(scheduleDraft),
      });
      setScheduleFor(null);
      setNotice('New schedule version saved. Past dose history was preserved.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleEdit(e) {
    e.preventDefault();
    setError('');
    try {
      await api(`/medications/${editFor.id}`, {
        method: 'PUT',
        body: Object.fromEntries(new FormData(e.target)),
      });
      setEditFor(null);
      setNotice('Medication details updated. Historical dose snapshots remain unchanged.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function changeStatus(med, status) {
    setError('');
    try {
      await api(`/medications/${med.id}/status`, { method: 'PATCH', body: { status } });
      setNotice(`${med.name} marked ${status.toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const visible = (meds || []).filter((m) => (filter === 'ALL' ? true : m.status === filter));

  return (
    <div className="stack">
      <div className="row-between">
        <div className="segmented">
          <button type="button" className={filter === 'ACTIVE' ? 'active' : ''} onClick={() => setFilter('ACTIVE')}>Active</button>
          <button type="button" className={filter === 'ALL' ? 'active' : ''} onClick={() => setFilter('ALL')}>All ({meds?.length ?? 0})</button>
        </div>
        {canManage && (
          <Button onClick={() => { setScheduleDraft(DEFAULT_SCHEDULE); setAddOpen(true); }}>
            <Icon.Plus size={16} /> Add medication
          </Button>
        )}
      </div>

      {error && <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {notice && <div className="banner banner-success" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{notice}</span></div></div>}

      {!meds ? (
        <p className="muted">Loading medications…</p>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={Icon.Pill}
            title="No medications in this view"
            description="Add a prescribed medicine manually or confirm one from an uploaded prescription."
            action={canManage && <Button onClick={() => { setScheduleDraft(DEFAULT_SCHEDULE); setAddOpen(true); }}><Icon.Plus size={15} /> Add medication</Button>}
          />
        </Card>
      ) : (
        <div className="stack">
          {visible.map((m) => {
            const activeSched = m.schedules?.find((s) => !s.replacedAt);
            const pastCount = (m.schedules?.length ?? 0) - (activeSched ? 1 : 0);
            return (
              <Card key={m.id}>
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <div className="row-inline">
                      <h3 className="card-title" style={{ fontSize: '1.1rem' }}>
                        {m.name} {m.strength && <span className="muted">{m.strength}</span>}
                      </h3>
                      <Badge status={m.status} />
                      {m.prescription && <Badge tone="teal">From verified Rx</Badge>}
                    </div>
                    <p className="small secondary mt-1">
                      {m.form || 'Medicine'}
                      {m.prescribedBy ? ` · Prescribed by ${m.prescribedBy}` : ''}
                      {m.instructions ? ` · ${m.instructions}` : ''}
                    </p>
                    {activeSched && (
                      <div className="row-inline mt-2">
                        {activeSched.frequency === 'AS_NEEDED' ? (
                          <Badge tone="slate">As needed (PRN)</Badge>
                        ) : (
                          activeSched.times.map((t) => (
                            <Badge key={t.id} tone="teal">
                              <Icon.Clock size={12} /> {t.localTime} · {t.doseAmount}
                            </Badge>
                          ))
                        )}
                        {activeSched.frequency === 'SPECIFIC_DAYS' && (
                          <span className="tiny muted">({(activeSched.daysOfWeek || []).map((d) => DAY_LABELS[d]).join(', ')})</span>
                        )}
                        {activeSched.frequency === 'EVERY_N_DAYS' && (
                          <span className="tiny muted">(Every {activeSched.intervalDays} days)</span>
                        )}
                        {pastCount > 0 && <span className="tiny muted">· {pastCount} previous schedule version(s)</span>}
                      </div>
                    )}
                  </div>
                  <div className="row-inline">
                    {canSchedule && (
                      <Button variant="secondary" size="sm" onClick={() => {
                        setScheduleDraft({
                          frequency: activeSched?.frequency || 'DAILY',
                          intervalDays: activeSched?.intervalDays || 2,
                          daysOfWeek: activeSched?.daysOfWeek || [1, 3, 5],
                          startDate: '',
                          endDate: activeSched?.endDate?.slice(0, 10) || '',
                          times: activeSched?.times?.length
                            ? activeSched.times.map((t) => ({ localTime: t.localTime, doseAmount: t.doseAmount }))
                            : [{ localTime: '08:00', doseAmount: '1 tablet' }],
                        });
                        setScheduleFor(m);
                      }}>
                        <Icon.Clock size={14} /> Edit schedule
                      </Button>
                    )}
                    {canManage && (
                      <Button variant="ghost" size="sm" onClick={() => setEditFor(m)}>
                        <Icon.Edit size={14} /> Edit
                      </Button>
                    )}
                    {canManage && m.status === 'ACTIVE' && (
                      <Button variant="ghost" size="sm" onClick={() => changeStatus(m, 'PAUSED')}>Pause</Button>
                    )}
                    {canManage && m.status === 'PAUSED' && (
                      <Button variant="success" size="sm" onClick={() => changeStatus(m, 'ACTIVE')}>Resume</Button>
                    )}
                    {canManage && m.status !== 'DISCONTINUED' && m.status !== 'COMPLETED' && (
                      <Button variant="danger" size="sm" onClick={() => changeStatus(m, 'DISCONTINUED')}>Stop</Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={addOpen} title="Add medication" subtitle="Creates the medication, active schedule, and upcoming doses." wide onClose={() => setAddOpen(false)}>
        <form className="form-stack" onSubmit={handleCreate}>
          <div className="grid-2">
            <Field label="Medication name" name="name" required placeholder="e.g. Metformin" />
            <Field label="Strength" name="strength" placeholder="e.g. 500mg" />
          </div>
          <div className="grid-2">
            <Field label="Form" name="form" as="select" defaultValue="tablet">
              <option value="tablet">Tablet</option>
              <option value="capsule">Capsule</option>
              <option value="syrup">Syrup</option>
              <option value="drops">Drops</option>
              <option value="injection">Injection</option>
              <option value="inhaler">Inhaler</option>
              <option value="cream">Cream / Ointment</option>
            </Field>
            <Field label="Prescribed by" name="prescribedBy" placeholder="e.g. Dr. Mehta" />
          </div>
          <Field label="Instructions" name="instructions" placeholder="e.g. Take after dinner with water" />
          <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '4px 0' }} />
          <ScheduleBuilder value={scheduleDraft} onChange={setScheduleDraft} />
          <div className="row-inline mt-2">
            <Button type="submit">Save & generate doses</Button>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(scheduleFor)}
        title={`New schedule version · ${scheduleFor?.name ?? ''}`}
        subtitle="Only future pending doses are cancelled. Past dose history stays completely intact."
        onClose={() => setScheduleFor(null)}
      >
        <form className="form-stack" onSubmit={handleReplaceSchedule}>
          <ScheduleBuilder value={scheduleDraft} onChange={setScheduleDraft} />
          <div className="row-inline mt-2">
            <Button type="submit">Save new schedule</Button>
            <Button variant="secondary" onClick={() => setScheduleFor(null)}>Cancel</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editFor)}
        title={`Edit details · ${editFor?.name ?? ''}`}
        subtitle="Updating metadata never alters snapshots stored on historical doses."
        onClose={() => setEditFor(null)}
      >
        {editFor && (
          <form className="form-stack" onSubmit={handleEdit}>
            <div className="grid-2">
              <Field label="Medication name" name="name" required defaultValue={editFor.name} />
              <Field label="Strength" name="strength" defaultValue={editFor.strength ?? ''} />
            </div>
            <div className="grid-2">
              <Field label="Form" name="form" defaultValue={editFor.form ?? ''} />
              <Field label="Prescribed by" name="prescribedBy" defaultValue={editFor.prescribedBy ?? ''} />
            </div>
            <Field label="Instructions" name="instructions" as="textarea" defaultValue={editFor.instructions ?? ''} />
            <div className="row-inline">
              <Button type="submit">Save changes</Button>
              <Button variant="secondary" onClick={() => setEditFor(null)}>Cancel</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
