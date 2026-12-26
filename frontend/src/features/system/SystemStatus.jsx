import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import StatusRow from '../../components/ui/StatusRow.jsx';
import { useHealth } from './useHealth.js';

export default function SystemStatus() {
  const { health, check } = useHealth();

  return (
    <>
      <h1>System status</h1>
      <Card>
        <div aria-live="polite">
          <StatusRow label="Server" state={health.api} />
          <StatusRow label="Database" state={health.database} />
        </div>
      </Card>
      <Button onClick={check}>Check again</Button>
    </>
  );
}
