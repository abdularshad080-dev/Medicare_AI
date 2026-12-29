import { Icon } from './Icons.jsx';

const STATES = {
  up: { IconCmp: Icon.CheckCircle, text: 'Connected' },
  down: { IconCmp: Icon.AlertTriangle, text: 'Not connected' },
  checking: { IconCmp: Icon.Clock, text: 'Checking…' },
};

export default function StatusRow({ label, description, state }) {
  const { IconCmp, text } = STATES[state] ?? STATES.checking;
  return (
    <div className="status-row">
      <div>
        <div className="status-row-label">{label}</div>
        {description && <div className="status-row-desc">{description}</div>}
      </div>
      <span className={`badge badge-${state === 'up' ? 'green' : state === 'down' ? 'red' : 'slate'}`}>
        <IconCmp size={13} /> {text}
      </span>
    </div>
  );
}
