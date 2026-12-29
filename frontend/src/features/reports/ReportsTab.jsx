import { useCallback, useEffect, useState } from 'react';
import { api, apiDownload } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

function AdherenceDonut({ overall }) {
  const pct = overall.adherencePercent;
  const r = 54;
  const circ = 2 * Math.PI * r;
  const dash = pct === null ? 0 : (pct / 100) * circ;

  return (
    <div className="donut-wrap">
      <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={`Confirmed adherence ${pct ?? 'N/A'}%`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--line)" strokeWidth="14" />
        <circle
          cx="70"
          cy="70"
          r={r}
          fill="none"
          stroke={pct === null ? 'var(--line)' : pct >= 80 ? 'var(--accent)' : 'var(--amber)'}
          strokeWidth="14"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          transform="rotate(-90 70 70)"
        />
        <text x="70" y="68" textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--ink)">
          {pct === null ? '—' : `${pct}%`}
        </text>
        <text x="70" y="88" textAnchor="middle" fontSize="11" fill="var(--ink-muted)">
          confirmed
        </text>
      </svg>

      <div className="donut-legend">
        <div className="legend-row"><span><span className="legend-dot" style={{ background: 'var(--green)' }} />Taken</span><strong className="tnum">{overall.taken}</strong></div>
        <div className="legend-row"><span><span className="legend-dot" style={{ background: 'var(--red)' }} />Missed</span><strong className="tnum">{overall.missed}</strong></div>
        <div className="legend-row"><span><span className="legend-dot" style={{ background: 'var(--orange)' }} />Unconfirmed</span><strong className="tnum">{overall.unconfirmed}</strong></div>
        <div className="legend-row"><span><span className="legend-dot" style={{ background: 'var(--slate)' }} />Skipped (excl.)</span><strong className="tnum">{overall.skipped}</strong></div>
      </div>
    </div>
  );
}

export default function ReportsTab({ patient }) {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await api(`/patients/${patient.id}/reports/adherence?days=${days}`);
    setReport(res);
  }, [patient.id, days]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function downloadCsv() {
    try {
      await apiDownload(`/patients/${patient.id}/reports/export?days=${days}`, `${patient.fullName.replaceAll(/\s+/g, '-')}-adherence-${days}d.csv`);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="stack">
      <div className="row-between no-print">
        <div className="segmented">
          {[7, 14, 30, 90].map((d) => (
            <button key={d} type="button" className={days === d ? 'active' : ''} onClick={() => setDays(d)}>
              {d} days
            </button>
          ))}
        </div>
        <div className="row-inline">
          <Button variant="secondary" size="sm" onClick={downloadCsv}>
            <Icon.Download size={14} /> Export CSV
          </Button>
          <Button variant="primary" size="sm" onClick={() => window.print()}>
            <Icon.Printer size={14} /> Print / PDF
          </Button>
        </div>
      </div>

      {error && <div className="banner banner-danger" role="alert">{error}</div>}
      {!report ? (
        <p className="muted">Generating report…</p>
      ) : (
        <>
          <div className="grid-2">
            <Card
              title="Confirmed adherence"
              subtitle={`${report.range.startDate} to ${report.range.endDate} · Taken ÷ (Taken + Missed + Unconfirmed)`}
            >
              <AdherenceDonut overall={report.overall} />
              <p className="tiny muted mt-2">
                Measures recorded confirmations only, not whether medicine was swallowed or clinical effectiveness.
              </p>
            </Card>

            <Card title="Daily trend" subtitle="Percent of counted doses confirmed each day.">
              <div className="bar-chart">
                {report.daily.slice(-14).map((d) => {
                  const pct = d.adherencePercent;
                  return (
                    <div key={d.date} className="bar-col" title={`${d.date}: ${pct === null ? 'No doses' : `${pct}%`}`}>
                      <div
                        className={`bar-fill ${pct === null ? 'empty' : ''}`}
                        style={{ height: pct === null ? '4px' : `${Math.max(8, pct)}%` }}
                      />
                      <span className="bar-label tnum">{d.date.slice(8)}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          <Card noPad title="By medication" subtitle="Snapshot totals over the selected period.">
            {report.medications.length === 0 ? (
              <div style={{ padding: 20 }} className="muted small">No past doses in this period yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>Medication</th><th>Adherence</th><th>Taken</th><th>Missed</th><th>Unconfirmed</th><th>Skipped</th></tr>
                  </thead>
                  <tbody>
                    {report.medications.map((m) => (
                      <tr key={`${m.name}-${m.strength}`}>
                        <td className="bold">{m.name} <span className="muted">{m.strength || ''}</span></td>
                        <td>
                          <Badge tone={m.adherencePercent === null ? 'slate' : m.adherencePercent >= 80 ? 'green' : 'amber'}>
                            {m.adherencePercent === null ? 'N/A' : `${m.adherencePercent}%`}
                          </Badge>
                        </td>
                        <td className="tnum">{m.taken}</td>
                        <td className="tnum">{m.missed}</td>
                        <td className="tnum">{m.unconfirmed}</td>
                        <td className="tnum">{m.skipped}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card noPad title="Recent recorded doses" subtitle="Up to 40 most recent entries.">
            {report.recentDoses.length === 0 ? (
              <div style={{ padding: 20 }} className="muted small">No recorded doses yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th>Time</th><th>Medication</th><th>Dose</th><th>Status</th><th>Recorded by</th></tr></thead>
                  <tbody>
                    {report.recentDoses.map((d) => (
                      <tr key={d.id}>
                        <td className="tnum">{d.dateKey}</td>
                        <td className="tnum">{d.localTime}</td>
                        <td className="bold">{d.medicationName} <span className="muted">{d.strength || ''}</span></td>
                        <td>{d.doseAmount}</td>
                        <td><Badge status={d.status} /></td>
                        <td className="muted">{d.recordedBy || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
