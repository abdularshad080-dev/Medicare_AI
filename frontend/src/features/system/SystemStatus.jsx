import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import StatusRow from '../../components/ui/StatusRow.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import { useHealth } from './useHealth.js';

export default function SystemStatus() {
  const { health, check } = useHealth();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>System status</h1>
          <p className="page-subtitle">Live health check from React through Express and Prisma to MySQL.</p>
        </div>
        <Button variant="secondary" onClick={check}><Icon.Refresh size={16} /> Check again</Button>
      </div>

      <Card noPad title="Core services">
        <div aria-live="polite">
          <StatusRow label="Express API server" description="Handles auth, authorization, schedules and AI requests" state={health.api} />
          <StatusRow label="MySQL 8 database" description="Connected through Prisma 7 MariaDB adapter" state={health.database} />
        </div>
      </Card>

      <div className="card mt-3">
        <h3 className="card-title mb-2">Security & architecture posture</h3>
        <div className="dl-grid">
          <div className="dl-item"><dt>Authentication</dt><dd>Argon2id + HttpOnly server-side sessions</dd></div>
          <div className="dl-item"><dt>Authorization</dt><dd>Per-patient CareMember permissions (404 / 403)</dd></div>
          <div className="dl-item"><dt>Push privacy</dt><dd>Generic lock-screen copy, zero medicine names</dd></div>
          <div className="dl-item"><dt>AI safety</dt><dd>Read-only context, refuses diagnosis & dose edits</dd></div>
        </div>
      </div>
    </>
  );
}
