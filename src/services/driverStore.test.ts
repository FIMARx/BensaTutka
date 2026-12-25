import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CARS } from '../data/finlandStations';
import { DEFAULT_DRIVER_STATS } from '../engine/gamification';
import type { SavedGarage } from '../engine/garage';
import type { CarProfile, FillUpLog } from '../types/fuel';
import type { SignedInBundle } from './bensatutkaDb';
import { createDriverStore, type DriverServer } from './driverStore';
import { STORAGE_KEYS, type LocalStore } from './storage';

const saab: CarProfile = { ...DEFAULT_CARS[0], id: 'car-saab', make: 'Saab', model: '9-5' };
const volvo: CarProfile = { ...DEFAULT_CARS[0], id: 'car-volvo', make: 'Volvo', model: 'V70' };

const entry: Omit<FillUpLog, 'id' | 'loggedAt'> = {
  carId: 'car-saab',
  stationName: 'St1 Kruununhaka',
  fuelType: '95E10',
  liters: 40,
  pricePerLiter: 1.999,
  totalEur: 79.96,
  savedVsMedianEur: 1.2,
};

function savedGarage(cars: CarProfile[], favoriteStationIds: string[] = []): SavedGarage {
  return { cars, activeCarId: cars[0].id, wallet: {}, alertSettings: {}, favoriteStationIds };
}

function bundle(change: Partial<SignedInBundle> = {}, id = 'driver-1'): SignedInBundle {
  return {
    account: { id, email: `${id}@example.com`, handle: id, emailVerified: true, trustScore: 80 },
    stats: { ...DEFAULT_DRIVER_STATS, xp: 500 },
    garage: savedGarage([volvo]),
    fillUpLogs: [],
    ...change,
  };
}

/** What the browser keeps between visits. */
function memory(): LocalStore {
  const kept = new Map<string, string>();
  return {
    read: (key, fallback) => (kept.has(key) ? JSON.parse(kept.get(key)!) : fallback),
    write: (key, value) => void kept.set(key, JSON.stringify(value)),
    remove: (key) => void kept.delete(key),
  };
}

let device: LocalStore;
const server = {
  fetchBundle: vi.fn<DriverServer['fetchBundle']>(),
  fetchDriver: vi.fn<DriverServer['fetchDriver']>(),
  saveGarage: vi.fn<DriverServer['saveGarage']>(),
  sendFillUp: vi.fn<DriverServer['sendFillUp']>(),
  deleteFillUp: vi.fn<DriverServer['deleteFillUp']>(),
  signOut: vi.fn<DriverServer['signOut']>(),
};
const openApp = () => createDriverStore(server, device);
const settle = () => vi.advanceTimersByTimeAsync(2000);

beforeEach(() => {
  vi.useFakeTimers();
  device = memory();
  server.fetchBundle.mockReset().mockResolvedValue(bundle());
  server.fetchDriver.mockReset().mockResolvedValue(bundle());
  server.saveGarage.mockReset().mockResolvedValue();
  server.sendFillUp.mockReset().mockResolvedValue({ ok: true, xp_awarded: 15 });
  server.deleteFillUp.mockReset().mockResolvedValue();
  server.signOut.mockReset().mockResolvedValue();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Loading the account', () => {
  it('keeps the driver of the last visit while the server cannot be reached', async () => {
    await openApp().load();

    server.fetchBundle.mockRejectedValue(new Error('offline'));
    const store = openApp();
    expect(store.getState().account?.handle).toBe('driver-1');
    await expect(store.load()).rejects.toThrow('offline');
    expect(store.getState()).toMatchObject({ account: { handle: 'driver-1' }, stats: { xp: 500 } });
  });

  it('takes the account off this device once the server says nobody is signed in', async () => {
    server.fetchBundle.mockResolvedValue(bundle({ garage: savedGarage([volvo], ['station-1']) }));
    await openApp().load();

    server.fetchBundle.mockResolvedValue(null);
    const store = openApp();
    await store.load();
    expect(store.getState()).toMatchObject({
      account: null,
      stats: { xp: 0 },
      garage: { cars: DEFAULT_CARS, favoriteStationIds: [] },
      fillUps: [],
    });
  });

  it('leaves the garage of someone without an account alone', async () => {
    server.fetchBundle.mockResolvedValue(null);
    openApp().updateGarage({ cars: [saab], activeCarId: saab.id });
    const store = openApp();
    await store.load();
    await settle();
    expect(store.getState().garage.cars).toEqual([saab]);
    expect(server.saveGarage).not.toHaveBeenCalled();
  });

  it('does not bring back what was changed while the answer was on its way', async () => {
    const store = openApp();
    await store.load();
    await store.addFillUp({ ...entry, stationName: 'deleted meanwhile' });
    const [deleted] = store.getState().fillUps;

    let answer = (_: SignedInBundle) => {};
    server.fetchBundle.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const loading = store.load();
    store.updateGarage({ cars: [volvo, saab] });
    await store.addFillUp(entry);
    await store.removeFillUp(deleted.id);
    await settle();

    const [added] = store.getState().fillUps;
    server.fetchBundle.mockResolvedValue(bundle({ garage: savedGarage([volvo, saab]), fillUpLogs: [added] }));
    answer(bundle({ fillUpLogs: [deleted] }));
    await loading;
    expect(store.getState().garage.cars).toEqual([volvo, saab]);
    expect(store.getState().fillUps).toEqual([added]);
  });

  it('shows no statistics from an earlier version to someone who is not signed in', () => {
    device.write(STORAGE_KEYS.driverStats, { xp: 900 });
    expect(openApp().getState().stats.xp).toBe(0);
  });

  it('ignores a late answer for a driver who has signed out meanwhile', async () => {
    const store = openApp();
    await store.load();
    let answer = (_: SignedInBundle) => {};
    server.fetchBundle.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const loading = store.load();
    await store.signOut();
    answer(bundle());
    await loading;
    expect(store.getState().account).toBeNull();
  });
});

describe('The garage', () => {
  it('comes from the account and is not sent back', async () => {
    const store = openApp();
    store.updateGarage({ cars: [saab], activeCarId: saab.id });
    await store.load();
    await settle();
    expect(store.getState().garage.cars).toEqual([volvo]);
    expect(server.saveGarage).not.toHaveBeenCalled();
  });

  it('goes to an account that has none yet', async () => {
    server.fetchBundle.mockResolvedValue(bundle({ garage: null }));
    const store = openApp();
    store.updateGarage({ cars: [saab], activeCarId: saab.id });
    await store.load();
    await settle();
    expect(server.saveGarage).toHaveBeenCalledExactlyOnceWith('driver-1', store.getState().garage);
    expect(store.getState().garage.cars).toEqual([saab]);
  });

  it('keeps a change made before the account was loaded', async () => {
    await openApp().load();
    const store = openApp();
    store.updateGarage((garage) => ({ favoriteStationIds: ['station-9', ...garage.favoriteStationIds] }));
    await store.load();
    await settle();
    expect(store.getState().garage.favoriteStationIds).toEqual(['station-9']);
    expect(server.saveGarage).toHaveBeenLastCalledWith('driver-1', store.getState().garage);
  });

  it('keeps a change that could not be saved until the next visit, and saves it then', async () => {
    const first = openApp();
    await first.load();
    server.saveGarage.mockRejectedValue(new Error('offline'));
    first.updateGarage({ cars: [volvo, saab] });
    await settle();

    server.saveGarage.mockClear().mockResolvedValue();
    const second = openApp();
    await second.load();
    await settle();
    expect(second.getState().garage.cars).toEqual([volvo, saab]);
    expect(server.saveGarage).toHaveBeenCalledOnce();

    server.saveGarage.mockClear();
    const third = openApp();
    await third.load();
    await settle();
    expect(third.getState().garage.cars).toEqual([volvo]);
    expect(server.saveGarage).not.toHaveBeenCalled();
  });

  it('of one driver never ends up in the account of another', async () => {
    await openApp().load();
    server.fetchBundle.mockResolvedValue(bundle({ garage: null }, 'driver-2'));
    const store = openApp();
    await store.load();
    await settle();
    expect(store.getState().account?.id).toBe('driver-2');
    expect(server.saveGarage).toHaveBeenCalledExactlyOnceWith(
      'driver-2',
      expect.objectContaining({ cars: DEFAULT_CARS })
    );
  });
});

describe('Fill-ups', () => {
  const ids = (store: ReturnType<typeof openApp>) => store.getState().fillUps.map((log) => log.id);

  it('are sent right away when signed in', async () => {
    const store = openApp();
    await store.load();
    expect(await store.addFillUp(entry)).toEqual({ sent: true, xp: 15 });
    expect(server.sendFillUp).toHaveBeenCalledExactlyOnceWith('driver-1', expect.objectContaining(entry));
    expect(ids(store)).toEqual([expect.not.stringMatching(/^fill-/)]);
  });

  it('made without an account wait on this device until someone signs in', async () => {
    server.fetchBundle.mockResolvedValue(null);
    const store = openApp();
    await store.load();
    expect(await store.addFillUp(entry)).toEqual({ sent: false, xp: 0 });
    expect(server.sendFillUp).not.toHaveBeenCalled();

    server.fetchBundle.mockResolvedValue(bundle());
    await store.load();
    expect(server.sendFillUp).toHaveBeenCalledOnce();
    expect(ids(store)).toEqual([expect.not.stringMatching(/^fill-/)]);
  });

  it('that did not reach the server are kept and sent later', async () => {
    const store = openApp();
    await store.load();
    server.sendFillUp.mockResolvedValue({ ok: false, error: 'no_answer' });
    expect(await store.addFillUp(entry)).toEqual({ sent: false, xp: 0 });

    server.sendFillUp.mockResolvedValue({ ok: true, xp_awarded: 15 });
    const nextVisit = openApp();
    await nextVisit.load();
    expect(nextVisit.getState().fillUps).toHaveLength(1);
    expect(ids(nextVisit)).toEqual([expect.not.stringMatching(/^fill-/)]);
  });

  it('are sent once, also when two things ask for it at the same moment', async () => {
    const store = openApp();
    await store.load();
    await Promise.all([store.addFillUp(entry), store.load(), store.load()]);
    expect(server.sendFillUp).toHaveBeenCalledOnce();
  });

  it('that the server refuses do not hold back the others', async () => {
    const store = openApp();
    await store.load();
    server.sendFillUp.mockResolvedValue({ ok: false, error: 'server_error' });
    await store.addFillUp({ ...entry, stationName: 'refused' });
    server.sendFillUp.mockImplementation(async (_, log) =>
      log.stationName === 'refused' ? { ok: false, error: 'server_error' } : { ok: true, xp_awarded: 15 }
    );
    expect(await store.addFillUp(entry)).toEqual({ sent: true, xp: 15 });
  });

  it('disappear from the list only when the server has deleted them', async () => {
    const store = openApp();
    await store.load();
    await store.addFillUp(entry);
    const [id] = ids(store);

    server.deleteFillUp.mockRejectedValueOnce(new Error('offline'));
    await expect(store.removeFillUp(id)).rejects.toThrow('offline');
    expect(ids(store)).toEqual([id]);

    await store.removeFillUp(id);
    expect(server.deleteFillUp).toHaveBeenLastCalledWith(id);
    expect(ids(store)).toEqual([]);
  });

  it('that never left this device are deleted without asking the server', async () => {
    server.fetchBundle.mockResolvedValue(null);
    const store = openApp();
    await store.addFillUp(entry);
    await store.removeFillUp(ids(store)[0]);
    expect(ids(store)).toEqual([]);
    expect(server.deleteFillUp).not.toHaveBeenCalled();
  });
});

describe('Signing out', () => {
  it('saves everything first and then clears this device', async () => {
    const store = openApp();
    await store.load();
    store.updateGarage({ cars: [volvo, saab] });
    expect(await store.signOut()).toBe(true);
    expect(server.saveGarage).toHaveBeenCalledOnce();
    expect(server.signOut).toHaveBeenCalledOnce();
    expect(store.getState()).toMatchObject({ account: null, garage: { cars: DEFAULT_CARS }, fillUps: [] });
    expect(openApp().getState()).toMatchObject({ account: null, garage: { cars: DEFAULT_CARS } });
  });

  it('asks first when something would be lost', async () => {
    const store = openApp();
    await store.load();
    server.saveGarage.mockReturnValue(new Promise(() => {}));
    store.updateGarage({ cars: [volvo, saab] });
    const answer = store.signOut();
    await vi.advanceTimersByTimeAsync(6000);
    expect(await answer).toBe(false);
    expect(store.getState().account?.id).toBe('driver-1');

    expect(await store.signOut({ loseUnsaved: true })).toBe(true);
    expect(store.getState().account).toBeNull();
  });

  it('elsewhere clears this device too, except for fill-ups nobody else has', async () => {
    const store = openApp();
    await store.load();
    await store.addFillUp(entry);
    server.sendFillUp.mockResolvedValue({ ok: false, error: 'no_answer' });
    await store.addFillUp({ ...entry, stationName: 'waiting' });
    store.forgetAccount();
    expect(store.getState().account).toBeNull();
    expect(store.getState().fillUps.map((log) => log.stationName)).toEqual(['waiting']);
  });
});

describe('The driver after a report or vote', () => {
  it('is read again without touching the garage', async () => {
    const store = openApp();
    await store.load();
    store.updateGarage({ cars: [saab], activeCarId: saab.id });
    server.fetchDriver.mockResolvedValue(bundle({ stats: { ...DEFAULT_DRIVER_STATS, xp: 548 } }));
    await store.refreshDriver();
    expect(store.getState()).toMatchObject({ stats: { xp: 548 }, garage: { cars: [saab] } });
  });

  it('tells the page about every change', async () => {
    const store = openApp();
    const onChange = vi.fn();
    const stop = store.subscribe(onChange);
    await store.load();
    expect(onChange).toHaveBeenCalled();
    onChange.mockClear();
    stop();
    store.updateGarage({ favoriteStationIds: ['station-1'] });
    expect(onChange).not.toHaveBeenCalled();
    expect(device.read(STORAGE_KEYS.favorites, [])).toEqual(['station-1']);
  });
});
