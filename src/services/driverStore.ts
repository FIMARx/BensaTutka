import { DEFAULT_ALERT_SETTINGS, DEFAULT_CARS, DEFAULT_LOYALTY_WALLET } from '../data/finlandStations';
import { DEFAULT_DRIVER_STATS, type DriverStats } from '../engine/gamification';
import {
  applySavedGarage,
  isUnsentFillUp,
  joinFillUps,
  newFillUpId,
  renewOldFillUpIds,
  sentFillUpId,
} from '../engine/garage';
import type { ReporterModerationRecord } from '../engine/moderation';
import { createSaver } from '../engine/saver';
import { withTimeout } from '../engine/withTimeout';
import type { CarProfile, DriverAccount, FillUpLog, Garage } from '../types/fuel';
import type { DriverRecord, ServerAnswer, SignedInBundle } from './bensatutkaDb';
import { STORAGE_KEYS, type LocalStore } from './storage';

export interface DriverState {
  /** null when nobody is signed in */
  account: DriverAccount | null;
  stats: DriverStats;
  standing?: ReporterModerationRecord;
  garage: Garage;
  /** Newest first; the ones still marked as unsent are only on this device. */
  fillUps: FillUpLog[];
}

export interface DriverServer {
  fetchBundle(): Promise<SignedInBundle | null>;
  fetchDriver(): Promise<DriverRecord | null>;
  saveGarage(userId: string, garage: Garage): Promise<void>;
  sendFillUp(userId: string, log: FillUpLog): Promise<ServerAnswer<{ xp_awarded: number }>>;
  deleteFillUp(id: string): Promise<void>;
  signOut(): Promise<void>;
}

const SIGN_OUT_WAIT_MS = 5000;

const DEFAULT_GARAGE: Garage = {
  cars: DEFAULT_CARS,
  activeCarId: DEFAULT_CARS[0].id,
  wallet: DEFAULT_LOYALTY_WALLET,
  alertSettings: DEFAULT_ALERT_SETTINGS,
  favoriteStationIds: [],
};

const EXAMPLE_CARS_OF_OLD_VERSIONS = 'car-bmw-e90,car-vw-golf,car-volvo-v70,car-saab-biopower';

function readCars(device: LocalStore): CarProfile[] {
  const cars = device.read<CarProfile[]>(STORAGE_KEYS.cars, []);
  if (!Array.isArray(cars) || cars.map((c) => c.id).join() === EXAMPLE_CARS_OF_OLD_VERSIONS) return [];
  return cars;
}

function readState(device: LocalStore): DriverState {
  const account = device.read<DriverAccount | null>(STORAGE_KEYS.account, null);
  return {
    // Accounts kept by older versions have no id; the server tells who is signed in soon enough.
    account: account?.id ? account : null,
    stats: { ...DEFAULT_DRIVER_STATS, ...(account?.id && device.read(STORAGE_KEYS.driverStats, {})) },
    garage: applySavedGarage(DEFAULT_GARAGE, {
      cars: readCars(device),
      activeCarId: device.read(STORAGE_KEYS.activeCarId, null),
      wallet: device.read(STORAGE_KEYS.wallet, {}),
      alertSettings: device.read(STORAGE_KEYS.alerts, {}),
      favoriteStationIds: device.read(STORAGE_KEYS.favorites, []),
    }),
    fillUps: renewOldFillUpIds(device.read(STORAGE_KEYS.fillUpLogs, [])),
  };
}

/**
 * The driver, on this device and on the server: account, statistics, garage and fill-ups. Changes
 * are kept on the device at once and sent when the server can be reached.
 */
export function createDriverStore(server: DriverServer, device: LocalStore) {
  let state = readState(device);
  const listeners = new Set<() => void>();
  /** Counts sign-outs: an answer that was asked for before one belongs to the previous driver. */
  let signOuts = 0;
  /** Counts what the server has stored: an answer asked for before the last one can be too old. */
  let stored = 0;
  let sending: Promise<number> | null = null;

  function set(change: Partial<DriverState>) {
    state = { ...state, ...change };
    const { account, stats, garage, fillUps } = state;
    if ('account' in change) device.write(STORAGE_KEYS.account, account);
    if (change.stats) device.write(STORAGE_KEYS.driverStats, stats);
    if (change.fillUps) device.write(STORAGE_KEYS.fillUpLogs, fillUps);
    if (change.garage) {
      device.write(STORAGE_KEYS.cars, garage.cars);
      device.write(STORAGE_KEYS.activeCarId, garage.activeCarId);
      device.write(STORAGE_KEYS.wallet, garage.wallet);
      device.write(STORAGE_KEYS.alerts, garage.alertSettings);
      device.write(STORAGE_KEYS.favorites, garage.favoriteStationIds);
    }
    listeners.forEach((listener) => listener());
  }

  const saver = createSaver<{ userId: string; garage: Garage }>({
    save: ({ userId, garage }) => server.saveGarage(userId, garage),
    onSaved: () => {
      stored += 1;
      device.remove(STORAGE_KEYS.unsavedGarage);
    },
  });

  function saveGarageOf(userId: string) {
    device.write(STORAGE_KEYS.unsavedGarage, userId);
    saver.queue({ userId, garage: state.garage });
  }

  /** The account's data leaves this device. Fill-ups that no other place has stay. */
  function forgetAccount() {
    if (!state.account) return;
    signOuts += 1;
    saver.stop();
    device.remove(STORAGE_KEYS.unsavedGarage);
    set({
      account: null,
      stats: DEFAULT_DRIVER_STATS,
      standing: undefined,
      garage: DEFAULT_GARAGE,
      fillUps: state.fillUps.filter(isUnsentFillUp),
    });
  }

  async function sendWaiting(): Promise<number> {
    const userId = state.account?.id;
    const tried = new Set<string>();
    let xp = 0;
    while (userId && state.account?.id === userId) {
      const log = state.fillUps.filter((l) => isUnsentFillUp(l) && !tried.has(l.id)).at(-1);
      if (!log) break;
      tried.add(log.id);
      const answer = await server.sendFillUp(userId, log);
      if (answer.ok) {
        stored += 1;
        xp += answer.xp_awarded;
        set({ fillUps: state.fillUps.map((l) => (l.id === log.id ? { ...l, id: sentFillUpId(l.id) } : l)) });
      } else if (answer.error === 'no_answer') {
        break;
      }
    }
    return xp;
  }

  /** Sends the fill-ups that only this device has, oldest first, and returns the XP they gave. */
  function sendFillUps(): Promise<number> {
    sending ??= sendWaiting().finally(() => {
      sending = null;
    });
    return sending;
  }

  function updateGarage(change: Partial<Garage> | ((garage: Garage) => Partial<Garage>)) {
    const changed = typeof change === 'function' ? change(state.garage) : change;
    set({ garage: { ...state.garage, ...changed } });
    if (state.account) saveGarageOf(state.account.id);
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    forgetAccount,

    /** Reads everything from the server; throws when it cannot be reached. */
    async load(): Promise<void> {
      const before = signOuts;
      let bundle: SignedInBundle | null;
      let storedBefore: number;
      do {
        storedBefore = stored;
        bundle = await server.fetchBundle();
        if (signOuts !== before) return;
      } while (stored !== storedBefore);
      if (bundle?.account.id !== state.account?.id) forgetAccount();
      if (!bundle) return;

      const { account, stats, standing, garage, fillUpLogs } = bundle;
      const localIsNewer = device.read(STORAGE_KEYS.unsavedGarage, '') === account.id;
      const fromServer = localIsNewer ? null : garage;
      set({
        account,
        stats,
        standing,
        ...(fromServer && { garage: applySavedGarage(state.garage, fromServer) }),
        fillUps: joinFillUps(state.fillUps, fillUpLogs),
      });
      if (!fromServer) saveGarageOf(account.id);
      await sendFillUps();
    },

    /** Reads the account and statistics again, for example after a report. */
    async refreshDriver(): Promise<void> {
      const before = signOuts;
      const driver = await server.fetchDriver();
      if (signOuts !== before) return;
      if (driver) set({ account: driver.account, stats: driver.stats, standing: driver.standing });
      else forgetAccount();
    },

    updateAccount(change: Partial<DriverAccount>) {
      if (state.account) set({ account: { ...state.account, ...change } });
    },

    updateGarage,
    resetGarage: () => updateGarage(DEFAULT_GARAGE),

    async addFillUp(entry: Omit<FillUpLog, 'id' | 'loggedAt'>): Promise<{ sent: boolean; xp: number }> {
      const log: FillUpLog = { ...entry, id: newFillUpId(), loggedAt: new Date().toISOString() };
      set({ fillUps: [log, ...state.fillUps] });
      const xp = await sendFillUps();
      return { sent: !state.fillUps.some((l) => l.id === log.id), xp };
    },

    /** Throws when the server could not delete it; the entry then stays in the list. */
    async removeFillUp(id: string): Promise<void> {
      await sending;
      const log = state.fillUps.find((l) => l.id === id || l.id === sentFillUpId(id));
      if (!log) return;
      if (!isUnsentFillUp(log)) {
        await server.deleteFillUp(log.id);
        stored += 1;
      }
      set({ fillUps: state.fillUps.filter((l) => l.id !== log.id) });
    },

    /** Saves everything and signs out; false when something would be lost by signing out now. */
    async signOut({ loseUnsaved = false } = {}): Promise<boolean> {
      if (!loseUnsaved) {
        const saved = await withTimeout(Promise.all([saver.flush(), sendFillUps()]), SIGN_OUT_WAIT_MS).then(
          ([garageSaved]) => garageSaved && !state.fillUps.some(isUnsentFillUp),
          () => false
        );
        if (!saved) return false;
      }
      await server.signOut();
      forgetAccount();
      set({ fillUps: [] });
      return true;
    },
  };
}
