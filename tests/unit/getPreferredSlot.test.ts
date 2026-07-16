import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { type Slot } from '../../src/resy/types.js';
import { getPreferredSlot } from '../../src/resy/book.js';
import { filterSlotsByTime } from '../../src/resy/search.js';

// ---------------------------------------------------------------------------
// Timezone setup
// ---------------------------------------------------------------------------

let originalTZ: string | undefined;

beforeAll(() => {
  originalTZ = process.env['TIMEZONE'];
  process.env['TIMEZONE'] = 'America/New_York';
});

afterAll(() => {
  if (originalTZ === undefined) {
    delete process.env['TIMEZONE'];
  } else {
    process.env['TIMEZONE'] = originalTZ;
  }
});

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function makeSlot(time: string, partySize = 2): Slot {
  return { time, partySize, tableType: 'Indoor', token: 'tok-' + time };
}

// ---------------------------------------------------------------------------
// getPreferredSlot
// ---------------------------------------------------------------------------

describe('getPreferredSlot', () => {
  it('returns undefined when slots array is empty', () => {
    const result = getPreferredSlot([], '7:30 PM');
    expect(result).toBeUndefined();
  });

  it('returns the exact matching slot when preference matches a slot time exactly', () => {
    const slots = [
      makeSlot('6:00 PM'),
      makeSlot('7:30 PM'),
      makeSlot('9:00 PM'),
    ];
    const result = getPreferredSlot(slots, '7:30 PM');
    expect(result?.time).toBe('7:30 PM');
  });

  it('returns the closest slot when preference falls between two slots', () => {
    // Preference "7:45 PM": 7:30 PM is 15 min away, 8:00 PM is 15 min away.
    // Ties go to the first slot in iteration order (strict < comparison),
    // so "7:30 PM" (index 0) is returned.
    const slots = [
      makeSlot('7:30 PM'),
      makeSlot('8:00 PM'),
    ];
    const result = getPreferredSlot(slots, '7:45 PM');
    expect(result?.time).toBe('7:30 PM');
  });

  it('returns the single slot when only one slot exists', () => {
    const slots = [makeSlot('8:00 PM')];
    const result = getPreferredSlot(slots, '7:00 PM');
    expect(result?.time).toBe('8:00 PM');
  });

  it('returns a slot even when preference time format uses lowercase', () => {
    const slots = [
      makeSlot('7:00 PM'),
      makeSlot('7:30 PM'),
      makeSlot('8:00 PM'),
    ];
    const result = getPreferredSlot(slots, '7:30 pm');
    expect(result?.time).toBe('7:30 PM');
  });

  it('does not mutate the input array', () => {
    const slots = [
      makeSlot('6:00 PM'),
      makeSlot('7:30 PM'),
      makeSlot('9:00 PM'),
    ];
    const originalOrder = slots.map((s) => s.time);
    getPreferredSlot(slots, '7:30 PM');
    expect(slots.map((s) => s.time)).toEqual(originalOrder);
  });
});

// ---------------------------------------------------------------------------
// filterSlotsByTime
// ---------------------------------------------------------------------------

describe('filterSlotsByTime', () => {
  it('returns an empty array when slots is empty', () => {
    const result = filterSlotsByTime([], '7:30 PM');
    expect(result).toEqual([]);
  });

  it('returns all slots within the default 60-minute window', () => {
    // Preference: 7:30 PM. Default window: 60 min.
    // 6:30 PM is exactly 60 min before → included (delta <= windowMs).
    // 8:30 PM is exactly 60 min after  → included.
    const slots = [
      makeSlot('6:30 PM'),
      makeSlot('7:00 PM'),
      makeSlot('7:30 PM'),
      makeSlot('8:00 PM'),
      makeSlot('8:30 PM'),
    ];
    const result = filterSlotsByTime(slots, '7:30 PM');
    const times = result.map((s) => s.time);
    expect(times).toContain('6:30 PM');
    expect(times).toContain('7:00 PM');
    expect(times).toContain('7:30 PM');
    expect(times).toContain('8:00 PM');
    expect(times).toContain('8:30 PM');
    expect(result).toHaveLength(5);
  });

  it('excludes slots outside the default 60-minute window', () => {
    // Preference: 7:30 PM.
    // 6:00 PM is 90 min before → excluded.
    // 9:00 PM is 90 min after  → excluded.
    const slots = [
      makeSlot('6:00 PM'),
      makeSlot('7:30 PM'),
      makeSlot('9:00 PM'),
    ];
    const result = filterSlotsByTime(slots, '7:30 PM');
    const times = result.map((s) => s.time);
    expect(times).not.toContain('6:00 PM');
    expect(times).not.toContain('9:00 PM');
    expect(times).toContain('7:30 PM');
    expect(result).toHaveLength(1);
  });

  it('respects a custom windowMinutes parameter', () => {
    // Preference: 7:30 PM, window: 15 min.
    // 7:15 PM is exactly 15 min before → included.
    // 7:45 PM is exactly 15 min after  → included.
    // 7:00 PM is 30 min before          → excluded.
    // 8:00 PM is 30 min after           → excluded.
    const slots = [
      makeSlot('7:00 PM'),
      makeSlot('7:15 PM'),
      makeSlot('7:30 PM'),
      makeSlot('7:45 PM'),
      makeSlot('8:00 PM'),
    ];
    const result = filterSlotsByTime(slots, '7:30 PM', 15);
    const times = result.map((s) => s.time);
    expect(times).toContain('7:15 PM');
    expect(times).toContain('7:30 PM');
    expect(times).toContain('7:45 PM');
    expect(times).not.toContain('7:00 PM');
    expect(times).not.toContain('8:00 PM');
    expect(result).toHaveLength(3);
  });

  it('returns slots sorted closest-first', () => {
    // Preference: 7:30 PM.
    const slots = [
      makeSlot('6:30 PM'), // 60 min before
      makeSlot('7:00 PM'), // 30 min before
      makeSlot('7:30 PM'), // exact match (0 min)
      makeSlot('8:00 PM'), // 30 min after
      makeSlot('8:30 PM'), // 60 min after
    ];
    const result = filterSlotsByTime(slots, '7:30 PM');
    expect(result[0]?.time).toBe('7:30 PM');
    // The two 30-min slots should come before the two 60-min slots
    const times = result.map((s) => s.time);
    expect(times.indexOf('7:00 PM')).toBeLessThan(times.indexOf('6:30 PM'));
    expect(times.indexOf('8:00 PM')).toBeLessThan(times.indexOf('8:30 PM'));
  });

  it('returns an empty array when no slots fall within the window', () => {
    // Preference: 7:30 PM, window: 10 min.
    // All slots are more than 10 min away.
    const slots = [
      makeSlot('6:00 PM'),
      makeSlot('9:00 PM'),
    ];
    const result = filterSlotsByTime(slots, '7:30 PM', 10);
    expect(result).toEqual([]);
  });
});
