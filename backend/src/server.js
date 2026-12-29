import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { generateAllUpcomingDoses } from './jobs/doseGenerator.js';
import { runReminderCycle } from './jobs/reminderProcessor.js';

const server = app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`API running on http://localhost:${env.PORT}`);
});

// Automatically run the reminder scheduler inside the API process in local dev
// so scheduled mobile alerts fire even without starting a separate worker terminal.
const inlineWorkerEnabled = env.ENABLE_INLINE_WORKER
  ? env.ENABLE_INLINE_WORKER === 'true'
  : env.NODE_ENV === 'development';

let workerTimer = null;
let ticking = false;

async function runInlineTick() {
  if (ticking) return;
  ticking = true;
  try {
    await generateAllUpcomingDoses({ daysAhead: 3 });
    const res = await runReminderCycle();
    if (res.sent > 0 || res.unconfirmed > 0 || res.failed > 0) {
      console.log(`[reminders] unconfirmed:${res.unconfirmed} queued:${res.queued} sent:${res.sent} failed:${res.failed}`);
    }
  } catch (error) {
    console.error('[reminders] tick error:', error.message);
  } finally {
    ticking = false;
  }
}

if (inlineWorkerEnabled) {
  console.log('Inline reminder scheduler enabled (every 30s)');
  runInlineTick();
  workerTimer = setInterval(runInlineTick, 30 * 1000);
}

function shutdown() {
  if (workerTimer) clearInterval(workerTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
