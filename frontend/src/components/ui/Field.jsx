export default function Field({ label, as: Input = 'input', ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <Input {...props} />
    </label>
  );
}
