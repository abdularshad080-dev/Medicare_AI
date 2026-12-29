export default function Field({ label, as: Input = 'input', hint, className = '', children, ...props }) {
  return (
    <label className={`field ${className}`.trim()}>
      {label && <span className="field-label">{label}</span>}
      {Input === 'select' ? (
        <select {...props}>{children}</select>
      ) : (
        <Input {...props}>{children}</Input>
      )}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
