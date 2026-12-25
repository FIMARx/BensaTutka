import { describe, expect, it } from 'vitest';
import type { FuelType, Station } from '../types/fuel';
import {
  assessReport,
  describePriceProblem,
  explainReportXp,
  flagsUntilRejected,
  isAtStation,
  isReadFromPhoto,
  parsePriceInput,
  readReport,
} from './priceReport';

const texts = (filled: Partial<Record<FuelType, string>>): Record<FuelType, string> => ({
  '95E10': '',
  '98E5': '',
  diesel: '',
  RE85: '',
  ...filled,
});

describe('parsePriceInput', () => {
  it('reads Finnish and English decimals', () => {
    expect(parsePriceInput('1,99')).toBe(1.99);
    expect(parsePriceInput(' 2.049 ')).toBe(2.049);
  });

  it('reads a price written without the decimal sign, as on many price signs', () => {
    expect(parsePriceInput('2049')).toBe(2.049);
    expect(parsePriceInput('204,9')).toBe(2.049);
  });

  it('is null for anything that is not one number', () => {
    for (const text of ['', 'abc', '2,049 €', '1,9,9', '-2,049', '0']) {
      expect(parsePriceInput(text)).toBeNull();
    }
  });
});

describe('readReport', () => {
  it('publishes what the driver changed and nothing else', () => {
    const report = readReport(texts({ '95E10': '2,044', diesel: '1,999' }), ['diesel'], '95E10');
    expect(report).toEqual({ updates: [{ fuelType: 'diesel', price: 1.999 }], problem: null });
  });

  it('confirms the price that is shown when nothing was changed', () => {
    const report = readReport(texts({ '95E10': '2,044', diesel: '1,999' }), [], '95E10');
    expect(report.updates).toEqual([{ fuelType: '95E10', price: 2.044 }]);
  });

  it('has nothing to publish while the price is empty', () => {
    expect(readReport(texts({}), [], '95E10')).toEqual({ updates: [], problem: null });
    expect(readReport(texts({ diesel: '1,999' }), ['95E10', 'diesel'], '95E10')).toEqual({
      updates: [{ fuelType: 'diesel', price: 1.999 }],
      problem: null,
    });
  });

  it('says which price the server would punish before it is sent', () => {
    const problemOf = (fuelType: FuelType, text: string) =>
      readReport(texts({ [fuelType]: text }), [fuelType], fuelType).problem;
    expect(problemOf('diesel', '1,499')).toEqual({ fuelType: 'diesel', kind: 'too-low' });
    expect(problemOf('diesel', '1,5')).toBeNull();
    expect(problemOf('RE85', '1,05')).toBeNull();
    expect(problemOf('RE85', '1,049')).toEqual({ fuelType: 'RE85', kind: 'too-low' });
    expect(problemOf('98E5', '2,95')).toBeNull();
    expect(problemOf('98E5', '2,951')).toEqual({ fuelType: '98E5', kind: 'too-high' });
    expect(problemOf('98E5', '2,0x')).toEqual({ fuelType: '98E5', kind: 'unreadable' });
  });
});

describe('describePriceProblem', () => {
  it('names the fuel and the limit, written the way the reader writes prices', () => {
    expect(describePriceProblem({ fuelType: '95E10', kind: 'too-low' }, 'fi')).toContain('1,500 €/L');
    expect(describePriceProblem({ fuelType: 'RE85', kind: 'too-low' }, 'en')).toContain('1.050 €/L');
    expect(describePriceProblem({ fuelType: 'diesel', kind: 'too-high' }, 'en')).toContain('2.950 €/L');
    for (const kind of ['unreadable', 'too-low', 'too-high'] as const) {
      expect(describePriceProblem({ fuelType: 'diesel', kind }, 'en')).toMatch(/^Diesel/);
    }
  });
});

describe('assessReport', () => {
  const station = (id: string, prices: Partial<Record<FuelType, number>>): Station => ({
    id,
    name: `Neste ${id}`,
    brand: 'Neste',
    address: '',
    city: 'Tampere',
    region: 'Pirkanmaa',
    lat: 61.5,
    lng: 23.76,
    perks: [],
    prices: Object.fromEntries(
      Object.entries(prices).map(([fuelType, price]) => [
        fuelType,
        {
          price,
          previousPrice: price,
          updatedAt: new Date().toISOString(),
          reporter: 'Matti',
          reporterTrust: 80,
          confirmations: 0,
          flags: 0,
          photoVerified: true,
          gpsVerified: true,
          source: 'community',
        },
      ])
    ),
  });
  const nearby = ['a', 'b', 'c', 'd'].map((id) => station(id, { '95E10': 2.049, diesel: 1.999 }));
  const reported = station('mine', {});
  const atStation = { photoVerified: false, gpsVerified: true };

  it('goes by the most suspicious price in the report', () => {
    const usual = [{ fuelType: 'diesel' as const, price: 1.989 }];
    const oneOdd = [...usual, { fuelType: '95E10' as const, price: 1.749 }];
    expect(assessReport(reported, usual, atStation, nearby, 'en')?.status).toBe('verified');
    expect(assessReport(reported, oneOdd, atStation, nearby, 'en')?.status).toBe('suspected_troll');
    expect(assessReport(reported, [...oneOdd].reverse(), atStation, nearby, 'en')?.status).toBe(
      'suspected_troll'
    );
  });

  it('has nothing to say about an empty report', () => {
    expect(assessReport(reported, [], atStation, nearby, 'en')).toBeNull();
  });
});

describe('isAtStation', () => {
  const station = { lat: 60.1699, lng: 24.9384 };
  const now = Date.parse('2026-12-25T12:00:00Z');
  const minutesAgo = (min: number) => now - min * 60_000;

  it('needs a measured position close to the station', () => {
    expect(isAtStation({ lat: 60.1705, lng: 24.94, at: minutesAgo(1) }, station, now)).toBe(true);
    expect(isAtStation({ lat: 60.19, lng: 24.94, at: minutesAgo(1) }, station, now)).toBe(false);
    expect(isAtStation(null, station, now)).toBe(false);
  });

  it('does not trust a position from before the drive', () => {
    expect(isAtStation({ ...station, at: minutesAgo(14) }, station, now)).toBe(true);
    expect(isAtStation({ ...station, at: minutesAgo(16) }, station, now)).toBe(false);
  });
});

describe('isReadFromPhoto', () => {
  const scanned = { '95E10': 1.989, diesel: 1.899 };

  it('needs a price that is sent as it was read from the photo', () => {
    expect(isReadFromPhoto([{ fuelType: '95E10', price: 1.989 }], scanned)).toBe(true);
    const oneCorrected = [
      { fuelType: '95E10' as const, price: 1.979 },
      { fuelType: 'diesel' as const, price: 1.899 },
    ];
    expect(isReadFromPhoto(oneCorrected, scanned)).toBe(true);
  });

  it('is false when all prices were typed, or the photo showed none of them', () => {
    expect(isReadFromPhoto([{ fuelType: '95E10', price: 1.979 }], scanned)).toBe(false);
    expect(isReadFromPhoto([{ fuelType: '98E5', price: 1.989 }], scanned)).toBe(false);
    expect(isReadFromPhoto([{ fuelType: '95E10', price: 1.989 }], {})).toBe(false);
  });
});

describe('explainReportXp', () => {
  it('names what the server paid for, the biggest first', () => {
    const everything = { grades: 3, photoVerified: true, gpsVerified: true, wasStale: true };
    expect(explainReportXp(everything, 'en')).toEqual([
      'Old price updated (+35 XP)',
      'Photo of the sign (+30 XP)',
      '2 more fuel grades (+20 XP)',
      'At the station (+5 XP)',
    ]);
  });

  it('is the plain update when nothing extra was paid', () => {
    const plain = { grades: 1, photoVerified: false, gpsVerified: false, wasStale: false };
    expect(explainReportXp(plain, 'fi')).toEqual(['Hintapäivitys (+18 XP)']);
  });
});

describe('flagsUntilRejected', () => {
  it('is three, or more than the drivers who confirmed the price', () => {
    expect(flagsUntilRejected(0)).toBe(3);
    expect(flagsUntilRejected(2)).toBe(3);
    expect(flagsUntilRejected(5)).toBe(6);
  });
});
