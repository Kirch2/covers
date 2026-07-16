import { format, parse } from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';

const TIMEZONE = process.env['TIMEZONE'] ?? 'America/New_York';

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
