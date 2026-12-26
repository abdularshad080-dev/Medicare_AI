const STATES = {
  up: { icon: '✓', text: 'Connected' },
  down: { icon: '✕', text: 'Not connected' },
  checking: { icon: '…', text: 'Checking' },
};

export default function StatusRow({ label, state }) {
  const { icon, text } = STATES[state];
  return (
    <div className="row">
      <span>{label}</span>
      <span className={`status status-${state}`}>
        <span aria-hidden="true">{icon}</span> {text}
      </span>
    </div>
  );
}
