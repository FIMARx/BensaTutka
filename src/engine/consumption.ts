import type { FillUpLog } from '../types/fuel';
import { WINTER_CONSUMPTION_MULTIPLIER } from './fuelMath';

const SHORTEST_KM = 50;
const LOWEST = 2;
const HIGHEST = 30;

const byTime = (logs: FillUpLog[]) =>
  [...logs].sort((a, b) => Date.parse(a.loggedAt) - Date.parse(b.loggedAt));

/**
 * L/100 km from one car's fill-ups: the fuel filled after the first odometer reading up to the
 * last one, over the distance between them. Fill-ups logged without a reading count as fuel too.
 */
export function measureConsumption(logs: FillUpLog[]): number | null {
  const ordered = byTime(logs);
  const read = ordered.filter((log) => log.odometerKm);
  const first = read[0];
  const last = read.at(-1);
  if (!first?.odometerKm || !last?.odometerKm) return null;

  const km = last.odometerKm - first.odometerKm;
  if (km < SHORTEST_KM) return null;
  const liters = ordered
    .slice(ordered.indexOf(first) + 1, ordered.indexOf(last) + 1)
    .reduce((sum, log) => sum + log.liters, 0);
  const measured = Number(((liters / km) * 100).toFixed(1));
  return measured >= LOWEST && measured <= HIGHEST ? measured : null;
}

/** What to store in the car, so that a measured figure does not get the winter addition twice. */
export function baseConsumption(measured: number, winterMode: boolean): number {
  return winterMode ? Number((measured / WINTER_CONSUMPTION_MULTIPLIER).toFixed(2)) : measured;
}

export function lastOdometer(logs: FillUpLog[]): number | null {
  return byTime(logs).filter((log) => log.odometerKm).at(-1)?.odometerKm ?? null;
}
