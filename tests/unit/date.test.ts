import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  formatDateForResy,
  parseTimeString,
  isWeekend,
  addDays,
  formatTimeForDisplay,
  isSameDay,
  sortSlotsByTime,
} from '../../src/utils/date.js';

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

// ---------------------------------------------------------------------------
// formatDateForResy
// ---------------------------------------------------------------------------
describe('formatDateForResy', () => {
  it('formats a date as YYYY-MM-DD', () => {
    // 2026-03-20 noon UTC — still 2026-03-20 in New York (UTC-4/UTC-5)
    const date = new Date('2026-03-20T12:00:00Z');
    expect(formatDateForResy(date)).toBe('2026-03-20');
  });

  it('respects timezone when UTC date and local date differ', () => {
    // 2026-03-20T03:00:00Z = 2026-03-19 23:00 in New York (UTC-4 after DST spring-forward on 2026-03-08)
    const date = new Date('2026-03-20T03:00:00Z');
    expect(formatDateForResy(date)).toBe('2026-03-19');
  });

  it('returns leading-zero padded month and day', () => {
    const date = new Date('2026-01-05T12:00:00Z');
    expect(formatDateForResy(date)).toBe('2026-01-05');
  });
});

// ---------------------------------------------------------------------------
// parseTimeString
// ---------------------------------------------------------------------------
describe('parseTimeString', () => {
  // Use a fixed reference date: 2026-03-20 (a Friday, after DST)
  const reference = new Date('2026-03-20T12:00:00Z');

  it('parses "7:30 PM"', () => {
    const result = parseTimeString('7:30 PM', reference);
    expect(formatTimeForDisplay(result)).toBe('7:30 PM');
  });

  it('parses "7:30 pm" (lowercase)', () => {
    const result = parseTimeString('7:30 pm', reference);
    expect(formatTimeForDisplay(result)).toBe('7:30 PM');
  });

  it('parses "19:30" (24-hour)', () => {
    const result = parseTimeString('19:30', reference);
    expect(formatTimeForDisplay(result)).toBe('7:30 PM');
  });

  it('parses "7PM" (no space, no minutes)', () => {
    const result = parseTimeString('7PM', reference);
    expect(formatTimeForDisplay(result)).toBe('7:00 PM');
  });

  it('parses "12:00 PM" (noon)', () => {
    const result = parseTimeString('12:00 PM', reference);
    expect(formatTimeForDisplay(result)).toBe('12:00 PM');
  });

  it('parses "12:00 AM" (midnight)', () => {
    const result = parseTimeString('12:00 AM', reference);
    expect(formatTimeForDisplay(result)).toBe('12:00 AM');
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

// ---------------------------------------------------------------------------
// isWeekend
// ---------------------------------------------------------------------------
describe('isWeekend', () => {
  it('returns true for a known Saturday (2026-03-21)', () => {
    // 2026-03-21 noon UTC is still Saturday in New York
    const saturday = new Date('2026-03-21T12:00:00Z');
    expect(isWeekend(saturday)).toBe(true);
  });

  it('returns true for a Sunday (2026-03-22)', () => {
    const sunday = new Date('2026-03-22T12:00:00Z');
    expect(isWeekend(sunday)).toBe(true);
  });

  it('returns false for a Monday (2026-03-23)', () => {
    const monday = new Date('2026-03-23T12:00:00Z');
    expect(isWeekend(monday)).toBe(false);
  });

  it('returns false for a Friday (2026-03-20)', () => {
    const friday = new Date('2026-03-20T12:00:00Z');
    expect(isWeekend(friday)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// addDays
// ---------------------------------------------------------------------------
describe('addDays', () => {
  it('returns the correct future date', () => {
    const base = new Date('2026-03-20T12:00:00Z');
    const result = addDays(base, 5);
    expect(formatDateForResy(result)).toBe('2026-03-25');
  });

  it('does not mutate the original date', () => {
    const base = new Date('2026-03-20T12:00:00Z');
    const original = base.getTime();
    addDays(base, 10);
    expect(base.getTime()).toBe(original);
  });

  it('handles negative days (going backwards)', () => {
    const base = new Date('2026-03-20T12:00:00Z');
    const result = addDays(base, -1);
    expect(formatDateForResy(result)).toBe('2026-03-19');
  });

  it('handles zero days (returns same day)', () => {
    const base = new Date('2026-03-20T12:00:00Z');
    const result = addDays(base, 0);
    expect(formatDateForResy(result)).toBe('2026-03-20');
  });
});

// ---------------------------------------------------------------------------
// formatTimeForDisplay
// ---------------------------------------------------------------------------
describe('formatTimeForDisplay', () => {
  it('returns "7:30 PM" format', () => {
    // Build a date that is 7:30 PM in New York. 2026-03-20 is after DST (UTC-4),
    // so 7:30 PM EST = 23:30 UTC.
    const date = new Date('2026-03-20T23:30:00Z');
    expect(formatTimeForDisplay(date)).toBe('7:30 PM');
  });

  it('returns "12:00 PM" for noon', () => {
    // New York UTC-4 after DST: noon NY = 16:00 UTC
    const date = new Date('2026-03-20T16:00:00Z');
    expect(formatTimeForDisplay(date)).toBe('12:00 PM');
  });

  it('returns "12:00 AM" for midnight', () => {
    // midnight NY = 04:00 UTC (UTC-4)
    const date = new Date('2026-03-21T04:00:00Z');
    expect(formatTimeForDisplay(date)).toBe('12:00 AM');
  });
});

// ---------------------------------------------------------------------------
// isSameDay
// ---------------------------------------------------------------------------
describe('isSameDay', () => {
  it('returns true when both dates are the same calendar day in the timezone', () => {
    const a = new Date('2026-03-20T12:00:00Z');
    const b = new Date('2026-03-20T20:00:00Z');
    expect(isSameDay(a, b)).toBe(true);
  });

  it('returns false for different calendar days', () => {
    const a = new Date('2026-03-20T12:00:00Z');
    const b = new Date('2026-03-21T12:00:00Z');
    expect(isSameDay(a, b)).toBe(false);
  });

  it('returns true for the same instant', () => {
    const a = new Date('2026-03-20T15:00:00Z');
    const b = new Date('2026-03-20T15:00:00Z');
    expect(isSameDay(a, b)).toBe(true);
  });

  it('handles timezone boundary: UTC same day but different local day', () => {
    // 2026-03-20T03:00:00Z = 2026-03-19 23:00 NY (UTC-4, post-DST)
    // 2026-03-20T12:00:00Z = 2026-03-20 08:00 NY
    const a = new Date('2026-03-20T03:00:00Z'); // local: March 19
    const b = new Date('2026-03-20T12:00:00Z'); // local: March 20
    expect(isSameDay(a, b)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// sortSlotsByTime
// ---------------------------------------------------------------------------
describe('sortSlotsByTime', () => {
  const reference = new Date('2026-03-20T12:00:00Z');

  it('sorts slots in ascending chronological order', () => {
    const slots = [
      { time: '9:00 PM', token: 'c', partySize: 2, tableType: 'Indoor' },
      { time: '6:00 PM', token: 'a', partySize: 2, tableType: 'Indoor' },
      { time: '7:30 PM', token: 'b', partySize: 2, tableType: 'Bar' },
    ];
    const sorted = sortSlotsByTime(slots);
    expect(sorted.map((s) => s.time)).toEqual(['6:00 PM', '7:30 PM', '9:00 PM']);
  });

  it('does not mutate the original array', () => {
    const slots = [
      { time: '8:00 PM', token: 'b', partySize: 2, tableType: 'Indoor' },
      { time: '6:00 PM', token: 'a', partySize: 2, tableType: 'Indoor' },
    ];
    const original = slots.map((s) => s.time);
    sortSlotsByTime(slots);
    expect(slots.map((s) => s.time)).toEqual(original);
  });

  it('returns an empty array for empty input', () => {
    expect(sortSlotsByTime([])).toEqual([]);
  });

  it('handles a single slot', () => {
    const slots = [{ time: '7:00 PM', token: 'x', partySize: 2, tableType: 'Patio' }];
    expect(sortSlotsByTime(slots)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// DST edge case
// ---------------------------------------------------------------------------
describe('DST edge case', () => {
  it('formatDateForResy is correct for a date straddling the spring-forward boundary', () => {
    // In 2026 the US spring-forward happens on 2026-03-08 at 2:00 AM local.
    // At 2026-03-08T06:59:00Z clocks are still on EST (UTC-5), local = 01:59
    // At 2026-03-08T07:00:00Z clocks jump to EDT (UTC-4), local = 03:00
    const beforeSpringForward = new Date('2026-03-08T06:59:00Z'); // 1:59 AM EST
    const afterSpringForward = new Date('2026-03-08T07:01:00Z');  // 3:01 AM EDT

    // Both are still 2026-03-08 in New York
    expect(formatDateForResy(beforeSpringForward)).toBe('2026-03-08');
    expect(formatDateForResy(afterSpringForward)).toBe('2026-03-08');
  });

  it('parseTimeString produces a valid time across the DST boundary', () => {
    // Reference date is the spring-forward day
    const dstDay = new Date('2026-03-08T12:00:00Z');
    const result = parseTimeString('6:00 PM', dstDay);
    expect(result).toBeInstanceOf(Date);
    expect(isNaN(result.getTime())).toBe(false);
    expect(formatTimeForDisplay(result)).toBe('6:00 PM');
  });

  it('formatDateForResy is correct for fall-back boundary', () => {
    // US fall-back in 2026 is on 2026-11-01 at 2:00 AM local.
    // 2026-11-01T05:59:00Z = 1:59 AM EDT (UTC-4) => local date still Nov 1
    // 2026-11-01T06:01:00Z = 1:01 AM EST (UTC-5) => local date still Nov 1
    const beforeFallBack = new Date('2026-11-01T05:59:00Z');
    const afterFallBack = new Date('2026-11-01T06:01:00Z');

    expect(formatDateForResy(beforeFallBack)).toBe('2026-11-01');
    expect(formatDateForResy(afterFallBack)).toBe('2026-11-01');
  });
});
