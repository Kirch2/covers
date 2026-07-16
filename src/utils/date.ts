import {
  format,
  parse,
  isWeekend as dfIsWeekend,
  isSameDay as dfIsSameDay,
  addDays as dfAddDays,
} from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';

const TIMEZONE = process.env['TIMEZONE'] ?? 'America/New_York';

/**
 * Formats a Date as "YYYY-MM-DD" in the configured timezone.
 */
export function formatDateForResy(date: Date): string {
  const zoned = toZonedTime(date, TIMEZONE);
  return format(zoned, 'yyyy-MM-dd');
}

/**
 * Parses a human time string like "7:30 PM", "19:30", "7pm" into a Date.
 * The date component is taken from referenceDate (defaults to today in the
 * configured timezone).
 */
export function parseTimeString(time: string, referenceDate?: Date): Date {
  const ref = referenceDate ?? new Date();
  const zonedRef = toZonedTime(ref, TIMEZONE);
  // Normalise to a consistent format so we can try multiple parse patterns
  const normalised = time.trim().toUpperCase();

  const datePart = format(zonedRef, 'yyyy-MM-dd');

  const formats = [
    'yyyy-MM-dd h:mm a',  // "7:30 PM"
    'yyyy-MM-dd H:mm',    // "19:30"
    'yyyy-MM-dd ha',      // "7PM"
    'yyyy-MM-dd h a',     // "7 PM"
    'yyyy-MM-dd hh:mm a', // "07:30 PM"
    'yyyy-MM-dd HH:mm',   // "19:30" (zero-padded)
  ];

  for (const fmt of formats) {
    try {
      const parsed = parse(`${datePart} ${normalised}`, fmt, zonedRef);
      if (!isNaN(parsed.getTime())) {
        // Convert the zoned wall-clock time back to a UTC-based Date
        return fromZonedTime(parsed, TIMEZONE);
      }
    } catch {
      // try next format
    }
  }

  throw new Error(`Unable to parse time string: "${time}"`);
}

/**
 * Returns true if the date falls on a Saturday or Sunday in the configured timezone.
 */
export function isWeekend(date: Date): boolean {
  const zoned = toZonedTime(date, TIMEZONE);
  return dfIsWeekend(zoned);
}

/**
 * Adds n days to date and returns a new Date. Does not mutate the original.
 */
export function addDays(date: Date, n: number): Date {
  return dfAddDays(date, n);
}

/**
 * Formats a Date as "7:30 PM" in the configured timezone.
 */
export function formatTimeForDisplay(date: Date): string {
  const zoned = toZonedTime(date, TIMEZONE);
  return format(zoned, 'h:mm a');
}

/**
 * Returns true when a and b fall on the same calendar day in the configured timezone.
 */
export function isSameDay(a: Date, b: Date): boolean {
  const zonedA = toZonedTime(a, TIMEZONE);
  const zonedB = toZonedTime(b, TIMEZONE);
  return dfIsSameDay(zonedA, zonedB);
}

/**
 * Sorts an array of slot-like objects (that have a `time` string) in
 * ascending chronological order. Returns a new array; does not mutate the input.
 */
export function sortSlotsByTime<T extends { time: string }>(slots: T[]): T[] {
  const reference = new Date();
  return [...slots].sort((a, b) => {
    const tA = parseTimeString(a.time, reference).getTime();
    const tB = parseTimeString(b.time, reference).getTime();
    return tA - tB;
  });
}
