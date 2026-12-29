export default function PatientDetails({ patient }) {
  const rows = [
    ['Date of birth', patient.dateOfBirth?.slice(0, 10)],
    ['Gender', patient.gender],
    ['Phone', patient.phone],
    ['Blood group', patient.bloodGroup],
    ['Time zone', patient.timezone],
    ['Care notes', patient.careNotes],
  ];
  return (
    <dl className="dl-grid">
      {rows.map(([name, value]) => (
        <div key={name} className="dl-item">
          <dt>{name}</dt>
          <dd>{value || 'Not recorded'}</dd>
        </div>
      ))}
    </dl>
  );
}
