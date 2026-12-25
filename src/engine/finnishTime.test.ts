import { describe, expect, it } from 'vitest';
import { daysBetween, finnishDateKey, finnishWeekKey, finnishWeekday, shiftDateKey } from './finnishTime';

describe('Finnish calendar days', () => {
  it('turns at midnight in Finland, not at midnight UTC', () => {
    expect(finnishDateKey(new Date('2026-12-24T21:59:00Z'))).toBe('2026-12-24');
    expect(finnishDateKey(new Date('2026-12-24T22:30:00Z'))).toBe('2026-12-25');
  });

  it('follows summer time', () => {
    expect(finnishDateKey(new Date('2026-07-01T20:59:00Z'))).toBe('2026-07-01');
    expect(finnishDateKey(new Date('2026-07-01T21:00:00Z'))).toBe('2026-07-02');
  });

  it('names a week after its Monday, like the server does', () => {
    expect(finnishWeekKey(new Date('2026-12-24T12:00:00Z'))).toBe('2026-12-21');
    expect(finnishWeekKey(new Date('2026-12-27T21:59:00Z'))).toBe('2026-12-21');
    expect(finnishWeekKey(new Date('2026-12-27T22:00:00Z'))).toBe('2026-12-28');
    expect(finnishWeekKey(new Date('2027-01-01T12:00:00Z'))).toBe('2026-12-28');
  });

  it('knows the weekday in Finland, Sunday being 0', () => {
    expect(finnishWeekday(new Date('2026-12-27T21:59:00Z'))).toBe(0);
    expect(finnishWeekday(new Date('2026-12-27T22:00:00Z'))).toBe(1);
  });

  it('moves between days across months, years and clock changes', () => {
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDateKey('2026-03-28', 2)).toBe('2026-03-30');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-12-25', '2026-12-24')).toBe(-1);
  });
});
