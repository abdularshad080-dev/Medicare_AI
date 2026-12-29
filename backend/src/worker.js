import { prisma } from './lib/prisma.js';
import { generateAllUpcomingDoses } from './jobs/doseGenerator.js';
import { runReminderCycle } from './jobs/reminderProcessor.js';

const INTERVAL_MS = 60 * 1000;
let timer = null;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const doses = await generateAllUpcomingDoses({ daysAhead: 3 });
    const reminders = await runReminderCycle();
    if (doses > 0 || reminders.queued > 0 || reminders.unconfirmed > 0 || reminders.sent > 0) {
      console.log(`[worker] doses+${doses} unconfirmed:${reminders.unconfirmed} queued:${reminders.queued} sent:${reminders.sent} cancelled:${reminders.cancelled}`);
    }
  } catch (error) {
    console.error('[worker] tick error:', error.message);
  } finally {
    running = false;
  }
}

console.log('MediCare AI worker started (60s interval)');
await tick();
timer = setInterval(tick, INTERVAL_MS);

async function shutdown() {
  if (timer) clearInterval(timer);
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
