import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import { useAppShell } from '../../layouts/AppLayout.jsx';

export default function TodayDosesTab({ patient, permissions, onJumpToMeds }) {
  const { refreshShell } = useAppShell();
  const canRecord = permissions.includes('RECORD_DOSES') && !patient.archivedAt;
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (targetDate) => {
    const query = targetDate ? `?date=${targetDate}` : '';
    const res = await api(`/patients/${patient.id}/doses${query}`);
    setData(res);
    if (!targetDate) setDate(res.date);
  }, [patient.id]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function act(doseId, action, body = {}, msg = '') {
    setBusyId(doseId);
    setError('');
    setNotice('');
    try {
      await api(`/doses/${doseId}/${action}`, { method: 'POST', body });
      await Promise.all([load(date), refreshShell()]);
      if (msg) setNotice(msg);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function runReminders() {
    setError('');
    setNotice('');
    try {
      const r = await api(`/patients/${patient.id}/reminders/run`, { method: 'POST' });
      await Promise.all([load(date), refreshShell()]);
      setNotice(`Reminder check complete: ${r.unconfirmed} unconfirmed, ${r.queued} queued, ${r.sent} sent.`);
    } catch (e) {
      setError(e.message);
    }
  }

  if (!data && !error) return <p className="muted">Loading schedule…</p>;

  const nextDose = data?.doses.find((d) => d.status === 'UNCONFIRMED' || d.status === 'PENDING');
  const s = data?.summary;

  return (
    <div className="stack">
      <div className="row-between">
        <div className="row-inline">
          <input
            type="date"
            aria-label="Select date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              load(e.target.value).catch((err) => setError(err.message));
            }}
            style={{
              minHeight: 38, padding: '6px 12px', borderRadius: 8,
              border: '1px solid var(--line-strong)', background: 'var(--surface)', font: 'inherit',
            }}
          />
          {data && <span className="tiny muted">Showing times in {data.timezone}</span>}
        </div>
        {!patient.archivedAt && (
          <Button variant="secondary" size="sm" onClick={runReminders}>
            <Icon.Bell size={14} /> Run reminders
          </Button>
        )}
      </div>

      {error && <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {notice && <div className="banner banner-success" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{notice}</span></div></div>}

      {s && (
        <div className="grid-4">
          <div className="stat-card">
            <div className="stat-top"><span>Taken</span><span className="stat-icon green"><Icon.CheckCircle size={15} /></span></div>
            <div className="stat-value">{s.taken}</div>
          </div>
          <div className="stat-card">
            <div className="stat-top"><span>Due / Pending</span><span className="stat-icon amber"><Icon.Clock size={15} /></span></div>
            <div className="stat-value">{s.pending}</div>
          </div>
          <div className="stat-card">
            <div className="stat-top"><span>Unconfirmed</span><span className="stat-icon orange"><Icon.AlertTriangle size={15} /></span></div>
            <div className="stat-value">{s.unconfirmed}</div>
          </div>
          <div className="stat-card">
            <div className="stat-top"><span>Missed</span><span className="stat-icon red"><Icon.X size={15} /></span></div>
            <div className="stat-value">{s.missed}</div>
          </div>
        </div>
      )}

      {nextDose && canRecord && (
        <div className="hero-dose">
          <div>
            <div className="row-inline mb-2">
              <Badge status={nextDose.status}>{nextDose.status === 'UNCONFIRMED' ? 'Unconfirmed — please check' : 'Next dose'}</Badge>
              <span className="small muted tnum">Scheduled {nextDose.localTime}</span>
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>
              {nextDose.medicationName} {nextDose.strength && <span className="muted">{nextDose.strength}</span>}
            </div>
            <div className="secondary small mt-1">
              {nextDose.doseAmount}
              {nextDose.schedule?.medication?.instructions ? ` · ${nextDose.schedule.medication.instructions}` : ''}
            </div>
          </div>
          <div className="row-inline">
            <Button variant="success" size="lg" disabled={busyId === nextDose.id}
              onClick={() => act(nextDose.id, 'confirm', {}, `${nextDose.medicationName} marked taken.`)}>
              <Icon.Check size={17} /> Mark Taken
            </Button>
            <Button variant="secondary" disabled={busyId === nextDose.id}
              onClick={() => act(nextDose.id, 'snooze', { minutes: 15 }, 'Snoozed for 15 minutes.')}>
              Snooze 15m
            </Button>
          </div>
        </div>
      )}

      <Card noPad title={`Dose timeline · ${date}`} subtitle="Every action appends to an immutable log so corrections never erase history.">
        {!data || data.doses.length === 0 ? (
          <EmptyState
            icon={Icon.Pill}
            title="No doses scheduled for this day"
            description="Add an active medication with scheduled times or review an uploaded prescription to generate doses."
            action={onJumpToMeds && <Button variant="secondary" onClick={onJumpToMeds}><Icon.Plus size={15} /> Go to medications</Button>}
          />
        ) : (
          <div className="dose-list">
            {data.doses.map((d) => {
              const isOpen = expanded === d.id;
              const isResolved = ['TAKEN', 'SKIPPED', 'MISSED'].includes(d.status);
              return (
                <div key={d.id} style={{ borderBottom: '1px solid var(--line)' }}>
                  <div className="dose-row" style={{ borderBottom: 0 }}>
                    <div className="dose-time">{d.localTime}</div>
                    <div className="dose-info">
                      <div className="dose-name">
                        {d.medicationName} {d.strength && <span className="muted">{d.strength}</span>}
                      </div>
                      <div className="dose-meta">
                        {d.doseAmount}
                        {d.schedule?.medication?.instructions ? ` · ${d.schedule.medication.instructions}` : ''}
                        {d.snoozedUntil ? ` · Snoozed until ${new Date(d.snoozedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                      </div>
                    </div>
                    <Badge status={d.status} />
                    <div className="dose-actions">
                      {canRecord && !isResolved && (
                        <>
                          <Button variant="success" size="sm" disabled={busyId === d.id}
                            onClick={() => act(d.id, 'confirm', {}, 'Dose marked taken.')}>
                            <Icon.Check size={14} /> Taken
                          </Button>
                          <Button variant="secondary" size="sm" disabled={busyId === d.id}
                            onClick={() => act(d.id, 'snooze', { minutes: 30 }, 'Snoozed 30 minutes.')}>
                            +30m
                          </Button>
                          <Button variant="ghost" size="sm" disabled={busyId === d.id}
                            onClick={() => act(d.id, 'skip', {}, 'Dose marked skipped.')}>
                            Skip
                          </Button>
                          <Button variant="danger" size="sm" disabled={busyId === d.id}
                            onClick={() => act(d.id, 'missed', {}, 'Dose marked missed.')}>
                            Missed
                          </Button>
                        </>
                      )}
                      {canRecord && isResolved && (
                        <Button variant="secondary" size="sm" disabled={busyId === d.id}
                          onClick={() => act(d.id, 'undo', {}, 'Previous status undone (log entry preserved).')}>
                          <Icon.Undo size={14} /> Undo
                        </Button>
                      )}
                      {d.logs?.length > 0 && (
                        <Button variant="ghost" size="sm" onClick={() => setExpanded(isOpen ? null : d.id)}>
                          Log ({d.logs.length})
                        </Button>
                      )}
                    </div>
                  </div>
                  {isOpen && d.logs?.length > 0 && (
                    <div style={{ padding: '0 20px 14px 104px', display: 'grid', gap: 4 }}>
                      {d.logs.map((l) => (
                        <div key={l.id} className="tiny secondary">
                          <strong>{l.action}</strong> by {l.recordedBy?.fullName || 'System'} · {new Date(l.createdAt).toLocaleString()}
                          {l.note ? ` — “${l.note}”` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
