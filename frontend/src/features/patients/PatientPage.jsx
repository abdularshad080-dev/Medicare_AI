import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import PatientForm from './PatientForm.jsx';
import CareGroup from '../care-group/CareGroup.jsx';

export default function PatientPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    api(`/patients/${id}`).then(setData).catch((e) => setError(e.message));
  }, [id]);

  async function save(values) {
    const { patient } = await api(`/patients/${id}`, { method: 'PUT', body: values });
    setData({ ...data, patient });
  }

  if (error) return <p role="alert" className="error">{error}</p>;
  if (!data) return <p>Loading…</p>;

  return (
    <>
      <Link to="/">All people</Link>
      <h1>{data.patient.fullName}</h1>
      <Card>
        {data.permissions.includes('EDIT_PATIENT')
          ? <PatientForm patient={data.patient} submitLabel="Save changes" onSubmit={save} />
          : <p>You can view this profile but not edit it.</p>}
      </Card>
      {data.permissions.includes('MANAGE_MEMBERS') && (
        <CareGroup key={id} patientId={id} myPermissions={data.permissions} />
      )}
    </>
  );
}
