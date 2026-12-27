import Button from '../../components/ui/Button.jsx';

const label = (text) => text.toLowerCase().replaceAll('_', ' ');

export default function MemberRow({ member, myPermissions, onSave, onRemove }) {
  const locked = member.role === 'PRIMARY_CAREGIVER';
  const choices = [...new Set([...myPermissions, ...member.permissions])];

  function handleSubmit(event) {
    event.preventDefault();
    onSave(new FormData(event.target).getAll('permission'));
  }

  return (
    <details className="member">
      <summary>{member.fullName} · {label(member.role)}</summary>
      {locked ? <p>The primary caregiver cannot be changed.</p> : (
        <form onSubmit={handleSubmit} key={member.permissions.join()}>
          {choices.map((p) => (
            <label key={p} className="check">
              <input type="checkbox" name="permission" value={p} defaultChecked={member.permissions.includes(p)} />
              {label(p)}
            </label>
          ))}
          <Button type="submit">Save permissions</Button>{' '}
          <button type="button" className="link" onClick={onRemove}>Remove member</button>
        </form>
      )}
    </details>
  );
}
