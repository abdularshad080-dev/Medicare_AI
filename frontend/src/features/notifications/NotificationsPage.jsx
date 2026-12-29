import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { Icon } from '../../components/ui/Icons.jsx';
import { useAppShell } from '../../layouts/AppLayout.jsx';
import {
  disablePushOnThisDevice,
  enablePushOnThisDevice,
  getBrowserSubscription,
  getPushSupport,
} from './pushClient.js';

function deviceLabel(endpoint = '') {
  if (endpoint.includes('fcm.googleapis.com')) return 'Chrome / Android device';
  if (endpoint.includes('web.push.apple.com')) return 'Safari / iPhone or Mac';
  if (endpoint.includes('push.services.mozilla.com')) return 'Firefox device';
  if (endpoint.includes('notify.windows.com')) return 'Edge / Windows device';
  return 'Subscribed browser device';
}

export default function NotificationsPage() {
  const { refreshShell } = useAppShell();
  const [data, setData] = useState({ notifications: [], unreadCount: 0 });
  const [filter, setFilter] = useState('all');
  const [vapid, setVapid] = useState(null);
  const [subscriptions, setSubscriptions] = useState([]);
  const [currentEndpoint, setCurrentEndpoint] = useState(null);
  const [support, setSupport] = useState(() => getPushSupport());
  const [busyPush, setBusyPush] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const [notifs, pushInfo, subsRes, browserSub] = await Promise.all([
      api(`/notifications${filter === 'unread' ? '?unread=true' : ''}`),
      api('/notifications/vapid-public-key').catch(() => null),
      api('/push-subscriptions').catch(() => ({ subscriptions: [] })),
      getBrowserSubscription().catch(() => null),
    ]);
    setData(notifs);
    setVapid(pushInfo);
    setSubscriptions(subsRes.subscriptions || []);
    setCurrentEndpoint(browserSub?.endpoint || null);
    setSupport(getPushSupport());
  }, [filter]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function markRead(id) {
    await api(`/notifications/${id}/read`, { method: 'POST' });
    await Promise.all([load(), refreshShell()]);
  }

  async function markAll() {
    await api('/notifications/read-all', { method: 'POST' });
    await Promise.all([load(), refreshShell()]);
  }

  async function handleEnablePush() {
    setError('');
    setNotice('');
    setBusyPush(true);
    try {
      await enablePushOnThisDevice(vapid?.publicKey);
      await load();
      setNotice('Alerts enabled on this device! Tap "Send test alert" to see it pop up now.');
    } catch (e) {
      setError(e.message);
      setSupport(getPushSupport());
    } finally {
      setBusyPush(false);
    }
  }

  async function handleDisablePush() {
    setError('');
    setNotice('');
    setBusyPush(true);
    try {
      await disablePushOnThisDevice(subscriptions);
      await load();
      setNotice('Pop-up alerts disabled on this device.');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyPush(false);
    }
  }

  async function handleRemoveDevice(id) {
    setError('');
    try {
      await api(`/push-subscriptions/${id}`, { method: 'DELETE' });
      await load();
      setNotice('Device removed from push alerts.');
    } catch (e) {
      setError(e.message);
    }
  }

  async function handleTestPush() {
    setError('');
    setNotice('');
    setBusyPush(true);
    try {
      const res = await api('/notifications/test-push', { method: 'POST' });
      await load();
      setNotice(`Test notification sent to ${res.sent} device(s)! Check your notification tray.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyPush(false);
    }
  }

  const isSubscribedHere = Boolean(
    currentEndpoint && subscriptions.some((s) => s.endpoint === currentEndpoint),
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Alerts & mobile notifications</h1>
          <p className="page-subtitle">Real W3C Web Push pop-up reminders for phones and desktops, with privacy-safe text.</p>
        </div>
        <div className="page-actions">
          <div className="segmented">
            <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All</button>
            <button type="button" className={filter === 'unread' ? 'active' : ''} onClick={() => setFilter('unread')}>
              Unread ({data.unreadCount})
            </button>
          </div>
          {data.unreadCount > 0 && (
            <Button variant="secondary" size="sm" onClick={markAll}>
              <Icon.Check size={14} /> Mark all read
            </Button>
          )}
        </div>
      </div>

      {error && <div className="banner banner-danger mb-3" role="alert"><div className="banner-body"><Icon.AlertTriangle size={16} /><span>{error}</span></div></div>}
      {notice && <div className="banner banner-success mb-3" role="status"><div className="banner-body"><Icon.CheckCircle size={16} /><span>{notice}</span></div></div>}

      <Card
        className="mb-3"
        title="Pop-up alerts on this device"
        subtitle="Works even when the app tab is closed or the phone screen is locked."
        actions={
          isSubscribedHere
            ? <Badge tone="green"><Icon.CheckCircle size={13} /> Active on this device</Badge>
            : support.permission === 'denied'
              ? <Badge tone="red"><Icon.AlertTriangle size={13} /> Blocked in browser</Badge>
              : !vapid?.configured
                ? <Badge tone="amber">Server missing VAPID keys</Badge>
                : <Badge tone="slate">Not enabled yet</Badge>
        }
      >
        <div className="stack-sm">
          <div className="row-inline">
            {isSubscribedHere ? (
              <>
                <Button onClick={handleTestPush} disabled={busyPush}>
                  <Icon.Bell size={15} /> {busyPush ? 'Sending…' : 'Send test alert'}
                </Button>
                <Button variant="secondary" onClick={handleDisablePush} disabled={busyPush}>
                  Disable on this device
                </Button>
              </>
            ) : (
              <Button onClick={handleEnablePush} disabled={busyPush || !vapid?.configured}>
                <Icon.Bell size={15} /> {busyPush ? 'Enabling…' : 'Enable alerts on this device'}
              </Button>
            )}
            {!isSubscribedHere && subscriptions.length > 0 && (
              <Button variant="secondary" onClick={handleTestPush} disabled={busyPush}>
                Send test to {subscriptions.length} saved device(s)
              </Button>
            )}
          </div>

          {!support.isSecure && (
            <div className="banner banner-warn small mt-1">
              <div className="banner-body">
                <Icon.AlertTriangle size={16} />
                <span>Mobile browsers require <strong>HTTPS</strong> for push notifications. Open this app through an HTTPS URL (e.g., <code>cloudflared tunnel --url http://localhost:5173</code>) on your phone.</span>
              </div>
            </div>
          )}

          {support.isIos && !support.isStandalone && (
            <div className="banner banner-info small mt-1">
              <div className="banner-body">
                <Icon.Bell size={16} />
                <span>On <strong>iPhone / iPad (iOS 16.4+)</strong>: tap <strong>Share → Add to Home Screen</strong>, open MediCare AI from your Home Screen icon, then tap Enable.</span>
              </div>
            </div>
          )}

          <div className="banner banner-info small mt-1">
            <div className="banner-body">
              <Icon.Lock size={16} />
              <span>
                <strong>Privacy-safe lock-screen copy:</strong> Pop-ups only say <em>“A dose is due now”</em> — never the medicine name.
                {' '}Android Chrome works directly over HTTPS; iOS Safari works when added to the Home Screen.
              </span>
            </div>
          </div>

          {subscriptions.length > 0 && (
            <div className="mt-2">
              <div className="field-label mb-2">Connected devices ({subscriptions.length})</div>
              <div className="stack-sm">
                {subscriptions.map((sub) => (
                  <div key={sub.id} className="row-between" style={{ padding: '9px 12px', border: '1px solid var(--line)', borderRadius: 8 }}>
                    <div>
                      <div className="small bold">
                        {deviceLabel(sub.endpoint)}
                        {sub.endpoint === currentEndpoint && <span className="muted"> · This device</span>}
                      </div>
                      <div className="tiny muted">Added {new Date(sub.createdAt).toLocaleString()}</div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => handleRemoveDevice(sub.id)}>
                      <Icon.Trash size={14} /> Remove
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card noPad title="Alert history">
        {data.notifications.length === 0 ? (
          <EmptyState
            icon={Icon.Bell}
            title={filter === 'unread' ? 'No unread alerts' : 'No alerts yet'}
            description="When scheduled doses approach or pass their grace window, reminders appear here and pop up on subscribed devices."
          />
        ) : (
          <div>
            {data.notifications.map((n) => (
              <div key={n.id} className={`list-row ${n.readAt ? '' : 'unread'}`}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div className="row-inline">
                    <Badge status={n.type === 'UNCONFIRMED' ? 'UNCONFIRMED' : n.type === 'MISSED' ? 'MISSED' : 'PENDING'}>
                      {n.type.toLowerCase().replaceAll('_', ' ')}
                    </Badge>
                    <Link to={`/patients/${n.patientId}`} className="bold">{n.patientName}</Link>
                    {n.doseTime && <span className="tiny muted tnum">{n.doseTime}</span>}
                  </div>
                  <div className="small mt-1">{n.detail || n.message}</div>
                  <div className="tiny muted mt-1">{new Date(n.createdAt).toLocaleString()}</div>
                </div>
                <div className="row-inline">
                  <Link to={`/patients/${n.patientId}`} className="btn btn-secondary btn-sm">Open</Link>
                  {!n.readAt && (
                    <Button variant="ghost" size="sm" onClick={() => markRead(n.id)}>Mark read</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
