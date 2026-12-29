import { describe, expect, it } from 'vitest';
import type { FillUpLog } from '../types/fuel';
import {
  computeLogbookAnalytics,
  exportFillUpsToCsv,
  parseImportedFillUps,
} from './fillupCsv';

const sampleLogs: FillUpLog[] = [
  {
    id: '1',
    carId: 'car-1',
    stationName: 'ABC Mikkelä',
    fuelType: '95E10',
    liters: 45,
    pricePerLiter: 1.899,
    totalEur: 85.46,
    savedVsMedianEur: 1.2,
    odometerKm: 120000,
    loggedAt: '2026-01-10T10:00:00.000Z',
  },
  {
    id: '2',
    carId: 'car-1',
    stationName: 'St1 Espoo',
    fuelType: '95E10',
    liters: 42,
    pricePerLiter: 1.849,
    totalEur: 77.66,
    savedVsMedianEur: 2.1,
    odometerKm: 120600,
    loggedAt: '2026-02-05T10:00:00.000Z',
  },
  {
    id: '3',
    carId: 'car-1',
    stationName: 'Neste Express',
    fuelType: '95E10',
    liters: 38,
    pricePerLiter: 1.799,
    totalEur: 68.36,
    savedVsMedianEur: 1.8,
    odometerKm: 121250,
    loggedAt: '2026-06-15T10:00:00.000Z',
  },
];

describe('fillupCsv & logbook analytics', () => {
  it('round-trips BensaTutka Finnish CSV export and import', () => {
    const csv = exportFillUpsToCsv(sampleLogs);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('ABC Mikkelä');

    const imported = parseImportedFillUps(csv, 'car-2', '95E10');
    expect(imported).toHaveLength(3);
    expect(imported[0].carId).toBe('car-2');
    expect(imported[0].odometerKm).toBe(121250);
  });

  it('imports Tankkaus.com style Finnish semicolon CSV with dd.mm.yyyy dates', () => {
    const tankkausCsv = [
      'Päivämäärä;Mittarilukema;Litrat;Hinta;Summa;Asema',
      '14.03.2026;145200;48,50;1,929;93,56;Neste Tampere',
      '29.03.2026;145920;44,20;;84,00;ABC Kaleva',
    ].join('\n');

    const imported = parseImportedFillUps(tankkausCsv, 'car-9', '95E10');
    expect(imported).toHaveLength(2);
    expect(imported[0].stationName).toBe('Neste Tampere');
    expect(imported[0].liters).toBe(48.5);
    expect(imported[0].odometerKm).toBe(145200);
    // Second row derives price/L from total/liters
    expect(imported[1].pricePerLiter).toBeCloseTo(1.9, 2);
  });

  it('computes winter vs summer L/100 km, €/100 km, and monthly spend', () => {
    const stats = computeLogbookAnalytics(sampleLogs, 'fi');
    expect(stats.trackedKm).toBe(1250);
    expect(stats.winterL100).toBe(7.0);
    expect(stats.summerL100).toBe(5.8);
    expect(stats.bestL100).toBe(5.8);
    expect(stats.worstL100).toBe(7.0);
    expect(stats.eurPer100Km).toBeGreaterThan(10);
    expect(stats.monthly).toHaveLength(3);
  });

  it('neutralizes spreadsheet formula prefixes in exported station names and supports English headers', () => {
    const csv = exportFillUpsToCsv(
      [
        {
          ...sampleLogs[0],
          stationName: '=HYPERLINK("https://evil.example","Click")',
        },
        {
          ...sampleLogs[1],
          stationName: '+SUM(A1:A2)',
        },
      ],
      'en'
    );
    expect(csv).toContain('Date;Station;Fuel;Liters;Price €/L;Total €;Odometer km');
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.example"",""Click"")"`);
    expect(csv).toContain(`'+SUM(A1:A2)`);

    const evCsv = exportFillUpsToCsv([{ ...sampleLogs[0], fuelType: 'EV' }], 'en');
    expect(evCsv).toContain('Date;Station;Energy;kWh;Price €/kWh;Total €;Odometer km');
  });
});
