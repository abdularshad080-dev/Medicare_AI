import { Icon } from './Icons.jsx';

const MAP = {
  // Dose statuses
  TAKEN: { cls: 'badge-green', icon: Icon.CheckCircle, text: 'Taken' },
  PENDING: { cls: 'badge-amber', icon: Icon.Clock, text: 'Due' },
  UNCONFIRMED: { cls: 'badge-orange', icon: Icon.AlertTriangle, text: 'Unconfirmed' },
  MISSED: { cls: 'badge-red', icon: Icon.X, text: 'Missed' },
  SKIPPED: { cls: 'badge-slate', icon: Icon.Undo, text: 'Skipped' },
  CANCELLED: { cls: 'badge-slate', icon: Icon.X, text: 'Cancelled' },
  // Medication statuses
  ACTIVE: { cls: 'badge-green', icon: Icon.CheckCircle, text: 'Active' },
  PAUSED: { cls: 'badge-amber', icon: Icon.Clock, text: 'Paused' },
  COMPLETED: { cls: 'badge-teal', icon: Icon.Check, text: 'Completed' },
  DISCONTINUED: { cls: 'badge-slate', icon: Icon.X, text: 'Discontinued' },
  // Prescription statuses
  UPLOADED: { cls: 'badge-slate', icon: Icon.Upload, text: 'Uploaded' },
  PROCESSING: { cls: 'badge-teal', icon: Icon.Refresh, text: 'Processing' },
  NEEDS_REVIEW: { cls: 'badge-amber', icon: Icon.AlertTriangle, text: 'Needs review' },
  VERIFIED: { cls: 'badge-green', icon: Icon.Shield, text: 'Verified' },
  REJECTED: { cls: 'badge-red', icon: Icon.X, text: 'Rejected' },
  FAILED: { cls: 'badge-red', icon: Icon.AlertTriangle, text: 'Failed' },
  // Invitation statuses
  ACCEPTED: { cls: 'badge-green', icon: Icon.CheckCircle, text: 'Accepted' },
  EXPIRED: { cls: 'badge-slate', icon: Icon.Clock, text: 'Expired' },
  REMOVED: { cls: 'badge-red', icon: Icon.X, text: 'Removed' },
  // Roles
  PRIMARY_CAREGIVER: { cls: 'badge-teal', icon: Icon.Shield, text: 'Primary caregiver' },
  FAMILY_CAREGIVER: { cls: 'badge-slate', icon: Icon.Users, text: 'Family caregiver' },
  DOCTOR: { cls: 'badge-blue', icon: Icon.HeartPulse, text: 'Doctor' },
  PATIENT: { cls: 'badge-teal', icon: Icon.User, text: 'Patient' },
};

export default function Badge({ status, children, tone }) {
  const entry = status ? MAP[status] : null;
  const cls = tone ? `badge-${tone}` : entry?.cls ?? 'badge-slate';
  const IconCmp = entry?.icon;
  const label = children ?? entry?.text ?? (status ? status.toLowerCase().replaceAll('_', ' ') : '');
  return (
    <span className={`badge ${cls}`}>
      {IconCmp && <IconCmp size={13} />}
      <span>{label}</span>
    </span>
  );
}
