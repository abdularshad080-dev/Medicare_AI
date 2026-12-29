import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

const label = (text) => text.toLowerCase().replaceAll('_', ' ');

export default function MemberRow({ member, myPermissions, onSave, onRequestRemove }) {
  const locked = member.role === 'PRIMARY_CAREGIVER';
  // Ensure primary caregivers can always restore WRITE_CLINICAL_NOTES for doctors even after unchecking it.
  const doctorExtras = member.role === 'DOCTOR' ? ['WRITE_CLINICAL_NOTES'] : [];
  const choices = [...new Set([...myPermissions, ...doctorExtras, ...member.permissions])].sort();

  function handleSubmit(event) {
    event.preventDefault();
    onSave(new FormData(event.target).getAll('permission'));
  }

  return (
    <details className="member-details">
      <summary>
        <div className="row-inline">
          <div>
            <div className="bold">{member.fullName}</div>
            <div className="tiny muted">{member.email}</div>
          </div>
        </div>
        <div className="row-inline">
          <Badge status={member.role} />
          <span className="tiny muted">{member.permissions.length} perms</span>
        </div>
      </summary>
      {locked ? (
        <p className="tiny muted mt-2">The primary caregiver holds full care-group access and cannot be modified here.</p>
      ) : (
        <form onSubmit={handleSubmit} key={member.permissions.join(',')}>
          <div className="perm-grid">
            {choices.map((p) => (
              <label key={p} className="check small">
                <input type="checkbox" name="permission" value={p} defaultChecked={member.permissions.includes(p)} />
                <span style={{ textTransform: 'capitalize' }}>{label(p)}</span>
              </label>
            ))}
          </div>
          <div className="row-inline">
            <Button type="submit" size="sm"><Icon.Check size={14} /> Save permissions</Button>
            <Button variant="danger" size="sm" onClick={() => onRequestRemove(member)}>
              <Icon.Trash size={14} /> Remove member
            </Button>
          </div>
        </form>
      )}
    </details>
  );
}
