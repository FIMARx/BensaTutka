import { describe, expect, it } from 'vitest';
import { buildChecks, shouldAsk, stepPrice } from './priceCheck';

const NOW = 1_800_000_000_000;
const isoAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe('buildChecks', () => {
  const prices = {
    '95E10': { price: 1.899, reportId: 10 },
    '98E5': { price: 1.989, reportId: 11 },
    diesel: { price: 1.759, reportId: 12 },
  };

  it('marks every priced fuel as right in allRight mode at the station, keeping screen reportIds', () => {
    expect(
      buildChecks({
        prices,
        mode: 'allRight',
        atStation: true,
        ownReportIds: new Set(),
      })
    ).toEqual([
      { fuelType: '95E10', answer: 'right', reportId: 10 },
      { fuelType: '98E5', answer: 'right', reportId: 11 },
      { fuelType: 'diesel', answer: 'right', reportId: 12 },
    ]);
  });

  it('sends new with the same price for own reports instead of right', () => {
    expect(
      buildChecks({
        prices,
        mode: 'allRight',
        atStation: true,
        ownReportIds: new Set([11]),
      })
    ).toEqual([
      { fuelType: '95E10', answer: 'right', reportId: 10 },
      { fuelType: '98E5', answer: 'new', price: 1.989, reportId: 11 },
      { fuelType: 'diesel', answer: 'right', reportId: 12 },
    ]);
  });

  it('marks changed fuels as new and untouched fuels as right at the station', () => {
    expect(
      buildChecks({
        prices,
        changes: { diesel: 1.789, RE85: 1.419 },
        mode: 'changes',
        atStation: true,
        ownReportIds: new Set([10]),
      })
    ).toEqual([
      { fuelType: '95E10', answer: 'new', price: 1.899, reportId: 10 },
      { fuelType: '98E5', answer: 'right', reportId: 11 },
      { fuelType: 'diesel', answer: 'new', price: 1.789, reportId: 12 },
      { fuelType: 'RE85', answer: 'new', price: 1.419, reportId: null },
    ]);
  });

  it('never sends right when not at the station', () => {
    expect(
      buildChecks({
        prices,
        mode: 'allRight',
        atStation: false,
      })
    ).toEqual([]);

    expect(
      buildChecks({
        prices,
        changes: { diesel: 1.789 },
        mode: 'changes',
        atStation: false,
      })
    ).toEqual([{ fuelType: 'diesel', answer: 'new', price: 1.789, reportId: 12 }]);
  });

  it('sends only the chosen fuel as wrong in wrong mode, with its reportId', () => {
    expect(
      buildChecks({
        prices,
        mode: 'wrong',
        wrongFuel: '95E10',
        atStation: false,
      })
    ).toEqual([{ fuelType: '95E10', answer: 'wrong', reportId: 10 }]);

    expect(
      buildChecks({
        prices,
        mode: 'wrong',
        wrongFuel: 'RE85',
        atStation: true,
      })
    ).toEqual([]);
  });
});

describe('stepPrice', () => {
  it('steps by cents and rounds cleanly to 3 decimals', () => {
    expect(stepPrice(1.759, 'diesel', 5)).toBe(1.809);
    expect(stepPrice(1.759, 'diesel', 1)).toBe(1.769);
    expect(stepPrice(1.759, 'diesel', -1)).toBe(1.749);
    expect(stepPrice(1.759, 'diesel', -5)).toBe(1.709);
  });

  it('clamps inside fuel bounds', () => {
    expect(stepPrice(1.51, '95E10', -5)).toBe(1.5);
    expect(stepPrice(1.06, 'RE85', -5)).toBe(1.05);
    expect(stepPrice(2.94, '98E5', 5)).toBe(2.95);
  });
});

describe('shouldAsk', () => {
  const freshStation = {
    id: 'st-1',
    supportsRe85: false,
    prices: {
      '95E10': { updatedAt: isoAgo(30), checkedAt: isoAgo(30) },
      '98E5': { updatedAt: isoAgo(40), checkedAt: isoAgo(40) },
      diesel: { updatedAt: isoAgo(50), checkedAt: isoAgo(50) },
    },
  };

  it('does not ask when not at the station', () => {
    expect(
      shouldAsk({
        at: null,
        station: freshStation,
        dismissed: null,
        now: NOW,
      })
    ).toBe(false);
  });

  it('does not ask when all station prices were checked within 3 hours', () => {
    expect(
      shouldAsk({
        at: { stationId: 'st-1', stoppedAt: NOW - 10_000 },
        station: freshStation,
        dismissed: null,
        now: NOW,
      })
    ).toBe(false);
  });

  it('asks when any price was last checked 3 hours ago or more, or is missing', () => {
    expect(
      shouldAsk({
        at: { stationId: 'st-1', stoppedAt: NOW - 10_000 },
        station: {
          ...freshStation,
          prices: {
            ...freshStation.prices,
            diesel: { updatedAt: isoAgo(180), checkedAt: isoAgo(180) },
          },
        },
        dismissed: null,
        now: NOW,
      })
    ).toBe(true);

    expect(
      shouldAsk({
        at: { stationId: 'st-1', stoppedAt: NOW - 10_000 },
        station: {
          id: 'st-1',
          prices: { '95E10': { updatedAt: isoAgo(20) } },
        },
        dismissed: null,
        now: NOW,
      })
    ).toBe(true);
  });

  it('asks only once per visit after the driver dismissed it', () => {
    const staleStation = {
      id: 'st-1',
      prices: { '95E10': { updatedAt: isoAgo(240) } },
    };

    expect(
      shouldAsk({
        at: { stationId: 'st-1', stoppedAt: NOW - 5_000 },
        station: staleStation,
        dismissed: { stationId: 'st-1', at: NOW - 60_000 },
        now: NOW,
      })
    ).toBe(false);

    // Different station or after 3 hours → ask again
    expect(
      shouldAsk({
        at: { stationId: 'st-1', stoppedAt: NOW - 5_000 },
        station: staleStation,
        dismissed: { stationId: 'st-2', at: NOW - 60_000 },
        now: NOW,
      })
    ).toBe(true);

    expect(
      shouldAsk({
        at: { stationId: 'st-1', stoppedAt: NOW - 5_000 },
        station: staleStation,
        dismissed: { stationId: 'st-1', at: NOW - 3 * 60 * 60_000 },
        now: NOW,
      })
    ).toBe(true);
  });
});
