/**
 * Calendar days as they are in Finland, whatever the device says. The server counts days and weeks
 * in Europe/Helsinki, and privacy browsers such as LibreWolf report UTC as their time zone.
 * A date key is "YYYY-MM-DD".
 */
const helsinkiDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Helsinki',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DAY_MS = 86_400_000;

export function finnishDateKey(d: Date = new Date()): string {
  const parts = Object.fromEntries(helsinkiDate.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftDateKey(key: string, days: number): string {
  return new Date(Date.parse(key) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from the first date to the second; negative when the second is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday. */
export function finnishWeekday(d: Date = new Date()): number {
  return new Date(finnishDateKey(d)).getUTCDay();
}

/** The Monday of the week, which is how the server names weeks. */
export function finnishWeekKey(d: Date = new Date()): string {
  return shiftDateKey(finnishDateKey(d), -((finnishWeekday(d) + 6) % 7));
}
