import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const MAX_OUTBOX = 100;
export const outbox = []; // lets tests and dev tools inspect recently generated links

let transporter = null;
if (env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT || 587,
    secure: (env.SMTP_PORT || 587) === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
}

const SUBJECTS = {
  VERIFY_EMAIL: 'Verify your MediCare AI email address',
  RESET_PASSWORD: 'Reset your MediCare AI password',
  CARE_INVITATION: 'You have a MediCare AI care group invitation',
};

export function sendLink(to, purpose, link) {
  outbox.push({ to, purpose, link, sentAt: new Date().toISOString() });
  if (outbox.length > MAX_OUTBOX) outbox.shift();

  if (transporter && env.NODE_ENV !== 'test') {
    transporter
      .sendMail({
        from: env.SMTP_FROM,
        to,
        subject: SUBJECTS[purpose] || 'MediCare AI notification',
        text: `Open this link to continue:\n\n${link}\n\nIf you did not expect this email, you can ignore it.`,
      })
      .catch((err) => console.error(`[mailer] SMTP error (${purpose}):`, err.message));
    return;
  }

  if (env.NODE_ENV === 'production') {
    console.error(`No SMTP_HOST configured; ${purpose} email was not sent`);
    return;
  }
  console.log(`\n[email to ${to}] ${purpose}\n${link}\n`);
}

export function clearOutbox() {
  outbox.length = 0;
}
