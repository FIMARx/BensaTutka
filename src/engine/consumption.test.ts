import { describe, expect, it } from 'vitest';
import { DEFAULT_CARS } from '../data/finlandStations';
import type { FillUpLog } from '../types/fuel';
import { baseConsumption, lastOdometer, measureConsumption } from './consumption';
import { getEffectiveConsumption } from './fuelMath';

const fill = (day: number, liters: number, odometerKm?: number): FillUpLog => ({
  id: `f${day}`,
  carId: 'car-default',
  stationName: 'Testi',
  fuelType: '95E10',
  liters,
  pricePerLiter: 2,
  totalEur: liters * 2,
  savedVsMedianEur: 0,
  odometerKm,
  loggedAt: new Date(Date.UTC(2026, 11, day)).toISOString(),
});

describe('measureConsumption', () => {
  it('counts every fill-up between two readings, also those logged without one', () => {
    const logs = [fill(1, 40, 100_000), fill(5, 30), fill(9, 35, 101_000)];
    expect(measureConsumption(logs)).toBe(6.5);
  });

  it('does not depend on the order of the list and leaves out fuel from after the last reading', () => {
    const logs = [fill(12, 44), fill(9, 35, 101_000), fill(1, 40, 100_000), fill(5, 30)];
    expect(measureConsumption(logs)).toBe(6.5);
  });

  it('needs two readings at least 50 km apart', () => {
    expect(measureConsumption([])).toBeNull();
    expect(measureConsumption([fill(1, 40, 100_000)])).toBeNull();
    expect(measureConsumption([fill(1, 40, 100_000), fill(2, 3, 100_040)])).toBeNull();
  });

  it('gives nothing when the readings run backwards or the result is impossible', () => {
    expect(measureConsumption([fill(1, 40, 101_000), fill(5, 30, 100_000)])).toBeNull();
    expect(measureConsumption([fill(1, 40, 100_000), fill(5, 45, 100_060)])).toBeNull();
    expect(measureConsumption([fill(1, 40, 100_000), fill(5, 45, 1_000_600)])).toBeNull();
  });
});

describe('baseConsumption', () => {
  const car = DEFAULT_CARS[0];

  it('stores a figure that shows as the measured one, in summer and with the winter addition', () => {
    for (const winterMode of [false, true]) {
      for (const measured of [4.4, 6.5, 7.3, 8.1, 11.9]) {
        const stored = { ...car, winterMode, consumptionPer100km: baseConsumption(measured, winterMode) };
        expect(getEffectiveConsumption(stored)).toBe(measured);
      }
    }
  });
});

describe('lastOdometer', () => {
  it('is the newest reading, whatever fill-ups came after it', () => {
    expect(lastOdometer([fill(1, 40, 100_000), fill(9, 35, 101_000), fill(12, 44)])).toBe(101_000);
    expect(lastOdometer([fill(1, 40)])).toBeNull();
  });
});
