import { describe, expect, it } from 'vitest';
import { DEFAULT_ALERT_SETTINGS, DEFAULT_CARS, DEFAULT_LOYALTY_WALLET } from '../data/finlandStations';
import type { FillUpLog, Garage } from '../types/fuel';
import {
  MAX_FAVORITES,
  applySavedGarage,
  isUnsentFillUp,
  joinFillUps,
  newFillUpId,
  renewOldFillUpIds,
  sentFillUpId,
  toggleFavorite,
} from './garage';

const local: Garage = {
  cars: DEFAULT_CARS,
  activeCarId: DEFAULT_CARS[0].id,
  wallet: DEFAULT_LOYALTY_WALLET,
  alertSettings: DEFAULT_ALERT_SETTINGS,
  favoriteStationIds: ['local-star'],
};
const volvo = { ...DEFAULT_CARS[0], id: 'volvo', fuelType: 'diesel' as const };

describe('applySavedGarage', () => {
  it("takes the account's garage and fills in settings it does not have yet", () => {
    const next = applySavedGarage(local, {
      cars: [volvo],
      activeCarId: 'volvo',
      wallet: { annualKm: 12345 },
      favoriteStationIds: [],
    });
    expect(next.cars).toEqual([volvo]);
    expect(next.activeCarId).toBe('volvo');
    expect(next.wallet).toEqual({ ...DEFAULT_LOYALTY_WALLET, annualKm: 12345 });
    expect(next.alertSettings).toEqual(DEFAULT_ALERT_SETTINGS);
    expect(next.favoriteStationIds).toEqual([]);
  });

  it('never ends without a car, nor with an active car that is not there', () => {
    expect(applySavedGarage(local, { cars: [], activeCarId: 'gone' })).toMatchObject({
      cars: DEFAULT_CARS,
      activeCarId: DEFAULT_CARS[0].id,
    });
    expect(applySavedGarage(local, { cars: [volvo], activeCarId: 'gone' }).activeCarId).toBe('volvo');
  });
});

describe('fill-ups that are still waiting to be sent', () => {
  const log = (id: string, loggedAt: string) => ({ id, loggedAt }) as FillUpLog;

  it('stay in the list next to those from the account, newest first', () => {
    const waiting = log(newFillUpId(), '2026-12-23T10:00:00Z');
    const joined = joinFillUps(
      [waiting, log('deleted-elsewhere', '2026-12-20T10:00:00Z')],
      [log('b', '2026-12-24T10:00:00Z'), log('a', '2026-12-22T10:00:00Z')]
    );
    expect(joined.map((l) => l.id)).toEqual(['b', waiting.id, 'a']);
  });

  it('are not shown twice when the answer to the first attempt got lost', () => {
    const waiting = log(newFillUpId(), '2026-12-23T10:00:00Z');
    const saved = log(sentFillUpId(waiting.id), '2026-12-23T10:00:00Z');
    expect(joinFillUps([waiting], [saved])).toEqual([saved]);
  });

  it('get the id they will have on the server, also those from older versions', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
    const [old, waiting, sent] = renewOldFillUpIds([
      log('fill-1766570000000', '2026-12-24T10:00:00Z'),
      log(newFillUpId(), '2026-12-23T10:00:00Z'),
      log('b', '2026-12-22T10:00:00Z'),
    ]);
    for (const entry of [old, waiting]) {
      expect(isUnsentFillUp(entry)).toBe(true);
      expect(sentFillUpId(entry.id)).toMatch(uuid);
    }
    expect(renewOldFillUpIds([old, waiting, sent])).toEqual([old, waiting, sent]);
    expect(isUnsentFillUp(sent)).toBe(false);
  });
});

describe('toggleFavorite', () => {
  const many = Array.from({ length: MAX_FAVORITES }, (_, i) => `station-${i}`);

  it('puts a new favourite first and takes an old one away', () => {
    expect(toggleFavorite(['a', 'b'], 'c')).toEqual(['c', 'a', 'b']);
    expect(toggleFavorite(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('never drops another favourite to make room', () => {
    expect(toggleFavorite(many, 'one-more')).toBe('full');
    expect(toggleFavorite(many, 'station-3')).toHaveLength(MAX_FAVORITES - 1);
  });
});
