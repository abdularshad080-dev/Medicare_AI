import { sendNotification, setVapidDetails } from 'web-push';
import { env } from '../config/env.js';

let configured = false;
if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
  setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  configured = true;
}

export function buildSafeNotificationCopy(type, doseInfo = null) {
  const hasMed = Boolean(doseInfo?.medicationName);
  const medLabel = hasMed
    ? `${doseInfo.medicationName}${doseInfo.strength ? ` ${doseInfo.strength}` : ''}`
    : null;
  const timePart = doseInfo?.localTime ? ` (${doseInfo.localTime})` : '';
  const amountPart = doseInfo?.doseAmount ? `${doseInfo.doseAmount}${timePart}` : 'Scheduled dose';

  switch (type) {
    case 'UPCOMING':
      return {
        title: medLabel ? `Upcoming: ${medLabel}` : 'MediCare AI',
        body: medLabel ? `${amountPart} is coming up soon.` : 'A scheduled dose is coming up soon.',
      };
    case 'DUE':
      return {
        title: medLabel ? `Time for ${medLabel}` : 'MediCare AI',
        body: medLabel ? `${amountPart} — Tap to mark Taken, Snooze, or Skip.` : 'A dose is due now.',
      };
    case 'FOLLOW_UP':
      return {
        title: medLabel ? `Reminder: ${medLabel}` : 'MediCare AI Reminder',
        body: medLabel ? `${amountPart} is still waiting. Tap to confirm.` : 'A scheduled dose is still waiting for confirmation.',
      };
    case 'UNCONFIRMED':
      return {
        title: 'MediCare AI · Unconfirmed Dose',
        body: medLabel ? `${medLabel}${timePart} has not been confirmed yet.` : 'A dose has not been confirmed yet.',
      };
    case 'ESCALATION':
      return {
        title: 'Caregiver Alert · Unacknowledged Dose',
        body: doseInfo?.patientName
          ? `${doseInfo.patientName} has an unconfirmed dose${timePart}. Please check in.`
          : 'A patient dose remains unconfirmed. Please check in.',
      };
    case 'MISSED':
      return { title: 'MediCare AI', body: 'A dose was marked missed.' };
    case 'SNOOZED':
      return {
        title: medLabel ? `Snoozed Reminder: ${medLabel}` : 'MediCare AI',
        body: medLabel ? `${amountPart} is due again.` : 'A snoozed dose reminder is due.',
      };
    case 'PROPOSAL':
      return { title: 'MediCare AI · Review Needed', body: 'A doctor proposed a medication change for review.' };
    case 'DAILY_SUMMARY':
      return { title: 'MediCare AI', body: 'Your daily care summary is ready.' };
    case 'INVITATION':
      return { title: 'MediCare AI', body: 'You have a new care group invitation.' };
    case 'TEST':
      return { title: 'MediCare AI', body: 'Test alert received! Dose reminders will pop up on this device.' };
    default:
      return { title: 'MediCare AI', body: 'Open the app to check care updates.' };
  }
}

export function isPushConfigured() {
  return configured;
}

export function getVapidPublicKey() {
  return configured ? env.VAPID_PUBLIC_KEY : null;
}

export async function sendWebPush(subscription, { type, tag, url = '/notifications', doseInfo = null }) {
  if (!configured) {
    return { delivered: false, expired: false, reason: 'VAPID keys not configured' };
  }

  const copy = buildSafeNotificationCopy(type, doseInfo);
  const payload = JSON.stringify({
    title: copy.title,
    body: copy.body,
    tag,
    url,
    doseId: doseInfo?.id ?? null,
    timestamp: Date.now(),
  });

  try {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      payload,
      {
        TTL: 3600,
        urgency: ['DUE', 'FOLLOW_UP', 'UNCONFIRMED', 'ESCALATION', 'SNOOZED', 'TEST'].includes(type) ? 'high' : 'normal',
      },
    );
    return { delivered: true, expired: false };
  } catch (error) {
    const code = error?.statusCode;
    if (code === 404 || code === 410) {
      return { delivered: false, expired: true, reason: `Subscription expired (${code})` };
    }
    throw error;
  }
}
