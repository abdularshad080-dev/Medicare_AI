import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { useAppShell } from '../../layouts/AppLayout.jsx';

export default function DashboardPage() {
  const { user } = useAuth();
  const { refreshShell } = useAppShell();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await api('/dashboard');
    setData(res);
  }, []);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function quickDose(doseId, action, body = {}) {
    setBusyId(doseId);
    setError('');
    try {
      await api(`/doses/${doseId}/${action}`, { method: 'POST', body });
      await Promise.all([load(), refreshShell()]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function reviewProposal(proposalId, action) {
    setBusyId(proposalId);
    setError('');
    try {
      await api(`/proposals/${proposalId}/${action}`, { method: 'POST', body: {} });
      setNotice(action === 'approve' ? 'Medical change approved and activated.' : 'Proposal rejected.');
      await Promise.all([load(), refreshShell()]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function resendVerification() {
    try {
      await api('/auth/resend-verification', { method: 'POST' });
      setNotice('Verification link sent. Check your backend terminal in dev mode.');
    } catch (e) {
      setError(e.message);
    }
  }

  const isDoctor = user?.accountType === 'DOCTOR';
  const isPatient = user?.accountType === 'PATIENT';
  const greeting = isDoctor
    ? `Dr. ${user.fullName.replace(/^dr\.?\s*/i, '')}`
    : user?.fullName?.split(' ')[0] || 'there';

  if (!data && !error) return <p className="muted">Loading your care overview…</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{isPatient ? `Hello, ${greeting}` : `Good day, ${greeting}`}</h1>
          <p className="page-subtitle">
            {isDoctor
              ? 'Doctor workspace: authorized patients, pending patient approvals, and adherence signals.'
              : isPatient
                ? 'Your medicines today, pending doctor proposals, and mobile reminder status.'
                : 'What needs attention today across everyone you care for.'}
          </p>
        </div>
        <div className="page-actions">
          {!isDoctor && (
            <Link to="/notifications" className="btn btn-secondary">
              <Icon.Bell size={16} /> Mobile Alerts
            </Link>
          )}
          <Link to="/patients" className="btn btn-primary">
            <Icon.Plus size={16} /> {isPatient ? 'My Profile' : 'Add person'}
          </Link>
        </div>
      </div>

      {!user.emailVerified && (
        <div className="banner banner-warn mb-3">
          <div className="banner-body">
            <Icon.AlertTriangle size={18} />
            <div>
              <strong>Verify your email address</strong> to view and accept care group invitations.
              {notice && <div className="small mt-1">{notice}</div>}
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={resendVerification}>Send link</Button>
        </div>
      )}

      {error && <div className="banner banner-danger mb-3" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {notice && <div className="banner banner-success mb-3" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{notice}</span></div></div>}

      {data && (
        <>
          <div className="grid-4 mb-3">
            <div className="stat-card">
              <div className="stat-top"><span>Doses to confirm</span><span className="stat-icon amber"><Icon.Clock size={16} /></span></div>
              <div className="stat-value">{data.summary.dosesNeedingAttention}</div>
              <div className="stat-hint">{data.summary.unconfirmedCount} unconfirmed past grace window</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>{isDoctor ? 'Authorized patients' : 'People in care'}</span><span className="stat-icon"><Icon.Users size={16} /></span></div>
              <div className="stat-value">{data.summary.patientsCount}</div>
              <div className="stat-hint">Active profiles shared with you</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>{isDoctor ? 'Awaiting patient sign-off' : 'Pending approvals'}</span><span className="stat-icon orange"><Icon.Shield size={16} /></span></div>
              <div className="stat-value">{data.summary.pendingProposals ?? 0}</div>
              <div className="stat-hint">{data.summary.pendingReviews} Rx extraction(s) to review</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>Unread alerts</span><span className="stat-icon green"><Icon.Bell size={16} /></span></div>
              <div className="stat-value">{data.summary.unreadNotifications}</div>
              <div className="stat-hint">{data.summary.pendingInvitations} pending invitation(s)</div>
            </div>
          </div>

          {data.pendingProposals?.length > 0 && (
            <Card noPad className="mb-3" title={isDoctor ? 'Your proposals awaiting patient approval' : 'Doctor proposals waiting for your review'}>
              {data.pendingProposals.map((pr) => (
                <div key={pr.id} className="list-row">
                  <div>
                    <div className="row-inline">
                      <Badge tone="blue">{pr.type.replaceAll('_', ' ')}</Badge>
                      <Link to={`/patients/${pr.patient.id}`} className="bold">{pr.patient.fullName}</Link>
                      <span className="small secondary">
                        {pr.proposedData?.name || pr.targetMedication?.name || 'Medication'}
                      </span>
                    </div>
                    <div className="tiny muted mt-1">
                      Proposed by {pr.proposedBy.fullName}{pr.reason ? ` · "${pr.reason}"` : ''}
                    </div>
                  </div>
                  <div className="row-inline">
                    {!isDoctor ? (
                      <>
                        <Button variant="success" size="sm" disabled={busyId === pr.id} onClick={() => reviewProposal(pr.id, 'approve')}>
                          <Icon.Check size={14} /> Approve
                        </Button>
                        <Button variant="danger" size="sm" disabled={busyId === pr.id} onClick={() => reviewProposal(pr.id, 'reject')}>
                          Reject
                        </Button>
                      </>
                    ) : (
                      <Link to={`/patients/${pr.patient.id}`} className="btn btn-secondary btn-sm">View</Link>
                    )}
                  </div>
                </div>
              ))}
            </Card>
          )}

          <div className="grid-main-side">
            <Card
              noPad
              title={isDoctor ? 'Today’s patient dose status' : 'Needs attention today'}
              subtitle={isDoctor ? 'Live adherence view across authorized patients.' : 'Tap Taken, Snooze, or open the full reminder view.'}
              actions={data.attentionDoses.length > 0 && <Badge tone="amber">{data.attentionDoses.length} open</Badge>}
            >
              {data.patients.length === 0 ? (
                <EmptyState
                  icon={Icon.Users}
                  title={isDoctor ? 'No authorized patients yet' : 'No care profiles yet'}
                  description={isDoctor
                    ? 'Ask a patient or primary caregiver to invite your email so you can view their records and propose changes.'
                    : 'Create your profile or accept an invitation to start tracking medicines.'}
                  action={<Link to="/patients" className="btn btn-primary"><Icon.Plus size={16} /> {isPatient ? 'Create my profile' : 'Add person'}</Link>}
                />
              ) : data.attentionDoses.length === 0 ? (
                <EmptyState
                  icon={Icon.CheckCircle}
                  title="All caught up for today"
                  description="No pending or unconfirmed doses remain."
                />
              ) : (
                <div className="dose-list">
                  {data.attentionDoses.map((dose) => (
                    <div key={dose.id} className="dose-row">
                      <div className="dose-time">{dose.localTime}</div>
                      <div className="dose-info">
                        <div className="dose-name">
                          {dose.medicationName} {dose.strength && <span className="muted">{dose.strength}</span>}
                        </div>
                        <div className="dose-meta">
                          <Link to={`/patients/${dose.patientId}`} className="bold">{dose.patientName}</Link> · {dose.doseAmount}
                        </div>
                      </div>
                      <Badge status={dose.status} />
                      <div className="dose-actions">
                        <Link to={`/reminder/${dose.id}`} className="btn btn-secondary btn-sm">Open</Link>
                        {dose.canRecord && (
                          <>
                            <Button variant="success" size="sm" disabled={busyId === dose.id}
                              onClick={() => quickDose(dose.id, 'confirm')}>
                              <Icon.Check size={14} /> Taken
                            </Button>
                            <Button variant="secondary" size="sm" disabled={busyId === dose.id}
                              onClick={() => quickDose(dose.id, 'snooze', { minutes: 15 })}>
                              +15m
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div className="stack">
              <Card noPad title={isDoctor ? 'Authorized patients' : 'Your people'} subtitle="Select someone to open their full care workspace.">
                {data.patients.length === 0 ? (
                  <div style={{ padding: 20 }} className="muted small">
                    Once a profile is shared or created, it will appear here.
                  </div>
                ) : (
                  <div>
                    {data.patients.map((p) => (
                      <Link key={p.id} to={`/patients/${p.id}`} className="list-row" style={{ color: 'inherit', textDecoration: 'none' }}>
                        <div style={{ minWidth: 0 }}>
                          <div className="bold">{p.fullName}</div>
                          <div className="tiny muted">
                            {p.activeMedications} active med(s) · {p.today.taken} taken today
                            {p.pendingProposals > 0 && ` · ${p.pendingProposals} proposal(s)`}
                          </div>
                        </div>
                        <div className="row-inline">
                          {p.today.adherencePercent !== null && (
                            <Badge tone={p.today.adherencePercent >= 80 ? 'green' : 'amber'}>
                              {p.today.adherencePercent}%
                            </Badge>
                          )}
                          <Icon.ChevronRight size={16} className="muted" />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>

              <div className="banner banner-info">
                <div className="banner-body">
                  <Icon.Shield size={17} />
                  <div className="small">
                    <strong>Clinical safety:</strong> Doctors submit proposals for patient approval. MediCare AI never diagnoses or alters doses automatically.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
