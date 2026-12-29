// Adherence definition from docs/development-roadmap.md:
// Over doses whose time has passed, excluding CANCELLED and SKIPPED:
//   confirmedAdherence = taken / (taken + missed + unconfirmed)
// Always expose missed and unconfirmed separately beside it.

export function computeAdherence(doses, now = new Date()) {
  let taken = 0;
  let skipped = 0;
  let missed = 0;
  let unconfirmed = 0;
  let pending = 0;
  let dueNow = 0;
  let cancelled = 0;

  for (const dose of doses) {
    if (dose.status === 'CANCELLED') {
      cancelled += 1;
    } else if (dose.status === 'TAKEN') {
      taken += 1;
    } else if (dose.status === 'SKIPPED') {
      skipped += 1;
    } else if (dose.status === 'MISSED') {
      missed += 1;
    } else if (dose.status === 'UNCONFIRMED') {
      unconfirmed += 1;
    } else if (dose.status === 'PENDING') {
      pending += 1;
      if (new Date(dose.scheduledAt) <= now) dueNow += 1;
    }
  }

  const denominator = taken + missed + unconfirmed;
  const adherencePercent = denominator > 0 ? Math.round((taken / denominator) * 100) : null;

  return {
    taken,
    skipped,
    missed,
    unconfirmed,
    pending,
    dueNow,
    cancelled,
    totalCounted: denominator,
    adherencePercent,
  };
}
