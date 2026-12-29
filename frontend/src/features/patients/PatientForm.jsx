import { useState } from 'react';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Dubai', 'Asia/Singapore', 'Australia/Sydney'];

export default function PatientForm({ patient, submitLabel, onSubmit }) {
  const [message, setMessage] = useState({ text: '', isError: false });
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const values = Object.fromEntries(new FormData(form));
    if (!patient) values.consentConfirmed = values.consentConfirmed === 'on';
    setBusy(true);
    setMessage({ text: '', isError: false });
    try {
      await onSubmit(values);
      if (!patient) form.reset();
      setMessage({ text: 'Changes saved.', isError: false });
    } catch (err) {
      setMessage({ text: err.message, isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={handleSubmit} onChange={() => message.text && setMessage({ text: '', isError: false })}>
      <Field label="Full name" name="fullName" required minLength={2} defaultValue={patient?.fullName} placeholder="e.g. Ramesh Rao" />
      <div className="grid-2">
        <Field label="Date of birth" name="dateOfBirth" type="date" defaultValue={patient?.dateOfBirth?.slice(0, 10) ?? ''} />
        <Field label="Blood group" name="bloodGroup" as="select" defaultValue={patient?.bloodGroup ?? ''}>
          <option value="">Not recorded</option>
          {BLOOD_GROUPS.filter(Boolean).map((bg) => <option key={bg} value={bg}>{bg}</option>)}
        </Field>
      </div>
      <div className="grid-2">
        <Field label="Gender (optional)" name="gender" maxLength={30} defaultValue={patient?.gender ?? ''} placeholder="e.g. Male" />
        <Field label="Phone" name="phone" type="tel" maxLength={20} defaultValue={patient?.phone ?? ''} placeholder="Optional" />
      </div>
      <Field label="Time zone" name="timezone" as="select" defaultValue={patient?.timezone || 'Asia/Kolkata'}
        hint="Used to schedule doses at the patient’s local wall-clock time.">
        {TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
      </Field>
      <Field label="Care notes" as="textarea" name="careNotes" rows={3} maxLength={2000} defaultValue={patient?.careNotes ?? ''}
        placeholder="Routine preferences, meal timings, mobility notes…" />
      {patient && (
        <div className="grid-2">
          <Field label="Follow-up alert delay (minutes)" name="followUpMinutes" type="number" min={5} max={120}
            defaultValue={patient?.followUpMinutes ?? 15} hint="Sends a second reminder if unacknowledged." />
          <Field label="Caregiver escalation after (minutes)" name="escalateAfterMinutes" type="number" min={15} max={360}
            defaultValue={patient?.escalateAfterMinutes ?? 60} hint="Alerts caregivers if still unconfirmed." />
        </div>
      )}
      {!patient && (
        <label className="check">
          <input type="checkbox" name="consentConfirmed" required />
          <span>I have this person’s permission, or I am their lawful guardian, to manage their care records here.</span>
        </label>
      )}
      {message.text && (
        <div className={`banner ${message.isError ? 'banner-danger' : 'banner-success'}`} role="status">
          <div className="banner-body">
            {message.isError ? <Icon.AlertTriangle size={16} /> : <Icon.CheckCircle size={16} />}
            <span>{message.text}</span>
          </div>
        </div>
      )}
      <div>
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</Button>
      </div>
    </form>
  );
}
