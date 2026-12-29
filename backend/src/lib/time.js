// Timezone-safe helpers using built-in Intl.DateTimeFormat (no extra deps).

const DEFAULT_TZ = 'Asia/Kolkata';

export function validTimeZone(tz) {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz || DEFAULT_TZ });
    return tz || DEFAULT_TZ;
  } catch {
    return DEFAULT_TZ;
  }
}

// Returns { year, month, day, hour, minute, second, weekday } in the given time zone.
export function getLocalParts(date, timeZone = DEFAULT_TZ) {
  const tz = validTimeZone(timeZone);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const map = {};
  for (const part of formatter.formatToParts(date)) {
    map[part.type] = part.value;
  }
  const hour = map.hour === '24' ? 0 : Number(map.hour);
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: weekdays[map.weekday] ?? 0,
    dateKey: `${map.year}-${map.month}-${map.day}`,
  };
}

// Offset in ms between UTC and local wall clock at `date` (local - utc).
function getTimeZoneOffsetMs(date, timeZone) {
  const parts = getLocalParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const floored = Math.floor(date.getTime() / 1000) * 1000;
  return asUtc - floored;
}

// Convert a local wall-clock dateKey ("YYYY-MM-DD") and time ("HH:MM") in timeZone to a UTC Date.
export function localToUtc(dateKey, localTime, timeZone = DEFAULT_TZ) {
  const tz = validTimeZone(timeZone);
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = localTime.split(':').map(Number);
  const guessUtc = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
  const offset1 = getTimeZoneOffsetMs(guessUtc, tz);
  const candidate = new Date(guessUtc.getTime() - offset1);
  // Second pass handles DST transitions cleanly.
  const offset2 = getTimeZoneOffsetMs(candidate, tz);
  return offset2 === offset1 ? candidate : new Date(guessUtc.getTime() - offset2);
}

// Format a Date object stored as MySQL @db.Date to "YYYY-MM-DD" without TZ drift.
export function toDateKey(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey, days) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return toDateKey(dt);
}

export function daysBetweenDateKeys(startKey, endKey) {
  const [y1, m1, d1] = startKey.split('-').map(Number);
  const [y2, m2, d2] = endKey.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function dayOfWeekForDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function utcBoundsForLocalDay(dateKey, timeZone = DEFAULT_TZ) {
  const start = localToUtc(dateKey, '00:00', timeZone);
  const end = localToUtc(addDaysToDateKey(dateKey, 1), '00:00', timeZone);
  return { start, end };
}

export function formatLocalTime(date, timeZone = DEFAULT_TZ) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: validTimeZone(timeZone),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}
