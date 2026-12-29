import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.js';
import Badge from '../../components/ui/Badge.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import TodayDosesTab from '../doses/TodayDosesTab.jsx';
import MedicationsTab from '../medications/MedicationsTab.jsx';
import PrescriptionsTab from '../prescriptions/PrescriptionsTab.jsx';
import ProposalsTab from '../proposals/ProposalsTab.jsx';
import AssistantTab from '../assistant/AssistantTab.jsx';
import ReportsTab from '../reports/ReportsTab.jsx';
import ProfileTab from './ProfileTab.jsx';
import CareGroup from '../care-group/CareGroup.jsx';

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'P';
}
function calcAge(dob) {
  if (!dob) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 60 * 60 * 1000)));
}

export default function PatientPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('today');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const res = await api(`/patients/${id}`);
    setData(res);
  }, [id]);

  useEffect(() => {
    setData(null);
    setTab('today');
    load().catch((e) => setError(e.message));
  }, [load]);

  if (error) return <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={18} /><span>{error}</span></div></div>;
  if (!data) return <p className="muted">Loading patient workspace…</p>;

  const { patient, permissions, role } = data;
  const age = calcAge(patient.dateOfBirth);

  const tabs = [
    { key: 'today', label: 'Today & Doses', IconCmp: Icon.Clock, show: true },
    { key: 'meds', label: 'Medications', IconCmp: Icon.Pill, show: true },
    { key: 'proposals', label: 'Proposals', IconCmp: Icon.Shield, show: true },
    { key: 'rx', label: 'Prescriptions', IconCmp: Icon.FileText, show: permissions.includes('VIEW_PRESCRIPTIONS') },
    { key: 'ai', label: 'AI Assistant', IconCmp: Icon.Sparkles, show: permissions.includes('USE_AI') },
    { key: 'reports', label: 'Reports', IconCmp: Icon.Chart, show: permissions.includes('VIEW_REPORTS') },
    { key: 'profile', label: 'Profile & Clinical', IconCmp: Icon.User, show: true },
    { key: 'team', label: 'Care Group', IconCmp: Icon.Users, show: permissions.includes('MANAGE_MEMBERS') && !patient.archivedAt },
  ].filter((t) => t.show);

  return (
    <>
      <Link to="/patients" className="back-link"><Icon.ArrowLeft size={15} /> All people</Link>

      <div className="patient-banner">
        <div className="patient-identity">
          <span className="avatar avatar-lg">{initials(patient.fullName)}</span>
          <div>
            <div className="row-inline">
              <h1>{patient.fullName}</h1>
              {patient.archivedAt ? <Badge status="SKIPPED">Archived</Badge> : role && <Badge status={role} />}
            </div>
            <div className="patient-meta">
              {age !== null && <span>{age} years old</span>}
              {patient.bloodGroup && <Badge tone="red">{patient.bloodGroup}</Badge>}
              {patient.allergies?.length > 0 && (
                <Badge tone="red"><Icon.AlertTriangle size={12} /> {patient.allergies.length} allergy(s)</Badge>
              )}
              <span>TZ: {patient.timezone}</span>
            </div>
          </div>
        </div>
        <div className="row-inline no-print">
          {permissions.includes('VIEW_EMERGENCY_INFO') && (
            <Link to={`/patients/${id}/emergency`} className="btn btn-danger btn-sm">
              <Icon.HeartPulse size={15} /> Emergency card
            </Link>
          )}
        </div>
      </div>

      {patient.archivedAt && (
        <div className="banner banner-warn mb-3">
          <div className="banner-body">
            <Icon.Archive size={17} />
            <span>This profile is archived and read-only. Restore it in the <strong>Profile & Clinical</strong> tab to resume scheduling.</span>
          </div>
        </div>
      )}

      <div className="tabs" role="tablist">
        {tabs.map(({ key, label, IconCmp }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`tab ${tab === key ? 'active' : ''}`}
            onClick={() => setTab(key)}
          >
            <IconCmp size={16} /> <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'today' && <TodayDosesTab patient={patient} permissions={permissions} onJumpToMeds={() => setTab('meds')} />}
      {tab === 'meds' && <MedicationsTab patient={patient} permissions={permissions} />}
      {tab === 'proposals' && <ProposalsTab patient={patient} permissions={permissions} role={role} />}
      {tab === 'rx' && <PrescriptionsTab patient={patient} permissions={permissions} />}
      {tab === 'ai' && <AssistantTab patient={patient} />}
      {tab === 'reports' && <ReportsTab patient={patient} />}
      {tab === 'profile' && <ProfileTab patient={patient} permissions={permissions} onUpdated={load} />}
      {tab === 'team' && <CareGroup key={id} patientId={id} myPermissions={permissions} />}
    </>
  );
}
