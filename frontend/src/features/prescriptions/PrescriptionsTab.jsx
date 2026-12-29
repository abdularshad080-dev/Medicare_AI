import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiUpload } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Field from '../../components/ui/Field.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Modal from '../../components/ui/Modal.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

const SAMPLE_RX = `Dr. Anjali Mehta
2026-12-28
Tab Metformin 500mg - 1 tablet twice daily (08:00, 20:00) after meals
Tab Amlodipine 5mg - 1 tablet once daily at 08:00 morning
Cap Vitamin D3 1000IU - 1 capsule once daily at 13:00 after lunch`;

function ReviewModal({ rx, canVerify, onClose, onSaved }) {
  const latest = rx?.extractions?.[0];
  const structured = latest?.structured || {};
  const [doctorName, setDoctorName] = useState(rx?.doctorName || structured.doctorName || '');
  const [issuedOn, setIssuedOn] = useState(rx?.issuedOn?.slice(0, 10) || structured.issuedOn || '');
  const [meds, setMeds] = useState(() =>
    (structured.medications?.length ? structured.medications : []).map((m) => ({
      name: m.name || '',
      strength: m.strength || '',
      form: m.form || 'tablet',
      doseAmount: m.doseAmount || '1 tablet',
      frequency: m.frequency || 'DAILY',
      timesText: (m.times || ['08:00']).join(', '),
      instructions: m.instructions || '',
      uncertainFields: m.uncertainFields || [],
    })),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!rx) return null;

  function updateMed(idx, patch) {
    setMeds((list) => list.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  }

  function addBlankMed() {
    setMeds((list) => [...list, {
      name: '', strength: '', form: 'tablet', doseAmount: '1 tablet',
      frequency: 'DAILY', timesText: '08:00', instructions: '', uncertainFields: [],
    }]);
  }

  async function confirm() {
    setError('');
    setBusy(true);
    try {
      const payload = {
        doctorName: doctorName || null,
        issuedOn: issuedOn || null,
        confirmedByHuman: true,
        medications: meds.map((m) => ({
          name: m.name.trim(),
          strength: m.strength.trim() || null,
          form: m.form || null,
          doseAmount: m.doseAmount.trim() || '1 tablet',
          frequency: m.frequency,
          times: m.frequency === 'AS_NEEDED'
            ? []
            : m.timesText.split(',').map((s) => s.trim()).filter(Boolean),
          instructions: m.instructions.trim() || null,
        })),
      };
      await api(`/prescriptions/${rx.id}/confirm`, { method: 'POST', body: payload });
      onSaved('Prescription verified and medication schedules activated.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    setError('');
    setBusy(true);
    try {
      await api(`/prescriptions/${rx.id}/reject`, { method: 'POST', body: { reason: 'Rejected during human review' } });
      onSaved('Prescription marked rejected. No schedules were created.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const isReadOnly = rx.status === 'VERIFIED' || rx.status === 'REJECTED' || !canVerify;

  return (
    <Modal
      open
      wide
      title="Review prescription before activation"
      subtitle="Compare the original document with the extracted fields. Nothing becomes active until a person confirms."
      onClose={onClose}
    >
      <div className="rx-review-grid">
        <div className="stack-sm">
          <div className="row-between">
            <span className="field-label">Original file / OCR text</span>
            <a href={`/api/prescriptions/${rx.id}/file`} target="_blank" rel="noreferrer" className="small">Open original</a>
          </div>
          {rx.mimeType?.startsWith('image/') && (
            <img
              src={`/api/prescriptions/${rx.id}/file`}
              alt="Uploaded prescription"
              style={{ width: '100%', maxHeight: 240, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--line)', background: '#fff' }}
            />
          )}
          <div className="rx-ocr-box">{latest?.ocrText || 'No OCR text available.'}</div>
          {latest?.modelName && <div className="tiny muted">Extractor: {latest.modelName}</div>}
          {structured.warnings?.length > 0 && (
            <div className="banner banner-warn small">
              <div className="banner-body"><Icon.AlertTriangle size={15} /><span>{structured.warnings.join(' ')}</span></div>
            </div>
          )}
        </div>

        <div className="stack-sm">
          <div className="grid-2">
            <Field label="Doctor name" value={doctorName} disabled={isReadOnly} onChange={(e) => setDoctorName(e.target.value)} />
            <Field label="Issued date" type="date" value={issuedOn} disabled={isReadOnly} onChange={(e) => setIssuedOn(e.target.value)} />
          </div>

          <div className="row-between mt-1">
            <span className="field-label">Extracted medications ({meds.length})</span>
            {!isReadOnly && (
              <Button variant="secondary" size="sm" onClick={addBlankMed}>
                <Icon.Plus size={14} /> Add row
              </Button>
            )}
          </div>

          {meds.length === 0 && (
            <p className="tiny muted">No medicines detected automatically. Add each medicine row manually before confirming.</p>
          )}

          {meds.map((m, idx) => (
            <div key={idx} className="rx-med-card form-stack" style={{ gap: 10 }}>
              <div className="row-between">
                <span className="small bold">Medicine #{idx + 1}</span>
                <div className="row-inline">
                  {m.uncertainFields?.length > 0 && (
                    <Badge tone="amber">Check: {m.uncertainFields.join(', ')}</Badge>
                  )}
                  {!isReadOnly && (
                    <button type="button" className="icon-btn" aria-label="Remove medicine"
                      onClick={() => setMeds((list) => list.filter((_, i) => i !== idx))}>
                      <Icon.Trash size={14} />
                    </button>
                  )}
                </div>
              </div>
              <div className="grid-2">
                <Field label="Name" value={m.name} disabled={isReadOnly} onChange={(e) => updateMed(idx, { name: e.target.value })} />
                <Field label="Strength" value={m.strength} disabled={isReadOnly} onChange={(e) => updateMed(idx, { strength: e.target.value })} />
              </div>
              <div className="grid-3">
                <Field label="Dose" value={m.doseAmount} disabled={isReadOnly} onChange={(e) => updateMed(idx, { doseAmount: e.target.value })} />
                <Field label="Frequency" as="select" value={m.frequency} disabled={isReadOnly} onChange={(e) => updateMed(idx, { frequency: e.target.value })}>
                  <option value="DAILY">Daily</option>
                  <option value="AS_NEEDED">As needed</option>
                </Field>
                {m.frequency !== 'AS_NEEDED' && (
                  <Field label="Times (HH:MM)" value={m.timesText} disabled={isReadOnly}
                    onChange={(e) => updateMed(idx, { timesText: e.target.value })} placeholder="08:00, 20:00" />
                )}
              </div>
              <Field label="Instructions" value={m.instructions} disabled={isReadOnly} onChange={(e) => updateMed(idx, { instructions: e.target.value })} />
            </div>
          ))}

          {error && <div className="banner banner-danger" role="alert">{error}</div>}

          {!isReadOnly ? (
            <>
              <label className="check mt-1">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                <span className="small">I have checked every medicine name, strength, dose, and time against the original prescription.</span>
              </label>
              <div className="row-inline">
                <Button disabled={!confirmed || meds.length === 0 || busy} onClick={confirm}>
                  <Icon.Shield size={15} /> {busy ? 'Activating…' : 'Confirm & activate schedules'}
                </Button>
                <Button variant="danger" disabled={busy} onClick={reject}>Reject</Button>
              </div>
            </>
          ) : (
            <div className="banner banner-info small">
              Status: <strong>{rx.status}</strong>{rx.verifiedBy ? ` · Reviewed by ${rx.verifiedBy.fullName}` : ''}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

export default function PrescriptionsTab({ patient, permissions }) {
  const canUpload = permissions.includes('UPLOAD_PRESCRIPTIONS') && !patient.archivedAt;
  const canVerify = permissions.includes('VERIFY_PRESCRIPTIONS') && !patient.archivedAt;
  const [list, setList] = useState(null);
  const [uploadMode, setUploadMode] = useState('file');
  const [textDraft, setTextDraft] = useState('');
  const [reviewRx, setReviewRx] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    const res = await api(`/patients/${patient.id}/prescriptions`);
    setList(res.prescriptions);
  }, [patient.id]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function handleFile(file) {
    if (!file) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const { prescription } = await apiUpload(`/patients/${patient.id}/prescriptions/upload`, file);
      await load();
      setReviewRx(prescription);
      setNotice('Prescription uploaded and read. Please review before activating schedules.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleTextSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const { prescription } = await api(`/patients/${patient.id}/prescriptions/text`, {
        method: 'POST',
        body: { text: textDraft },
      });
      setTextDraft('');
      await load();
      setReviewRx(prescription);
      setNotice('Prescription text parsed. Please review before confirming.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {error && <div className="banner banner-danger" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {notice && <div className="banner banner-success" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{notice}</span></div></div>}

      {canUpload && (
        <Card
          title="Upload a prescription"
          subtitle="Files are stored privately with content-type verification. Nothing activates without human review."
          actions={
            <div className="segmented">
              <button type="button" className={uploadMode === 'file' ? 'active' : ''} onClick={() => setUploadMode('file')}>File upload</button>
              <button type="button" className={uploadMode === 'text' ? 'active' : ''} onClick={() => setUploadMode('text')}>Paste text (demo)</button>
            </div>
          }
        >
          {uploadMode === 'file' ? (
            <div
              className="dropzone"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".png,.jpg,.jpeg,.pdf,.txt"
                style={{ display: 'none' }}
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <Icon.Upload size={26} />
              <div className="bold mt-1">{busy ? 'Uploading & reading prescription…' : 'Drop a PNG, JPEG, PDF, or TXT file here'}</div>
              <div className="tiny muted mt-1">Or click to browse · Max 10 MB · Stored privately outside web root</div>
            </div>
          ) : (
            <form className="form-stack" onSubmit={handleTextSubmit}>
              <Field
                label="Prescription text"
                as="textarea"
                rows={4}
                required
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="Paste prescription text to run the OCR & AI structuring pipeline…"
              />
              <div className="row-inline">
                <Button type="submit" disabled={busy}>{busy ? 'Extracting…' : 'Parse for review'}</Button>
                <Button variant="secondary" size="sm" onClick={() => setTextDraft(SAMPLE_RX)}>Load sample prescription</Button>
              </div>
            </form>
          )}
        </Card>
      )}

      <Card noPad title="Prescription history">
        {!list ? (
          <div style={{ padding: 20 }} className="muted">Loading prescriptions…</div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={Icon.FileText}
            title="No prescriptions uploaded yet"
            description="Upload a scan or paste a sample prescription above to try the human-verified extraction workflow."
          />
        ) : (
          <div>
            {list.map((rx) => (
              <div key={rx.id} className="list-row">
                <div>
                  <div className="row-inline">
                    <span className="bold">{rx.doctorName || 'Prescription document'}</span>
                    <Badge status={rx.status} />
                  </div>
                  <div className="tiny muted mt-1">
                    Uploaded {new Date(rx.createdAt).toLocaleString()} by {rx.uploadedBy?.fullName}
                    {rx.issuedOn ? ` · Issued ${rx.issuedOn.slice(0, 10)}` : ''}
                    {rx.medications?.length > 0 ? ` · ${rx.medications.length} active med(s) created` : ''}
                  </div>
                </div>
                <Button variant={rx.status === 'NEEDS_REVIEW' && canVerify ? 'primary' : 'secondary'} size="sm" onClick={() => setReviewRx(rx)}>
                  {rx.status === 'NEEDS_REVIEW' && canVerify ? 'Review & confirm' : 'View details'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {reviewRx && (
        <ReviewModal
          rx={reviewRx}
          canVerify={canVerify}
          onClose={() => setReviewRx(null)}
          onSaved={async (msg) => {
            setReviewRx(null);
            setNotice(msg);
            await load();
          }}
        />
      )}
    </div>
  );
}
