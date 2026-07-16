import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { parseTimeString } from '../../src/utils/date.js';

// Force a fixed timezone for all tests so results are deterministic regardless
// of where the tests run.
const TEST_TZ = 'America/New_York';
let originalTZ: string | undefined;

beforeAll(() => {
  originalTZ = process.env['TIMEZONE'];
  process.env['TIMEZONE'] = TEST_TZ;
});

afterAll(() => {
  if (originalTZ === undefined) {
    delete process.env['TIMEZONE'];
  } else {
    process.env['TIMEZONE'] = originalTZ;
  }
});

/** Render a Date as "7:30 PM" in the test timezone for assertions. */
function displayTime(date: Date): string {
  return format(toZonedTime(date, TEST_TZ), 'h:mm a');
}

describe('parseTimeString', () => {
  // Use a fixed reference date: 2026-03-20 (a Friday, after DST)
  const reference = new Date('2026-03-20T12:00:00Z');

  it('parses "7:30 PM"', () => {
    const result = parseTimeString('7:30 PM', reference);
    expect(displayTime(result)).toBe('7:30 PM');
  });

  it('parses "7:30 pm" (lowercase)', () => {
    const result = parseTimeString('7:30 pm', reference);
    expect(displayTime(result)).toBe('7:30 PM');
  });

  it('parses "19:30" (24-hour)', () => {
    const result = parseTimeString('19:30', reference);
    expect(displayTime(result)).toBe('7:30 PM');
  });

  it('parses "7PM" (no space, no minutes)', () => {
    const result = parseTimeString('7PM', reference);
    expect(displayTime(result)).toBe('7:00 PM');
  });

  it('parses "12:00 PM" (noon)', () => {
    const result = parseTimeString('12:00 PM', reference);
    expect(displayTime(result)).toBe('12:00 PM');
  });

  it('parses "12:00 AM" (midnight)', () => {
    const result = parseTimeString('12:00 AM', reference);
    expect(displayTime(result)).toBe('12:00 AM');
  });

  it('throws on an unparseable string', () => {
    expect(() => parseTimeString('not-a-time', reference)).toThrow();
  });

  it('defaults referenceDate to today when omitted', () => {
    // Just verify it does not throw and returns a valid Date
    const result = parseTimeString('6:00 PM');
    expect(result).toBeInstanceOf(Date);
    expect(isNaN(result.getTime())).toBe(false);
  });
});
