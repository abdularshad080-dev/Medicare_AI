import { useState } from 'react';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';

export default function PatientForm({ patient, submitLabel, onSubmit }) {
  const [message, setMessage] = useState({ text: '', isError: false });
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const values = Object.fromEntries(new FormData(form));
    if (!patient) values.consentConfirmed = values.consentConfirmed === 'on';
    setBusy(true);
    try {
      await onSubmit(values);
      if (!patient) form.reset();
      setMessage({ text: 'Saved', isError: false });
    } catch (err) {
      setMessage({ text: err.message, isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Field label="Full name" name="fullName" required minLength={2} defaultValue={patient?.fullName} />
      <Field label="Date of birth" name="dateOfBirth" type="date" defaultValue={patient?.dateOfBirth?.slice(0, 10)} />
      <Field label="Gender (optional)" name="gender" maxLength={30} defaultValue={patient?.gender ?? ''} />
      <Field label="Phone" name="phone" type="tel" maxLength={20} defaultValue={patient?.phone ?? ''} />
      <Field label="Blood group" name="bloodGroup" maxLength={5} defaultValue={patient?.bloodGroup ?? ''} />
      <Field label="Care notes" as="textarea" name="careNotes" rows={3} maxLength={2000} defaultValue={patient?.careNotes ?? ''} />
      {!patient && (
        <label className="check">
          <input type="checkbox" name="consentConfirmed" required />
          I have this person’s permission, or I am their lawful guardian.
        </label>
      )}
      {message.text && <p role="status" className={message.isError ? 'error' : ''}>{message.text}</p>}
      <Button type="submit" disabled={busy}>{submitLabel}</Button>
    </form>
  );
}
