import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import { useAppShell } from '../../layouts/AppLayout.jsx';

export default function ReminderActionPage() {
  const { doseId } = useParams();
  const { refreshShell } = useAppShell();
  const [dose, setDose] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  const load = useCallback(async () => {
    const res = await api(`/doses/${doseId}`);
    setDose(res.dose);
  }, [doseId]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function act(action, body = {}, msg = '') {
    setBusy(true);
    setError('');
    setDoneMsg('');
    try {
      const res = await api(`/doses/${doseId}/${action}`, { method: 'POST', body });
      setDose(res.dose);
      setDoneMsg(msg);
      await refreshShell();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !dose) {
    return (
      <div className="content-narrow">
        <div className="banner banner-danger" role="alert">{error}</div>
        <div className="mt-3"><Link to="/" className="btn btn-secondary">Back to Home</Link></div>
      </div>
    );
  }
  if (!dose) return <div className="content-narrow"><p className="muted">Loading reminder…</p></div>;

  const isResolved = ['TAKEN', 'SKIPPED', 'MISSED'].includes(dose.status);

  return (
    <div className="content-narrow">
      <Link to={`/patients/${dose.patient.id}`} className="back-link">
        <Icon.ArrowLeft size={16} /> Back to {dose.patient.fullName}
      </Link>

      <Card className="mt-2">
        <div className="stack" style={{ gap: 18 }}>
          <div className="row-between">
            <Badge status={dose.status} />
            <span className="bold tnum" style={{ fontSize: '1.1rem', color: 'var(--ink-secondary)' }}>
              <Icon.Clock size={16} /> {dose.localTime} · {dose.dateKey}
            </span>
          </div>

          <div style={{ padding: '16px 18px', borderRadius: 14, background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}>
            <div className="tiny bold muted" style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Medication for {dose.patient.fullName}
            </div>
            <h1 style={{ fontSize: '2rem', marginTop: 6 }}>
              {dose.medicationName} {dose.strength && <span className="muted">{dose.strength}</span>}
            </h1>
            <div style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--accent)', marginTop: 6 }}>
              {dose.doseAmount}
            </div>
            {dose.schedule?.medication?.instructions && (
              <p className="secondary mt-2" style={{ fontSize: '1rem' }}>
                {dose.schedule.medication.instructions}
              </p>
            )}
          </div>

          {error && <div className="banner banner-danger" role="alert">{error}</div>}
          {doneMsg && (
            <div className="banner banner-success" role="status">
              <div className="banner-body"><Icon.CheckCircle size={18} /><span>{doneMsg}</span></div>
            </div>
          )}

          {!isResolved ? (
            <div className="stack-sm">
              <Button
                variant="success"
                size="lg"
                className="btn-block"
                style={{ minHeight: 58, fontSize: '1.15rem' }}
                disabled={busy}
                onClick={() => act('confirm', {}, 'Marked as Taken. Thank you!')}
              >
                <Icon.Check size={22} /> Mark as Taken
              </Button>
              <div className="grid-2">
                <Button
                  variant="secondary"
                  size="lg"
                  style={{ minHeight: 52, fontSize: '1rem' }}
                  disabled={busy}
                  onClick={() => act('snooze', { minutes: 15 }, 'Snoozed for 15 minutes.')}
                >
                  <Icon.Clock size={18} /> Snooze 15 min
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  style={{ minHeight: 52, fontSize: '1rem', border: '1px solid var(--line-strong)' }}
                  disabled={busy}
                  onClick={() => act('skip', {}, 'Marked as Skipped.')}
                >
                  Skip this dose
                </Button>
              </div>
            </div>
          ) : (
            <div className="stack-sm">
              <Button
                variant="secondary"
                size="lg"
                className="btn-block"
                disabled={busy}
                onClick={() => act('undo', {}, 'Undid previous action. Dose is pending again.')}
              >
                <Icon.Undo size={18} /> Undo
              </Button>
              <Link to="/" className="btn btn-primary btn-lg btn-block">Go to Today’s Overview</Link>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
