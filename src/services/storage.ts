export const STORAGE_KEYS = {
  cars: 'bensatutka_v1_cars',
  activeCarId: 'bensatutka_v1_active_car',
  wallet: 'bensatutka_v2_wallet',
  alerts: 'bensatutka_v2_alerts',
  lang: 'bensatutka_v1_lang',
  easyRead: 'bensatutka_v1_easy_read',
  navApp: 'bensatutka_v1_nav_app',
  mapLayer: 'bensatutka_v1_map_layer',
  sheet: 'bensatutka_v1_sheet',
  account: 'bensatutka_v1_account',
  recentRoutes: 'bensatutka_v1_recent_routes',
  hideTrolls: 'bensatutka_v1_hide_trolls',
  experienceMode: 'bensatutka_v1_experience_mode',
  pureWalletMath: 'bensatutka_v1_pure_wallet_math',
  driverStats: 'bensatutka_v1_driver_stats',
  favorites: 'bensatutka_v1_favorites',
  fillUpLogs: 'bensatutka_v1_fillup_logs',
  fillScale: 'bensatutka_v1_fill_scale',
  soundFx: 'bensatutka_v1_sound_fx',
  seenAlerts: 'bensatutka_v1_seen_alerts',
  /** Id of the driver whose garage has changes the server does not have yet */
  unsavedGarage: 'bensatutka_v1_unsaved_garage',
  /** Price checks waiting for a connection, sent once online with their original time */
  pendingChecks: 'bensatutka_v1_pending_checks',
  /** Last confirmed user location so flaky mobile GPS never snaps back to Helsinki */
  lastLocation: 'bensatutka_v1_last_location',
};

export interface LocalStore {
  read<T>(key: string, fallback: T): T;
  write(key: string, value: unknown): void;
  remove(key: string): void;
}

/** localStorage, which can be blocked or full: the app then works without remembering things. */
export const localStore: LocalStore = {
  read<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // not remembered
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // nothing to remove
    }
  },
};

/** Prices and strikes that earlier versions made up on the device; they hid the live prices. */
export function removeObsoleteData() {
  localStore.remove('bensatutka_v3_station_overrides');
  localStore.remove('bensatutka_v1_reporter_strikes');
}
