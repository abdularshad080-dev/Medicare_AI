import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import PatientForm from './PatientForm.jsx';

export default function PatientsPage() {
  const [patients, setPatients] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api('/patients').then((d) => setPatients(d.patients)).catch((e) => setError(e.message));
  }, []);

  async function addPatient(values) {
    const { patient } = await api('/patients', { method: 'POST', body: values });
    navigate(`/patients/${patient.id}`);
  }

  if (error) return <p role="alert" className="error">{error}</p>;
  if (!patients) return <p>Loading…</p>;

  return (
    <>
      <h1>People you care for</h1>
      <Card>
        {patients.length === 0 && <p>No one yet. Add the first person below.</p>}
        {patients.map((p) => (
          <Link key={p.id} to={`/patients/${p.id}`} className="row">{p.fullName}</Link>
        ))}
      </Card>
      <h2>Add a person</h2>
      <Card>
        <PatientForm submitLabel="Add person" onSubmit={addPatient} />
      </Card>
    </>
  );
}
