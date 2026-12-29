import { api } from '../../api/client.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function getPushSupport() {
  const hasSw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const hasPush = typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
  const isSecure = typeof window !== 'undefined' && window.isSecureContext;
  const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isStandalone = typeof window !== 'undefined'
    && (window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true);

  return {
    supported: hasSw && hasPush && isSecure,
    hasSw,
    hasPush,
    isSecure,
    isIos,
    isStandalone,
    permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  };
}

export async function getBrowserSubscription() {
  const support = getPushSupport();
  if (!support.supported) return null;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js')
    || await navigator.serviceWorker.ready;
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

export async function enablePushOnThisDevice(publicKey) {
  const support = getPushSupport();
  if (!support.isSecure) {
    throw new Error('Mobile push alerts require HTTPS (or localhost on desktop). Open the app via an HTTPS tunnel URL on your phone.');
  }
  if (!support.hasSw || !support.hasPush) {
    if (support.isIos && !support.isStandalone) {
      throw new Error('On iPhone/iPad, tap Share → Add to Home Screen first, then open MediCare AI from your Home Screen and enable alerts.');
    }
    throw new Error('This browser does not support Web Push notifications.');
  }
  if (!publicKey) {
    throw new Error('The server is missing VAPID push keys.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications are blocked in your browser settings. Allow notifications for this site and try again.'
      : 'Notification permission was dismissed.');
  }

  const registration = (await navigator.serviceWorker.register('/sw.js'))
    && await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = subscription.toJSON();
  const saved = await api('/push-subscriptions', {
    method: 'POST',
    body: {
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
    },
  });
  return { subscription, saved: saved.subscription };
}

export async function disablePushOnThisDevice(savedList = []) {
  const browserSub = await getBrowserSubscription();
  if (browserSub) {
    const match = savedList.find((s) => s.endpoint === browserSub.endpoint);
    if (match) {
      await api(`/push-subscriptions/${match.id}`, { method: 'DELETE' }).catch(() => {});
    }
    await browserSub.unsubscribe().catch(() => {});
  }
}
