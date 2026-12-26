import { describe, expect, it } from 'vitest';
import {
  describePointReason,
  describeWeeklyTask,
  summarizeEarned,
  xpEventStatus,
  type XpEventRow,
} from './points';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

const ALL_REASONS = [
  'price',
  'further_fuel',
  'still_right',
  'price_age',
  'photo',
  'wrong_price',
  'wrong_proved',
  'confirmed',
  'new_town',
  'fillup',
  'weeks_in_row',
  'weekly_task',
  'carried_over',
] as const;

describe('describePointReason', () => {
  it('has a distinct label in both languages for every server reason and a safe fallback', () => {
    for (const lang of ['fi', 'en'] as const) {
      const labels = ALL_REASONS.map((r) => describePointReason(r, lang));
      expect(new Set(labels).size).toBe(ALL_REASONS.length);
      expect(describePointReason('something_new', lang)).toBe(lang === 'fi' ? 'Pisteitä' : 'Points');
    }
  });

  it('uses counts for further_fuel and details for new_town and weeks_in_row', () => {
    expect(describePointReason('further_fuel', 'en', { count: 1 })).toBe('Another fuel');
    expect(describePointReason('further_fuel', 'en', { count: 2 })).toBe('Two more fuels');
    expect(describePointReason('further_fuel', 'en', { count: 3 })).toBe('Three more fuels');
    expect(describePointReason('further_fuel', 'fi', { count: 3 })).toBe('Kolme muuta polttoainetta');
    expect(describePointReason('new_town', 'fi', { detail: 'Jyväskylä' })).toBe('Uusi kunta: Jyväskylä');
    expect(describePointReason('weeks_in_row', 'en', { detail: '4' })).toBe('4 weeks in a row');
  });
});

describe('summarizeEarned', () => {
  it('ignores waiting or zero-point items and adds up equal reasons', () => {
    const lines = summarizeEarned(
      [
        { reason: 'price', points: 10, waiting: false, fuelType: '95E10', detail: null },
        { reason: 'further_fuel', points: 3, waiting: false, fuelType: '98E5', detail: null },
        { reason: 'further_fuel', points: 3, waiting: false, fuelType: 'diesel', detail: null },
        { reason: 'further_fuel', points: 3, waiting: false, fuelType: 'RE85', detail: null },
        { reason: 'price_age', points: 10, waiting: false, fuelType: '95E10', detail: null },
        { reason: 'photo', points: 5, waiting: false, fuelType: null, detail: null },
        { reason: 'confirmed', points: 10, waiting: true, fuelType: null, detail: null },
        { reason: 'price', points: 0, waiting: false, fuelType: null, detail: null },
      ],
      'en'
    );

    expect(lines).toEqual([
      { key: 'price', label: 'Price at the station', points: 10 },
      { key: 'further_fuel', label: 'Three more fuels', points: 9 },
      { key: 'price_age', label: 'Old or missing price', points: 10 },
      { key: 'photo', label: 'Photo of the sign', points: 5 },
    ]);
  });
});

describe('xpEventStatus', () => {
  const row = (over: Partial<XpEventRow>): XpEventRow => ({
    id: 1,
    reason: 'price',
    points: 10,
    stationId: 'fi-n-1',
    fuelType: '95E10',
    detail: null,
    createdAt: hoursAgo(2),
    confirmedAt: null,
    revokedAt: null,
    ...over,
  });

  it('distinguishes counted, waiting (<24h), lapsed (>=24h), and revoked', () => {
    expect(xpEventStatus(row({ confirmedAt: hoursAgo(1) }), NOW)).toBe('counted');
    expect(xpEventStatus(row({ createdAt: hoursAgo(5) }), NOW)).toBe('waiting');
    expect(xpEventStatus(row({ createdAt: hoursAgo(25) }), NOW)).toBe('lapsed');
    expect(xpEventStatus(row({ confirmedAt: hoursAgo(1), revokedAt: hoursAgo(0.5) }), NOW)).toBe('revoked');
  });
});

describe('describeWeeklyTask', () => {
  it('describes all 6 task kinds in Finnish and English', () => {
    const kinds = ['visits', 'stations', 'old_prices', 'whole_signs', 'towns', 'chains'] as const;
    for (const lang of ['fi', 'en'] as const) {
      const texts = kinds.map((kind) => describeWeeklyTask({ kind, goal: 3 }, lang));
      expect(new Set(texts).size).toBe(kinds.length);
      for (const text of texts) {
        expect(text).toContain('3');
      }
    }
  });
});
