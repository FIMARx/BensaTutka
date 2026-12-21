import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Car,
  Flame,
  List,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CaretLeft,
  CaretRight,
  CarProfile as CarProfileIcon,
  Clock,
  CurrencyEur,
  GasPump,
  Gauge,
  GearSix,
  Lightning,
  RoadHorizon,
  SealPercent,
  SignIn as SignInIcon,
  SlidersHorizontal as PhosphorSliders,
  Star,
  Trophy,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import {
  DEFAULT_ALERT_SETTINGS,
  DEFAULT_CARS,
  DEFAULT_LOYALTY_WALLET,
  FINLAND_HUBS,
  INITIAL_FINLAND_STATIONS,
} from './data/finlandStations';
import {
  FUEL_LABELS,
  PERK_META,
  type ActiveRoute,
  type ActiveTab,
  type AlertSettings,
  type BadgeId,
  type CarProfile,
  type CityHub,
  type CycleDayPoint,
  type DriverAccount,
  type EvaluatedStation,
  type FillUpLog,
  type FuelType,
  type LiveAlertBanner,
  type LoyaltyWallet,
  type PriceEntry,
  type Station,
  type StationBrand,
  type StationPerk,
  type ThemePreference,
  type XpCelebrationEvent,
} from './types/fuel';
import {
  analyzePriceHikeRadar,
  evaluateStations,
  findBeatenCheaperSign,
  haversineKm,
} from './engine/fuelMath';
import {
  DEFAULT_DRIVER_STATS,
  awardPriceReportXp,
  getDriverProgress,
  getStationMayor,
  hydrateDriverStats,
  type DriverStats,
  type LeaderboardDriver,
  type LiveStationMayorRecord,
} from './engine/gamification';
import { playCelebrationFeedback } from './engine/soundFx';
import {
  getReporterStanding,
  issueReporterStrike,
  lookupReporterRecord,
  type ReporterModerationRecord,
} from './engine/moderation';
import { isSupabaseConfigured, supabase } from './services/supabaseClient';
import {
  deleteFillUpFromSupabase,
  fetch14DayPriceHistoryFromSupabase,
  fetchAllLiveStationPrices,
  fetchCurrentUserBundle,
  fetchLiveLeaderboardProfiles,
  fetchLiveStationMayorsFromSupabase,
  saveFillUpToSupabase,
  signOutFromSupabase,
  submitPriceReportToSupabase,
  subscribeToLiveStationPrices,
  syncUserGarageToSupabase,
  toggleStationPerkInSupabase,
  updateSupabaseHandle,
  uploadAvatarDataUrlToSupabase,
  voteStationPriceInSupabase,
} from './services/bensatutkaDb';
import { estimateOneWayMinutes, getCleanStationTitle } from './engine/stationDisplay';
import {
  fetchApproximateFinlandLocation,
  fetchOsmStationsNear,
  fetchRoadRoute,
  reverseGeocodeFinland,
} from './services/externalGeo';
import {
  TRANSLATIONS,
  detectBrowserLanguage,
  formatEur,
  formatKm,
  formatPriceNum,
  getPriceFreshness,
  type Language,
} from './i18n/translations';
import { BensaTutkaLogo, ChainBadge } from './components/BrandIcons';
import { FuelMap, type MapLayerMode } from './components/FuelMap';
import { TopPickHero } from './components/TopPickHero';
import { StationCard } from './components/StationCard';
import { StationDetailPanel } from './components/StationDetailPanel';
import {
  RouteFinderBar,
  type RouteSegmentFilter,
  type RouteSortMode,
  type SavedRouteEntry,
} from './components/RouteFinderBar';
import { RadarView } from './components/RadarView';
import { DiscountsView } from './components/DiscountsView';
import { GarageView } from './components/GarageView';
import { SettingsView } from './components/SettingsView';
import { CommunityView } from './components/CommunityView';
import { ConfettiBurst } from './components/ConfettiBurst';
import { DriverAvatar, RankCrest } from './components/RankBadges';
import { AuthDialog, type AuthGateReason } from './components/AuthDialog';
import { ReportPriceDialog, type PriceGradeUpdate } from './components/ReportPriceDialog';
import { ToggleSwitch } from './components/ToggleSwitch';

const STORAGE_KEYS = {
  stationOverrides: 'bensatutka_v3_station_overrides',
  cars: 'bensatutka_v1_cars',
  activeCarId: 'bensatutka_v1_active_car',
  wallet: 'bensatutka_v2_wallet',
  alerts: 'bensatutka_v2_alerts',
  lang: 'bensatutka_v1_lang',
  easyRead: 'bensatutka_v1_easy_read',
  navApp: 'bensatutka_v1_nav_app',
  mapLayer: 'bensatutka_v1_map_layer',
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
  reporterStrikes: 'bensatutka_v1_reporter_strikes',
};

type ExploreSortMode = 'best' | 'closest' | 'cheapest';
type ExperienceMode = 'simple' | 'pro';
type FillScaleMode = 'full' | 'half';

const ACTIVE_BRANDS: StationBrand[] = ['Neste', 'Neste Express', 'ABC', 'St1', 'SEO'];

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getInitialLanguage(): { lang: Language; isExplicit: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.lang);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed === 'fi' || parsed === 'en') {
        return { lang: parsed, isExplicit: true };
      }
    }
  } catch {
    // ignore
  }
  return { lang: detectBrowserLanguage(), isExplicit: false };
}

function getStoredTheme(): ThemePreference {
  try {
    const val = localStorage.getItem('color-scheme');
    if (val === 'dark' || val === 'light') return val;
  } catch {
    // ignore
  }
  return 'system';
}

const LEGACY_SYNTHETIC_REPORTERS = new Set([
  'Mikko_E39',
  'Joni_GTI',
  'Aino_K',
  'Sami_S4',
  'Tomi_M3',
  'Kalle_ST',
  'Olli_WRX',
  'Riku_E46',
  'Lassi_TRE',
  'Eetu_TKU',
  'Janne_OUL',
  'Aleksi_JKL',
  'Veera_A4',
  'Arttu_ROI',
  'anon_9912',
  'OSM Community Sync',
  'Radar Contagion Feed',
]);

function sanitizeStoredOverrides(raw: Record<string, Station>): Record<string, Station> {
  const cleaned: Record<string, Station> = {};
  for (const [id, st] of Object.entries(raw)) {
    const cleanPrices: Partial<Record<FuelType, PriceEntry>> = {};
    for (const [fuel, entry] of Object.entries(st.prices)) {
      if (entry && !LEGACY_SYNTHETIC_REPORTERS.has(entry.reporter)) {
        cleanPrices[fuel as FuelType] = entry;
      }
    }
    if (Object.keys(cleanPrices).length > 0) {
      cleaned[id] = { ...st, prices: cleanPrices };
    }
  }
  return cleaned;
}

function sanitizeStoredCars(raw: CarProfile[]): CarProfile[] {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_CARS;
  const legacyIds = ['car-bmw-e90', 'car-vw-golf', 'car-volvo-v70', 'car-saab-biopower'];
  if (raw.length === legacyIds.length && legacyIds.every((id, i) => raw[i]?.id === id)) {
    return DEFAULT_CARS;
  }
  return raw;
}

export function App() {
  const [stationOverrides, setStationOverrides] = useState<Record<string, Station>>(() =>
    sanitizeStoredOverrides(readStorage<Record<string, Station>>(STORAGE_KEYS.stationOverrides, {}))
  );
  const [liveDbPrices, setLiveDbPrices] = useState<
    Record<string, Partial<Record<FuelType, PriceEntry>>>
  >({});
  const [liveDbStatus, setLiveDbStatus] = useState<'connecting' | 'connected' | 'offline'>(() =>
    isSupabaseConfigured ? 'connecting' : 'offline'
  );
  const [livePriceCount, setLivePriceCount] = useState<number>(0);
  const [liveLeaderboardDrivers, setLiveLeaderboardDrivers] = useState<LeaderboardDriver[]>([]);
  const [liveMayors, setLiveMayors] = useState<Record<string, LiveStationMayorRecord>>({});
  const [liveCycleHistory, setLiveCycleHistory] = useState<CycleDayPoint[]>([]);
  const [supabaseUserId, setSupabaseUserId] = useState<string | null>(null);
  const [extraOsmStations, setExtraOsmStations] = useState<Station[]>([]);

  // Combine all 1,495 nationwide Finland stations + Live Realtime prices + user edits
  const stations = useMemo(() => {
    const resolve = (s: Station): Station => {
      const dbPrices = liveDbPrices[s.id];
      const base = dbPrices ? { ...s, prices: { ...s.prices, ...dbPrices } } : s;
      return stationOverrides[s.id] ?? base;
    };
    const merged = INITIAL_FINLAND_STATIONS.map(resolve);
    if (extraOsmStations.length === 0) return merged;
    return [...merged, ...extraOsmStations.map(resolve)];
  }, [stationOverrides, liveDbPrices, extraOsmStations]);

  const [cars, setCars] = useState<CarProfile[]>(() =>
    sanitizeStoredCars(readStorage(STORAGE_KEYS.cars, DEFAULT_CARS))
  );
  const [activeCarId, setActiveCarId] = useState<string>(() => {
    const saved = readStorage(STORAGE_KEYS.activeCarId, DEFAULT_CARS[0].id);
    const cleaned = sanitizeStoredCars(readStorage(STORAGE_KEYS.cars, DEFAULT_CARS));
    return cleaned.some((c) => c.id === saved) ? saved : cleaned[0].id;
  });
  const [wallet, setWallet] = useState<LoyaltyWallet>(() => ({
    ...DEFAULT_LOYALTY_WALLET,
    ...readStorage<Partial<LoyaltyWallet>>(STORAGE_KEYS.wallet, DEFAULT_LOYALTY_WALLET),
  }));
  const [alertSettings, setAlertSettings] = useState<AlertSettings>(() => ({
    ...DEFAULT_ALERT_SETTINGS,
    ...readStorage<Partial<AlertSettings>>(STORAGE_KEYS.alerts, DEFAULT_ALERT_SETTINGS),
  }));

  const [activeTab, setActiveTab] = useState<ActiveTab>('map');
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [mobileShowMap, setMobileShowMap] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number }>({
    lat: FINLAND_HUBS[0].lat,
    lng: FINLAND_HUBS[0].lng,
  });
  const [searchAreaOverride, setSearchAreaOverride] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [mapViewCenter, setMapViewCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [hoveredStationId, setHoveredStationId] = useState<string | null>(null);
  const [locationLabel, setLocationLabel] = useState<string>('Locating...');
  const [locationMode, setLocationMode] = useState<'locating' | 'gps' | 'approx' | 'fallback'>(
    'locating'
  );
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    preserveCloserZoom?: boolean;
    ts: number;
  } | null>(null);

  const activeCar = useMemo(
    () => cars.find((c) => c.id === activeCarId) ?? cars[0],
    [cars, activeCarId]
  );

  const [fuelType, setFuelType] = useState<FuelType>(activeCar.fuelType);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrands, setSelectedBrands] = useState<StationBrand[]>([]);
  const [requiredPerks, setRequiredPerks] = useState<StationPerk[]>([]);
  const [hideSuspectedTrolls, setHideSuspectedTrolls] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.hideTrolls, false)
  );
  const [showFilters, setShowFilters] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(35);
  const [exploreSort, setExploreSort] = useState<ExploreSortMode>('best');
  const [experienceMode, setExperienceMode] = useState<ExperienceMode>(() =>
    readStorage<ExperienceMode>(STORAGE_KEYS.experienceMode, 'simple')
  );
  const [pureWalletMath, setPureWalletMath] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.pureWalletMath, true)
  );
  const [fillScale, setFillScale] = useState<FillScaleMode>(() =>
    readStorage<FillScaleMode>(STORAGE_KEYS.fillScale, 'full')
  );
  const [favoriteStationIds, setFavoriteStationIds] = useState<string[]>(() =>
    readStorage<string[]>(STORAGE_KEYS.favorites, [])
  );
  const [fillUpLogs, setFillUpLogs] = useState<FillUpLog[]>(() =>
    readStorage<FillUpLog[]>(STORAGE_KEYS.fillUpLogs, [])
  );
  const [storedDriverStats, setStoredDriverStats] = useState<DriverStats>(() => ({
    ...DEFAULT_DRIVER_STATS,
    ...readStorage<Partial<DriverStats>>(STORAGE_KEYS.driverStats, DEFAULT_DRIVER_STATS),
  }));
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.soundFx, true)
  );
  const [reporterStrikes, setReporterStrikes] = useState<
    Record<string, ReporterModerationRecord>
  >(() =>
    readStorage<Record<string, ReporterModerationRecord>>(STORAGE_KEYS.reporterStrikes, {})
  );
  const [celebration, setCelebration] = useState<XpCelebrationEvent | null>(null);

  const effectiveCar = useMemo<CarProfile>(() => {
    if (fillScale === 'full') return activeCar;
    const halfLiters = Math.max(15, Math.round(activeCar.tankLiters / 2));
    return { ...activeCar, typicalFillLiters: halfLiters };
  }, [activeCar, fillScale]);

  // Accessibility, map layer & driver account preferences (managed in Settings)
  const initialLangState = useMemo(getInitialLanguage, []);
  const [lang, setLangState] = useState<Language>(initialLangState.lang);
  const [hasExplicitLang, setHasExplicitLang] = useState<boolean>(initialLangState.isExplicit);
  const setLang = useCallback((next: Language) => {
    setLangState(next);
    setHasExplicitLang(true);
    try {
      localStorage.setItem(STORAGE_KEYS.lang, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);
  const [easyRead, setEasyRead] = useState<boolean>(() =>
    readStorage<boolean>(STORAGE_KEYS.easyRead, false)
  );
  const [navApp, setNavApp] = useState<'waze' | 'google'>(() =>
    readStorage<'waze' | 'google'>(STORAGE_KEYS.navApp, 'waze')
  );
  const [mapLayerMode, setMapLayerMode] = useState<MapLayerMode>(() =>
    readStorage<MapLayerMode>(STORAGE_KEYS.mapLayer, 'standard')
  );
  const [account, setAccount] = useState<DriverAccount | null>(() => {
    const stored = readStorage<DriverAccount | null>(STORAGE_KEYS.account, null);
    if (!stored || stored.email === 'kuski@bensatutka.fi') return null;
    return stored;
  });
  const driverStats = useMemo(
    () => hydrateDriverStats(account, storedDriverStats),
    [account, storedDriverStats]
  );
  const driverProgress = useMemo(
    () => getDriverProgress(driverStats.xp, account?.trustScore ?? 78),
    [driverStats.xp, account?.trustScore]
  );
  const currentUserHandle = account?.handle ?? (lang === 'fi' ? 'Sinä' : 'You');
  const currentUserStanding = useMemo(
    () =>
      getReporterStanding(lookupReporterRecord(reporterStrikes, currentUserHandle), lang),
    [reporterStrikes, currentUserHandle, lang]
  );
  const t = TRANSLATIONS[lang];

  const [activeRoute, setActiveRoute] = useState<ActiveRoute | null>(null);
  const [recentRoutes, setRecentRoutes] = useState<SavedRouteEntry[]>(() =>
    readStorage<SavedRouteEntry[]>(STORAGE_KEYS.recentRoutes, [])
  );
  const [routeSegment, setRouteSegment] = useState<RouteSegmentFilter>('any');
  const [routeSort, setRouteSort] = useState<RouteSortMode>('best');
  const [routeRangeKm, setRouteRangeKm] = useState<number | null>(null);
  const [routePerks, setRoutePerks] = useState<StationPerk[]>([]);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [isSyncingOsm, setIsSyncingOsm] = useState(false);

  const [alertBanner, setAlertBanner] = useState<LiveAlertBanner | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportStationId, setReportStationId] = useState<string | null>(null);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authDialogReason, setAuthDialogReason] = useState<AuthGateReason>('general');
  const [pendingReportStationId, setPendingReportStationId] = useState<string | null | undefined>(
    undefined
  );

  const [theme, setTheme] = useState<ThemePreference>(getStoredTheme);
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  );

  const resolvedTheme: 'dark' | 'light' = theme === 'system' ? systemTheme : theme;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.stationOverrides, JSON.stringify(stationOverrides));
      localStorage.setItem(STORAGE_KEYS.cars, JSON.stringify(cars));
      localStorage.setItem(STORAGE_KEYS.activeCarId, JSON.stringify(activeCarId));
      localStorage.setItem(STORAGE_KEYS.wallet, JSON.stringify(wallet));
      localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alertSettings));
      localStorage.setItem(STORAGE_KEYS.easyRead, JSON.stringify(easyRead));
      localStorage.setItem(STORAGE_KEYS.navApp, JSON.stringify(navApp));
      localStorage.setItem(STORAGE_KEYS.mapLayer, JSON.stringify(mapLayerMode));
      localStorage.setItem(STORAGE_KEYS.account, JSON.stringify(account));
      localStorage.setItem(STORAGE_KEYS.recentRoutes, JSON.stringify(recentRoutes));
      localStorage.setItem(STORAGE_KEYS.hideTrolls, JSON.stringify(hideSuspectedTrolls));
      localStorage.setItem(STORAGE_KEYS.experienceMode, JSON.stringify(experienceMode));
      localStorage.setItem(STORAGE_KEYS.pureWalletMath, JSON.stringify(pureWalletMath));
      localStorage.setItem(STORAGE_KEYS.fillScale, JSON.stringify(fillScale));
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteStationIds));
      localStorage.setItem(STORAGE_KEYS.fillUpLogs, JSON.stringify(fillUpLogs));
      localStorage.setItem(STORAGE_KEYS.driverStats, JSON.stringify(storedDriverStats));
      localStorage.setItem(STORAGE_KEYS.soundFx, JSON.stringify(soundEnabled));
      localStorage.setItem(STORAGE_KEYS.reporterStrikes, JSON.stringify(reporterStrikes));
    } catch {
      // ignore
    }
  }, [
    stationOverrides,
    cars,
    activeCarId,
    wallet,
    alertSettings,
    easyRead,
    navApp,
    mapLayerMode,
    account,
    recentRoutes,
    hideSuspectedTrolls,
    experienceMode,
    pureWalletMath,
    fillScale,
    favoriteStationIds,
    fillUpLogs,
    storedDriverStats,
    soundEnabled,
    reporterStrikes,
  ]);

  // Apply Easy-Read Large Text mode, document lang, and localized tab title cleanly
  useEffect(() => {
    document.documentElement.classList.toggle('bt-easy-read', easyRead);
    document.documentElement.lang = lang;
    document.title =
      lang === 'fi'
        ? 'BensaTutka — Älykäs polttoainetutka Suomeen'
        : 'BensaTutka — Smart Fuel Radar for Finland';
  }, [easyRead, lang]);

  // Deep-link support for shared WhatsApp/Telegram deal URLs (?station=...&fuel=...)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const linkedStationId = params.get('station');
      const linkedFuel = params.get('fuel') as FuelType | null;
      if (linkedFuel && (linkedFuel === '95E10' || linkedFuel === '98E5' || linkedFuel === 'diesel' || linkedFuel === 'RE85')) {
        setFuelType(linkedFuel);
      }
      if (linkedStationId) {
        const match = INITIAL_FINLAND_STATIONS.find((s) => s.id === linkedStationId);
        if (match) {
          setSelectedStationId(match.id);
          setActiveTab('map');
          setFocusTarget({
            lat: match.lat,
            lng: match.lng,
            zoom: 16.2,
            preserveCloserZoom: true,
            ts: Date.now(),
          });
        }
      }
    } catch {
      // ignore malformed URL params
    }
  }, []);

  // Hydrate live Supabase Postgres prices, Realtime updates, Leaderboard & Auth session
  const hydrateCloudUser = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const bundle = await fetchCurrentUserBundle();
      if (!bundle) {
        setSupabaseUserId(null);
        setAccount(null);
        setStoredDriverStats(DEFAULT_DRIVER_STATS);
        return;
      }
      setSupabaseUserId(bundle.userId);
      setAccount(bundle.account);
      setStoredDriverStats(bundle.stats);
      if (bundle.moderationRecord) {
        setReporterStrikes((prev) => ({
          ...prev,
          [bundle.account.handle.toLowerCase()]: bundle.moderationRecord!,
        }));
      }
      if (bundle.garage) {
        if (bundle.garage.cars.length > 0) setCars(bundle.garage.cars);
        if (bundle.garage.activeCarId) setActiveCarId(bundle.garage.activeCarId);
        if (bundle.garage.wallet && Object.keys(bundle.garage.wallet).length > 0) {
          setWallet((prev) => ({ ...prev, ...bundle.garage!.wallet }));
        }
        if (bundle.garage.alertSettings && Object.keys(bundle.garage.alertSettings).length > 0) {
          setAlertSettings((prev) => ({ ...prev, ...bundle.garage!.alertSettings }));
        }
        if (Array.isArray(bundle.garage.favoriteStationIds)) {
          setFavoriteStationIds(bundle.garage.favoriteStationIds);
        }
      }
      if (bundle.fillUpLogs.length > 0) {
        setFillUpLogs(bundle.fillUpLogs);
      }
    } catch {
      // stay gracefully hydrated from local cache
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    const bootstrap = async () => {
      try {
        const [pricesRes, boardDrivers, mayorsMap] = await Promise.all([
          fetchAllLiveStationPrices(),
          fetchLiveLeaderboardProfiles(25),
          fetchLiveStationMayorsFromSupabase(),
        ]);
        if (!active) return;
        setLiveDbPrices(pricesRes.pricesByStation);
        setLivePriceCount(pricesRes.totalRows);
        setLiveDbStatus('connected');
        setLiveLeaderboardDrivers(boardDrivers);
        setLiveMayors(mayorsMap);
      } catch {
        if (active) setLiveDbStatus('offline');
      }
    };

    void bootstrap();
    void hydrateCloudUser();

    const unsubscribePrices = subscribeToLiveStationPrices((stationId, updatedFuel, entry) => {
      setLiveDbPrices((prev) => {
        const hadPrior = Boolean(prev[stationId]?.[updatedFuel]);
        if (!hadPrior) {
          setLivePriceCount((c) => c + 1);
        }
        return {
          ...prev,
          [stationId]: {
            ...(prev[stationId] ?? {}),
            [updatedFuel]: entry,
          },
        };
      });
      // Remove stale local override for that station so live Realtime price wins
      setStationOverrides((prev) => {
        if (!prev[stationId]) return prev;
        const copy = { ...prev };
        delete copy[stationId];
        return copy;
      });
    });

    const arrivedFromEmailLink =
      typeof window !== 'undefined' &&
      (/type=(signup|email|magiclink|invite)/i.test(window.location.hash) ||
        /[?&]code=/.test(window.location.search));

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setAuthDialogReason('recovery');
        setAuthDialogOpen(true);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void hydrateCloudUser();
        void fetchLiveLeaderboardProfiles(25).then((rows) => {
          if (active) setLiveLeaderboardDrivers(rows);
        });
        if (event === 'SIGNED_IN' && arrivedFromEmailLink && session?.user?.email_confirmed_at) {
          try {
            window.history.replaceState({}, document.title, window.location.pathname);
          } catch {
            // ignore
          }
          setToast(
            lang === 'fi'
              ? 'Sähköposti vahvistettu — tervetuloa BensaTutkaan!'
              : 'Email verified — welcome to BensaTutka!'
          );
        }
      } else if (event === 'SIGNED_OUT' || !session) {
        setSupabaseUserId(null);
      }
    });

    return () => {
      active = false;
      unsubscribePrices();
      authListener.subscription.unsubscribe();
    };
  }, [hydrateCloudUser]);

  // Fetch genuine 14-day price history from Supabase price_reports whenever fuel grade changes
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLiveCycleHistory([]);
      return;
    }
    let active = true;
    void fetch14DayPriceHistoryFromSupabase(fuelType).then((rows) => {
      if (active) setLiveCycleHistory(rows);
    });
    return () => {
      active = false;
    };
  }, [fuelType, livePriceCount]);

  // Debounced cloud sync of user's Garage, Loyalty Cards, Alerts & Favorites to Postgres
  useEffect(() => {
    if (!supabaseUserId) return;
    const timer = window.setTimeout(() => {
      void syncUserGarageToSupabase(supabaseUserId, {
        cars,
        activeCarId,
        wallet,
        alertSettings,
        favoriteStationIds,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [supabaseUserId, cars, activeCarId, wallet, alertSettings, favoriteStationIds]);

  // Follow browser language changes automatically until user picks one explicitly
  useEffect(() => {
    const onLanguageChange = () => {
      if (!hasExplicitLang) {
        setLangState(detectBrowserLanguage());
      }
    };
    window.addEventListener('languagechange', onLanguageChange);
    return () => window.removeEventListener('languagechange', onLanguageChange);
  }, [hasExplicitLang]);

  // Reset pagination when search, sort, or filters change
  useEffect(() => {
    setVisibleLimit(35);
  }, [
    searchQuery,
    selectedBrands,
    requiredPerks,
    fuelType,
    activeRoute,
    exploreSort,
    routeSegment,
    routeSort,
    routeRangeKm,
    routePerks,
  ]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onMq);

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const next = e.newValue === 'dark' || e.newValue === 'light' ? e.newValue : 'system';
        setTheme(next);
      } else if (e.key === STORAGE_KEYS.lang) {
        if (!e.newValue) {
          setHasExplicitLang(false);
          setLangState(detectBrowserLanguage());
        } else {
          try {
            const parsed = JSON.parse(e.newValue);
            if (parsed === 'fi' || parsed === 'en') {
              setHasExplicitLang(true);
              setLangState(parsed);
            }
          } catch {
            // ignore
          }
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onMq);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const applyTheme = useCallback((next: ThemePreference) => {
    setTheme(next);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute('content', next === 'system' ? 'light dark' : next);
    }
    try {
      if (next === 'system') {
        localStorage.removeItem('color-scheme');
      } else {
        localStorage.setItem('color-scheme', next);
      }
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const stationsMatchingSearchAndBrand = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stations.filter((s) => {
      if (fuelType === 'RE85' && !s.prices.RE85 && !s.supportsRe85) return false;
      if (selectedBrands.length > 0 && !selectedBrands.includes(s.brand)) return false;
      if (q) {
        const hay = `${s.name} ${s.brand} ${s.city} ${s.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stations, fuelType, searchQuery, selectedBrands]);

  const perkMatchCounts = useMemo(() => {
    const counts: Record<StationPerk, number> = {
      '24_7': 0,
      car_wash: 0,
      touchless_wash: 0,
      free_air: 0,
      vacuum: 0,
      high_flow_diesel: 0,
      shop_cafe: 0,
      ev_fast: 0,
    };
    const perkKeys = Object.keys(counts) as StationPerk[];
    for (const s of stationsMatchingSearchAndBrand) {
      for (const perk of perkKeys) {
        const otherRequired = requiredPerks.filter((rp) => rp !== perk);
        if (otherRequired.every((rp) => s.perks.includes(rp)) && s.perks.includes(perk)) {
          counts[perk] += 1;
        }
      }
    }
    return counts;
  }, [stationsMatchingSearchAndBrand, requiredPerks]);

  const filteredStations = useMemo(() => {
    if (requiredPerks.length === 0) return stationsMatchingSearchAndBrand;
    return stationsMatchingSearchAndBrand.filter((s) =>
      requiredPerks.every((p) => s.perks.includes(p))
    );
  }, [stationsMatchingSearchAndBrand, requiredPerks]);

  const activeOrigin = searchAreaOverride ?? userLocation;

  const evaluatedStations = useMemo(
    () =>
      evaluateStations({
        stations: filteredStations,
        fuelType,
        car: effectiveCar,
        wallet,
        userLocation: activeOrigin,
        activeRoute,
        hideSuspectedTrolls,
        pureWalletMath,
      }),
    [
      filteredStations,
      fuelType,
      effectiveCar,
      wallet,
      activeOrigin,
      activeRoute,
      hideSuspectedTrolls,
      pureWalletMath,
    ]
  );

  const allEvaluated = useMemo(
    () =>
      evaluateStations({
        stations,
        fuelType,
        car: effectiveCar,
        wallet,
        userLocation: activeOrigin,
        pureWalletMath,
      }),
    [stations, fuelType, effectiveCar, wallet, activeOrigin, pureWalletMath]
  );

  const radarAnalysis = useMemo(
    () => analyzePriceHikeRadar(allEvaluated, liveCycleHistory, 35, lang),
    [allEvaluated, liveCycleHistory, lang]
  );

  // Dedicated Route corridor evaluation (never broken by Explore's searchQuery!)
  const routeCorridorEvaluated = useMemo(() => {
    if (!activeRoute) return [];
    return evaluateStations({
      stations,
      fuelType,
      car: effectiveCar,
      wallet,
      userLocation: activeOrigin,
      activeRoute,
      hideSuspectedTrolls,
      pureWalletMath,
    });
  }, [
    stations,
    fuelType,
    effectiveCar,
    wallet,
    activeOrigin,
    activeRoute,
    hideSuspectedTrolls,
    pureWalletMath,
  ]);

  const routeDisplayStations = useMemo(() => {
    if (!activeRoute) return [];
    let list = routeCorridorEvaluated.filter((item) => {
      const ratio = item.routeProgressRatio ?? 0;
      if (routeSegment === 'early' && ratio > 0.35) return false;
      if (routeSegment === 'mid' && (ratio < 0.25 || ratio > 0.75)) return false;
      if (routeSegment === 'arrival' && ratio < 0.65) return false;
      if (routeRangeKm !== null && (item.routeProgressKm ?? 0) > routeRangeKm) return false;
      if (routePerks.length > 0 && !routePerks.every((p) => item.station.perks.includes(p))) {
        return false;
      }
      return true;
    });

    if (routeSort === 'along') {
      list = [...list].sort((a, b) => (a.routeProgressKm ?? 0) - (b.routeProgressKm ?? 0));
    } else if (routeSort === 'cheapest') {
      list = [...list].sort((a, b) => {
        const aGroup = !a.hasPrice ? 2 : a.antiTroll.status === 'suspected_troll' ? 1 : 0;
        const bGroup = !b.hasPrice ? 2 : b.antiTroll.status === 'suspected_troll' ? 1 : 0;
        if (aGroup !== bGroup) return aGroup - bGroup;
        if (!a.hasPrice && !b.hasPrice) return a.detourDistanceKm - b.detourDistanceKm;
        return a.effectivePrice - b.effectivePrice;
      });
    }

    const bestVerifiedIdx = list.findIndex(
      (item) => item.hasPrice && item.antiTroll.status !== 'suspected_troll'
    );
    return list.map((item, idx) => ({
      ...item,
      isBestDeal: idx === bestVerifiedIdx && routeSort !== 'along',
    }));
  }, [activeRoute, routeCorridorEvaluated, routeSegment, routeRangeKm, routePerks, routeSort]);

  const mapDisplayStations =
    activeTab === 'route' && activeRoute ? routeDisplayStations : evaluatedStations;

  const selectedStation = useMemo(
    () =>
      routeDisplayStations.find((e) => e.station.id === selectedStationId) ??
      evaluatedStations.find((e) => e.station.id === selectedStationId) ??
      allEvaluated.find((e) => e.station.id === selectedStationId) ??
      null,
    [routeDisplayStations, evaluatedStations, allEvaluated, selectedStationId]
  );

  const trollCount = useMemo(
    () => allEvaluated.filter((e) => e.hasPrice && e.antiTroll.status === 'suspected_troll').length,
    [allEvaluated]
  );

  // Friendly Explore sorting (Best deal / Closest / Cheapest local pump)
  const isSearching = searchQuery.trim().length > 0;
  const exploreStations = useMemo(() => {
    if (activeRoute || exploreSort === 'best') return evaluatedStations;

    const copy = [...evaluatedStations];
    if (exploreSort === 'closest') {
      copy.sort((a, b) => {
        const aTroll = a.hasPrice && a.antiTroll.status === 'suspected_troll' ? 1 : 0;
        const bTroll = b.hasPrice && b.antiTroll.status === 'suspected_troll' ? 1 : 0;
        if (aTroll !== bTroll) return aTroll - bTroll;
        return a.distanceKm - b.distanceKm;
      });
      return copy;
    }

    // "Cheapest": keep local radius (25 km) when not actively searching so Lapland doesn't hijack Helsinki
    const localPool = !isSearching ? copy.filter((e) => e.distanceKm <= 25) : copy;
    const pool = localPool.length >= 3 ? localPool : copy;
    pool.sort((a, b) => {
      const aGroup = !a.hasPrice ? 2 : a.antiTroll.status === 'suspected_troll' ? 1 : 0;
      const bGroup = !b.hasPrice ? 2 : b.antiTroll.status === 'suspected_troll' ? 1 : 0;
      if (aGroup !== bGroup) return aGroup - bGroup;
      if (!a.hasPrice && !b.hasPrice) return a.distanceKm - b.distanceKm;
      return a.effectivePrice - b.effectivePrice;
    });
    return pool;
  }, [evaluatedStations, activeRoute, exploreSort, isSearching]);

  const nearbyCount = useMemo(
    () => evaluatedStations.filter((e) => e.distanceKm <= 15).length,
    [evaluatedStations]
  );

  const currentLocationHub = useMemo<CityHub>(
    () => ({
      id: 'current-gps',
      name: locationMode === 'locating' ? 'Helsinki' : locationLabel,
      region: 'Finland',
      lat: userLocation.lat,
      lng: userLocation.lng,
    }),
    [locationLabel, locationMode, userLocation]
  );

  const ensureLocalStationsNear = useCallback(
    async (lat: number, lng: number) => {
      const nearbyCount = INITIAL_FINLAND_STATIONS.filter(
        (s) => haversineKm(lat, lng, s.lat, s.lng) <= 15
      ).length;
      if (nearbyCount >= 3) return;
      try {
        const osmStations = await fetchOsmStationsNear(lat, lng, 15_000);
        if (osmStations.length > 0) {
          setExtraOsmStations((prev) => {
            const existingIds = new Set([
              ...INITIAL_FINLAND_STATIONS.map((s) => s.id),
              ...prev.map((s) => s.id),
            ]);
            const uniqueNew = osmStations.filter(
              (osm) =>
                !existingIds.has(osm.id) &&
                !INITIAL_FINLAND_STATIONS.some(
                  (p) => Math.abs(p.lat - osm.lat) < 0.0011 && Math.abs(p.lng - osm.lng) < 0.002
                )
            );
            return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
          });
        }
      } catch {
        // Silent background enrichment
      }
    },
    []
  );

  const locateUser = useCallback(
    (interactive: boolean) => {
      setLocationMode('locating');
      if (interactive) {
        setLocationLabel('Locating...');
      }

      const fallbackToApprox = async () => {
        const approx = await fetchApproximateFinlandLocation();
        if (approx) {
          setUserLocation({ lat: approx.lat, lng: approx.lng });
          setLocationLabel(approx.label);
          setLocationMode('approx');
          setFocusTarget({ lat: approx.lat, lng: approx.lng, zoom: 11.6, ts: Date.now() });
          ensureLocalStationsNear(approx.lat, approx.lng);
          if (interactive) {
            showToast(`GPS unavailable — using approximate area (${approx.label})`);
          }
        } else {
          setLocationLabel('Helsinki');
          setLocationMode('fallback');
          if (interactive) {
            showToast('Allow location access in browser to lock onto your GPS');
          }
        }
      };

      if (!('geolocation' in navigator)) {
        void fallbackToApprox();
        return;
      }

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setUserLocation(coords);
          setLocationMode('gps');
          setFocusTarget({ ...coords, zoom: 12.2, ts: Date.now() });
          const place = await reverseGeocodeFinland(coords.lat, coords.lng);
          setLocationLabel(place.label);
          ensureLocalStationsNear(coords.lat, coords.lng);
          if (interactive) {
            showToast(`Locked onto ${place.label}`);
          }
        },
        () => {
          void fallbackToApprox();
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 60_000 }
      );
    },
    [ensureLocalStationsNear, showToast]
  );

  // Automatically detect user location on startup
  useEffect(() => {
    locateUser(false);
  }, [locateUser]);

  const handleRequestGps = () => {
    setSearchAreaOverride(null);
    setMapViewCenter(null);
    locateUser(true);
  };

  const showSearchThisArea = useMemo(() => {
    if (!mapViewCenter || activeRoute) return false;
    return haversineKm(activeOrigin.lat, activeOrigin.lng, mapViewCenter.lat, mapViewCenter.lng) > 6;
  }, [mapViewCenter, activeOrigin, activeRoute]);

  const handleSearchThisArea = async () => {
    if (!mapViewCenter) return;
    const center = mapViewCenter;
    setSearchAreaOverride(center);
    setSearchQuery('');
    const place = await reverseGeocodeFinland(center.lat, center.lng);
    showToast(lang === 'fi' ? `Asemat alueella: ${place.label}` : `Showing stations near ${place.label}`);
  };

  const handleRailTabClick = (id: ActiveTab) => {
    if (activeTab === id) {
      setPanelCollapsed((c) => !c);
    } else {
      setActiveTab(id);
      setPanelCollapsed(false);
    }
  };

  const handleSelectCar = (id: string) => {
    setActiveCarId(id);
    const car = cars.find((c) => c.id === id);
    if (car) {
      setFuelType(car.fuelType);
      showToast(`${car.make} ${car.model} · ${FUEL_LABELS[car.fuelType].short}`);
    }
  };

  const handleSelectStation = (id: string) => {
    setSelectedStationId(id);
    const found = stations.find((s) => s.id === id);
    if (found) {
      setFocusTarget({
        lat: found.lat,
        lng: found.lng,
        zoom: 16.4,
        preserveCloserZoom: true,
        ts: Date.now(),
      });
    }
  };

  const handleToggleBrand = (brand: StationBrand) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const handleTogglePerk = (perk: StationPerk) => {
    setRequiredPerks((prev) =>
      prev.includes(perk) ? prev.filter((p) => p !== perk) : [...prev, perk]
    );
  };

  const updateStationById = useCallback(
    (stationId: string, updater: (station: Station) => Station) => {
      const base = stations.find((s) => s.id === stationId);
      if (!base) return;
      const updated = updater(base);
      setStationOverrides((prev) => ({ ...prev, [stationId]: updated }));
    },
    [stations]
  );

  const handleBuildRoute = async (from: CityHub, to: CityHub, maxDetourKm: number) => {
    setIsLoadingRoute(true);
    const route = await fetchRoadRoute(from, to, maxDetourKm);
    setActiveRoute(route);
    setRouteSegment('any');
    setRouteRangeKm(null);
    setRecentRoutes((prev) => {
      const entryId = `${from.name.toLowerCase()}__${to.name.toLowerCase()}`;
      const next: SavedRouteEntry = { id: entryId, from, to, maxDetourKm };
      return [next, ...prev.filter((r) => r.id !== entryId)].slice(0, 4);
    });
    setIsLoadingRoute(false);
    showToast(`${from.name} → ${to.name} (${route.distanceKm} km)`);
  };

  const handleUpdateMaxDetour = (maxDetourKm: number) => {
    setActiveRoute((prev) => (prev ? { ...prev, maxDetourKm } : prev));
  };

  const handleToggleRoutePerk = (perk: StationPerk) => {
    setRoutePerks((prev) =>
      prev.includes(perk) ? prev.filter((p) => p !== perk) : [...prev, perk]
    );
  };

  const handleSyncOsmArea = async (lat: number, lng: number) => {
    setIsSyncingOsm(true);
    try {
      const osmStations = await fetchOsmStationsNear(lat, lng, 14_000);
      if (osmStations.length === 0) {
        showToast('All active Neste, ABC, St1 & SEO stations here are already loaded.');
      } else {
        setExtraOsmStations((prev) => {
          const existingIds = new Set([...stations.map((s) => s.id), ...prev.map((s) => s.id)]);
          const uniqueNew = osmStations.filter((osm) => {
            if (existingIds.has(osm.id)) return false;
            return !stations.some(
              (p) => Math.abs(p.lat - osm.lat) < 0.0011 && Math.abs(p.lng - osm.lng) < 0.002
            );
          });
          showToast(
            uniqueNew.length > 0
              ? `Added ${uniqueNew.length} new stations from OpenStreetMap`
              : 'All stations in this view are already up to date.'
          );
          return [...prev, ...uniqueNew];
        });
      }
    } catch {
      showToast('OpenStreetMap Overpass is busy — try again in a moment.');
    } finally {
      setIsSyncingOsm(false);
    }
  };

  const isVerifiedDriver = Boolean(supabaseUserId && account?.emailVerified);

  const requireVerifiedAuth = useCallback(
    (reason: AuthGateReason, pendingStationForReport?: string | null): boolean => {
      if (!supabaseUserId || !account) {
        if (reason === 'report') {
          setPendingReportStationId(pendingStationForReport ?? null);
        } else {
          setPendingReportStationId(undefined);
        }
        setAuthDialogReason(reason);
        setAuthDialogOpen(true);
        return false;
      }
      if (!account.emailVerified) {
        setActiveTab('settings');
        setPanelCollapsed(false);
        showToast(
          lang === 'fi'
            ? 'Vahvista sähköpostisi ensin sähköpostiisi lähetetystä linkistä.'
            : 'Please verify your email first using the link sent to your inbox.'
        );
        return false;
      }
      return true;
    },
    [supabaseUserId, account, lang, showToast]
  );

  const openReportFlow = useCallback(
    (stationId: string | null) => {
      if (!requireVerifiedAuth('report', stationId)) return;
      setReportStationId(stationId);
      setReportOpen(true);
    },
    [requireVerifiedAuth]
  );

  const handleToggleStationPerk = (stationId: string, perk: StationPerk) => {
    if (!requireVerifiedAuth('perk')) return;
    let added = false;
    updateStationById(stationId, (s) => {
      const has = s.perks.includes(perk);
      added = !has;
      return {
        ...s,
        perks: has ? s.perks.filter((p) => p !== perk) : [...s.perks, perk],
      };
    });
    if (supabaseUserId) {
      void toggleStationPerkInSupabase(stationId, perk);
    }
    const label = t.perkLabels[perk];
    showToast(
      lang === 'fi'
        ? added
          ? `Lisätty: ${label}`
          : `Poistettu: ${label}`
        : added
        ? `Confirmed: ${label}`
        : `Removed: ${label}`
    );
  };

  const commitDriverStats = useCallback(
    (nextStats: DriverStats) => {
      setStoredDriverStats(nextStats);
      const nextProgress = getDriverProgress(nextStats.xp, account?.trustScore ?? 78);
      if (account) {
        setAccount((prev) =>
          prev
            ? {
                ...prev,
                xp: nextStats.xp,
                reportsCount: nextStats.reportsCount,
                weeklyUpdates: nextStats.weeklyUpdates,
                streakDays: nextStats.streakDays,
                lastReportDateIso: nextStats.lastReportDateIso,
                photoReportsCount: nextStats.photoReportsCount,
                staleBountiesCount: nextStats.staleBountiesCount,
                trollsFlaggedCount: nextStats.trollsFlaggedCount,
                visitedStationIds: nextStats.visitedStationIds,
                visitedCities: nextStats.visitedCities,
                stationUpdateCounts: nextStats.stationUpdateCounts,
                communitySavedEur: nextStats.communitySavedEur,
                unlockedBadges: nextStats.unlockedBadges,
                trustScore: nextProgress.trustScore,
              }
            : prev
        );
      }
    },
    [account]
  );

  const handleToggleFavorite = (stationId: string) => {
    const exists = favoriteStationIds.includes(stationId);
    setFavoriteStationIds((prev) =>
      exists ? prev.filter((id) => id !== stationId) : [stationId, ...prev].slice(0, 12)
    );
    showToast(
      lang === 'fi'
        ? exists
          ? 'Poistettu suosikeista'
          : 'Lisätty suosikkiasemiin ★'
        : exists
        ? 'Removed from favorites'
        : 'Saved to favorite stations ★'
    );
  };

  const handleShareDeal = async (item: EvaluatedStation) => {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const deepLink = `${baseUrl}?station=${encodeURIComponent(item.station.id)}&fuel=${encodeURIComponent(item.fuelType)}`;
    const fuelLabel = FUEL_LABELS[item.fuelType].short;
    const shareText = item.hasPrice
      ? lang === 'fi'
        ? `${getCleanStationTitle(item.station)} (${item.station.city}) — ${fuelLabel} nyt ${formatPriceNum(item.effectivePrice, lang)} €/L BensaTutkassa!`
        : `${getCleanStationTitle(item.station)} (${item.station.city}) — ${fuelLabel} is ${formatPriceNum(item.effectivePrice, lang)} €/L on BensaTutka!`
      : lang === 'fi'
      ? `${getCleanStationTitle(item.station)} (${item.station.city}) BensaTutkassa`
      : `${getCleanStationTitle(item.station)} (${item.station.city}) on BensaTutka`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: `BensaTutka · ${getCleanStationTitle(item.station)}`,
          text: shareText,
          url: deepLink,
        });
        return;
      }
      await navigator.clipboard.writeText(`${shareText} ${deepLink}`);
      showToast(
        lang === 'fi'
          ? 'Tarjouslinkki kopioitu (WhatsApp / Telegram)!'
          : 'Deal link copied — ready for WhatsApp / Telegram!'
      );
    } catch {
      showToast(lang === 'fi' ? 'Linkin jakaminen peruutettiin' : 'Share cancelled');
    }
  };

  const handleUploadAvatar = async (dataUrl: string | undefined) => {
    if (!account) {
      setActiveTab('settings');
      setPanelCollapsed(false);
      showToast(
        lang === 'fi'
          ? 'Kirjaudu sisään vaihtaaksesi profiilikuvan.'
          : 'Sign in to update your profile photo.'
      );
      return;
    }

    const finalUrl = supabaseUserId
      ? await uploadAvatarDataUrlToSupabase(supabaseUserId, dataUrl)
      : dataUrl;

    setAccount((prev) => (prev ? { ...prev, avatarDataUrl: finalUrl } : prev));
    if (supabaseUserId) {
      void fetchLiveLeaderboardProfiles(25).then(setLiveLeaderboardDrivers);
    }
    showToast(
      finalUrl
        ? lang === 'fi'
          ? 'Profiilikuva päivitetty!'
          : 'Profile photo updated!'
        : lang === 'fi'
        ? 'Profiilikuva poistettu'
        : 'Profile photo removed'
    );
  };

  const handleAddFillUpLog = (entry: Omit<FillUpLog, 'id' | 'loggedAt'>) => {
    const tempId = `fill-${Date.now()}`;
    const newLog: FillUpLog = {
      ...entry,
      id: tempId,
      loggedAt: new Date().toISOString(),
    };
    setFillUpLogs((prev) => [newLog, ...prev].slice(0, 60));

    if (supabaseUserId) {
      void saveFillUpToSupabase(supabaseUserId, entry).then((saved) => {
        if (saved) {
          setFillUpLogs((prev) => prev.map((l) => (l.id === tempId ? saved : l)));
          void hydrateCloudUser();
        }
      });
    }

    const owned = new Set<BadgeId>(driverStats.unlockedBadges);
    const newlyUnlocked: BadgeId[] = [];
    let xpGain = 15;
    if (!owned.has('tank_master')) {
      owned.add('tank_master');
      newlyUnlocked.push('tank_master');
      xpGain += 25;
    }

    const before = getDriverProgress(driverStats.xp);
    const after = getDriverProgress(driverStats.xp + xpGain);
    commitDriverStats({
      ...driverStats,
      xp: driverStats.xp + xpGain,
      fillUpsLoggedCount: driverStats.fillUpsLoggedCount + 1,
      unlockedBadges: Array.from(owned),
    });

    const divisionChanged =
      after.tier.id !== before.tier.id || after.division !== before.division;
    playCelebrationFeedback(after.level > before.level || divisionChanged ? 'major' : 'xp', soundEnabled);
    setCelebration({
      id: Date.now(),
      xpGained: xpGain,
      title: lang === 'fi' ? 'Tankkaus kirjattu!' : 'Fill-up logged!',
      subtitle: `${entry.stationName} · ${entry.liters} L (${formatEur(entry.totalEur, lang)})`,
      reasons: [
        lang === 'fi' ? 'Tankkausloki (+15 XP)' : 'Fill-up tracked (+15 XP)',
      ],
      leveledUp: after.level > before.level,
      newLevel: after.level,
      promotedTier: divisionChanged ? after.tier.id : undefined,
      promotedLabel: divisionChanged
        ? lang === 'fi'
          ? after.fullTierLabelFi
          : after.fullTierLabelEn
        : undefined,
      unlockedBadges: newlyUnlocked,
    });
  };

  const handleQuickLogFillUp = (item: EvaluatedStation) => {
    const liters = effectiveCar.typicalFillLiters;
    const totalEur = Number((liters * item.effectivePrice).toFixed(2));
    const savedVsMedianEur = Number(Math.max(0, item.netSavingsVsLocalMedianEur).toFixed(2));
    handleAddFillUpLog({
      carId: activeCar.id,
      stationId: item.station.id,
      stationName: getCleanStationTitle(item.station),
      fuelType: item.fuelType,
      liters,
      pricePerLiter: Number(item.effectivePrice.toFixed(3)),
      totalEur,
      savedVsMedianEur,
    });
  };

  const handleConfirmPrice = (stationId: string) => {
    if (!requireVerifiedAuth('vote')) return;
    if (supabaseUserId) {
      void voteStationPriceInSupabase({ stationId, fuelType, vote: 'accurate' }).then((res) => {
        if (res.error === 'email_not_verified') {
          showToast(
            lang === 'fi'
              ? 'Vahvista sähköpostisi ensin sähköpostiisi lähetetystä linkistä.'
              : 'Verify your email first using the link sent to your inbox.'
          );
          return;
        }
        if (res.error === 'already_voted') {
          showToast(
            lang === 'fi'
              ? 'Olet jo arvioinut tämän hinnan'
              : 'You already voted on this price update'
          );
          return;
        }
        void hydrateCloudUser();
      });
    }
    updateStationById(stationId, (s) => {
      const cur = s.prices[fuelType];
      if (!cur) return s;
      return {
        ...s,
        prices: {
          ...s.prices,
          [fuelType]: {
            ...cur,
            confirmations: cur.confirmations + 1,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    commitDriverStats({
      ...driverStats,
      xp: driverStats.xp + 5,
    });
    showToast(lang === 'fi' ? '+5 XP · Hinta vahvistettu oikeaksi' : '+5 XP · Confirmed accurate');
  };

  const handleFlagPrice = (stationId: string) => {
    if (!requireVerifiedAuth('vote')) return;
    if (supabaseUserId) {
      void voteStationPriceInSupabase({ stationId, fuelType, vote: 'wrong' }).then((res) => {
        if (res.error === 'email_not_verified') {
          showToast(
            lang === 'fi'
              ? 'Vahvista sähköpostisi ensin sähköpostiisi lähetetystä linkistä.'
              : 'Verify your email first using the link sent to your inbox.'
          );
          return;
        }
        if (res.error === 'already_voted') {
          showToast(
            lang === 'fi'
              ? 'Olet jo ilmiantanut tämän hinnan'
              : 'You already flagged this price update'
          );
          return;
        }
        void hydrateCloudUser();
      });
    }
    const targetEval = allEvaluated.find((e) => e.station.id === stationId);
    const wasSuspectedTroll = targetEval?.antiTroll.status === 'suspected_troll';
    const currentEntry = targetEval?.priceEntry;
    const nextFlags = (currentEntry?.flags ?? 0) + 1;
    const hitRejectionThreshold =
      Boolean(currentEntry) &&
      nextFlags >= 3 &&
      nextFlags > (currentEntry?.confirmations ?? 0);

    const offendingReporter = currentEntry?.reporter ?? '';
    const floor = fuelType === 'RE85' ? 1.05 : 1.45;
    const canRollbackToPrevious =
      hitRejectionThreshold &&
      typeof currentEntry?.previousPrice === 'number' &&
      currentEntry.previousPrice >= floor &&
      Math.abs(currentEntry.previousPrice - currentEntry.price) >= 0.005;

    updateStationById(stationId, (s) => {
      const cur = s.prices[fuelType];
      if (!cur) return s;

      // Once a reported price hits 3+ downvotes, roll back the bad price while keeping the station visible on the map!
      if (canRollbackToPrevious) {
        return {
          ...s,
          prices: {
            ...s.prices,
            [fuelType]: {
              ...cur,
              price: cur.previousPrice,
              flags: 0,
              confirmations: Math.max(1, cur.confirmations),
              reporter: lang === 'fi' ? 'Palautettu hinta' : 'Restored previous',
              reporterTrust: 82,
              source: 'station_feed',
              photoVerified: false,
            },
          },
        };
      }

      return {
        ...s,
        prices: {
          ...s.prices,
          [fuelType]: {
            ...cur,
            flags: cur.flags + 1,
          },
        },
      };
    });

    // Issue a formal Warning -> Photo-Only -> 24h Reporting Ban strike to the reporter who posted the bad price
    let strikeToastText: string | null = null;
    if (hitRejectionThreshold && offendingReporter && offendingReporter !== 'Restored previous' && offendingReporter !== 'Palautettu hinta') {
      const { nextLedger, record } = issueReporterStrike(
        reporterStrikes,
        offendingReporter,
        `Downvoted ${nextFlags} times at ${targetEval?.station.name ?? stationId}`
      );
      setReporterStrikes(nextLedger);
      const standing = getReporterStanding(record, lang);
      strikeToastText =
        standing.level === 'restricted'
          ? lang === 'fi'
            ? `Väärä hinta kumottu · ${offendingReporter} asetettu 24 t ilmoituskieltoon (${record.strikes}/3)`
            : `Bad price removed · ${offendingReporter} restricted from reporting for 24h (${record.strikes}/3)`
          : standing.level === 'photo_only'
          ? lang === 'fi'
            ? `Väärä hinta kumottu · ${offendingReporter} rajoitettu vain kuva-OCR:ään (${record.strikes}/3)`
            : `Bad price removed · ${offendingReporter} restricted to Photo OCR only (${record.strikes}/3)`
          : lang === 'fi'
          ? `Väärä hinta kumottu · ${offendingReporter} sai varoituksen (1/3)`
          : `Bad price removed · ${offendingReporter} issued a warning (1/3 strikes)`;
    }

    const owned = new Set<BadgeId>(driverStats.unlockedBadges);
    const newlyUnlocked: BadgeId[] = [];
    let xpGain = wasSuspectedTroll || hitRejectionThreshold ? 40 : 15;
    if (!owned.has('troll_slayer')) {
      owned.add('troll_slayer');
      newlyUnlocked.push('troll_slayer');
      xpGain += 35;
    }

    const before = getDriverProgress(driverStats.xp);
    const after = getDriverProgress(driverStats.xp + xpGain);
    commitDriverStats({
      ...driverStats,
      xp: driverStats.xp + xpGain,
      trollsFlaggedCount: driverStats.trollsFlaggedCount + 1,
      unlockedBadges: Array.from(owned),
    });

    if (strikeToastText) {
      showToast(strikeToastText);
    }

    if (wasSuspectedTroll || hitRejectionThreshold || newlyUnlocked.length > 0) {
      const divisionChanged =
        after.tier.id !== before.tier.id || after.division !== before.division;
      playCelebrationFeedback('major', soundEnabled);
      setCelebration({
        id: Date.now(),
        xpGained: xpGain,
        title: hitRejectionThreshold
          ? lang === 'fi'
            ? 'Väärä hinta kumottu & ilmoittajaa varoitettu!'
            : 'Bad price rolled back & reporter warned!'
          : lang === 'fi'
          ? 'Trollihinta ilmiannettu!'
          : 'Suspicious price flagged!',
        subtitle: targetEval ? getCleanStationTitle(targetEval.station) : '',
        reasons: [
          hitRejectionThreshold && offendingReporter
            ? lang === 'fi'
              ? `${offendingReporter}: varoitus / rajoitus päivitetty`
              : `${offendingReporter}: strike issued`
            : wasSuspectedTroll
            ? lang === 'fi'
              ? 'Trollintappaja (+40 XP)'
              : 'Troll hunter (+40 XP)'
            : lang === 'fi'
            ? 'Hintailmianto (+15 XP)'
            : 'Price report flag (+15 XP)',
        ],
        leveledUp: after.level > before.level,
        newLevel: after.level,
        promotedTier: divisionChanged ? after.tier.id : undefined,
        promotedLabel: divisionChanged
          ? lang === 'fi'
            ? after.fullTierLabelFi
            : after.fullTierLabelEn
          : undefined,
        unlockedBadges: newlyUnlocked,
      });
    } else {
      showToast(
        lang === 'fi'
          ? `+${xpGain} XP · Ilmiannettu vääräksi (${nextFlags}/3 ennen kumoamista)`
          : `+${xpGain} XP · Flagged wrong (${nextFlags}/3 before rollback & reporter strike)`
      );
    }
  };

  const handleSubmitReport = (payload: {
    stationId: string;
    primaryFuelType: FuelType;
    updates: PriceGradeUpdate[];
    photoVerified: boolean;
    gpsVerified: boolean;
  }) => {
    if (payload.updates.length === 0) return;
    if (!requireVerifiedAuth('report', payload.stationId)) return;
    if (currentUserStanding.level === 'restricted') {
      showToast(currentUserStanding.message);
      return;
    }
    if (currentUserStanding.level === 'photo_only' && !payload.photoVerified) {
      showToast(currentUserStanding.message);
      return;
    }

    const targetStation = stations.find((s) => s.id === payload.stationId);
    const prevUpdatedAt = targetStation?.prices[payload.primaryFuelType]?.updatedAt;

    if (supabaseUserId) {
      void submitPriceReportToSupabase({
        stationId: payload.stationId,
        updates: payload.updates,
        photoVerified: payload.photoVerified,
        gpsVerified: payload.gpsVerified,
      }).then((res) => {
        if (res.ok) {
          void hydrateCloudUser();
          void fetchLiveLeaderboardProfiles(25).then(setLiveLeaderboardDrivers);
          void fetchLiveStationMayorsFromSupabase().then(setLiveMayors);
          void fetch14DayPriceHistoryFromSupabase(fuelType).then(setLiveCycleHistory);
        } else if (res.error === 'email_not_verified') {
          showToast(
            lang === 'fi'
              ? 'Vahvista sähköpostisi ensin sähköpostiisi lähetetystä linkistä.'
              : 'Verify your email first using the link sent to your inbox.'
          );
        } else if (res.error === 'rate_limited') {
          showToast(
            lang === 'fi'
              ? 'Liian monta päivitystä lyhyessä ajassa — odota hetki.'
              : 'Too many reports in a short time — please wait a few minutes.'
          );
        }
      });
    }

    const anySuspectedTroll = payload.updates.some(
      (u) => u.price < (u.fuelType === 'RE85' ? 1.05 : 1.5)
    );
    if (anySuspectedTroll) {
      const { nextLedger, record } = issueReporterStrike(
        reporterStrikes,
        currentUserHandle,
        'Submitted obvious fake outlier price'
      );
      setReporterStrikes(nextLedger);
      const standing = getReporterStanding(record, lang);
      showToast(
        standing.level === 'restricted'
          ? lang === 'fi'
            ? `Väärä hinta hylätty · Ilmoituskielto 24 t (${record.strikes}/3 varoitusta)`
            : `Fake price blocked · Reporting restricted for 24h (${record.strikes}/3 strikes)`
          : standing.level === 'photo_only'
          ? lang === 'fi'
            ? `Väärä hinta hylätty · Rajoitettu vain kuva-OCR:ään (${record.strikes}/3)`
            : `Fake price blocked · Restricted to Photo OCR only (${record.strikes}/3 strikes)`
          : lang === 'fi'
          ? `Väärä hinta hylätty · Varoitus (1/3) — toistuvat väärät hinnat johtavat estoon`
          : `Fake price blocked · Warning (1/3 strikes) — repeated false reports restrict your account`
      );
      return;
    }

    updateStationById(payload.stationId, (s) => {
      const nextPrices = { ...s.prices };
      const nowIso = new Date().toISOString();
      for (const upd of payload.updates) {
        const existing = s.prices[upd.fuelType];
        nextPrices[upd.fuelType] = {
          price: upd.price,
          previousPrice: existing?.price ?? upd.price,
          updatedAt: nowIso,
          reporter: currentUserHandle,
          reporterTrust: payload.photoVerified
            ? Math.max(92, driverProgress.trustScore)
            : driverProgress.trustScore,
          confirmations: payload.photoVerified ? 1 : 0,
          flags: 0,
          photoVerified: payload.photoVerified,
          gpsVerified: payload.gpsVerified,
          source: payload.photoVerified ? 'photo_ocr' : 'community',
        };
      }
      return {
        ...s,
        prices: nextPrices,
      };
    });

    setFuelType(payload.primaryFuelType);
    setSelectedStationId(payload.stationId);
    if (targetStation) {
      setFocusTarget({
        lat: targetStation.lat,
        lng: targetStation.lng,
        zoom: 16.4,
        preserveCloserZoom: true,
        ts: Date.now(),
      });
    }

    // Award XP, check 2x Stale Bounty, New Town, Station Crown, Quests, League & 4-Star Badges!
    const primaryUpd = payload.updates[0];
    const xpOutcome = awardPriceReportXp({
      station: targetStation,
      gradesCount: payload.updates.length,
      reportedPriceEur: primaryUpd?.price,
      localMedianEur: radarAnalysis.localMedianNow,
      photoVerified: payload.photoVerified,
      gpsVerified: payload.gpsVerified,
      previousUpdatedAtIso: prevUpdatedAt,
      currentStats: driverStats,
      lang,
    });
    commitDriverStats(xpOutcome.nextStats);

    const isMajorEvent = Boolean(
      xpOutcome.promotedTier ||
        xpOutcome.leveledUp ||
        xpOutcome.claimedMayorStation ||
        xpOutcome.newTownUnlocked ||
        xpOutcome.completedQuests.length > 0
    );
    playCelebrationFeedback(isMajorEvent ? 'major' : 'xp', soundEnabled);

    const single = payload.updates[0];
    const fmt = formatPriceNum(single.price, lang);
    const stationLabel = targetStation ? getCleanStationTitle(targetStation) : '';
    setCelebration({
      id: Date.now(),
      xpGained: xpOutcome.totalXp,
      title: xpOutcome.claimedMayorStation
        ? lang === 'fi'
          ? 'Olet nyt aseman kuningas!'
          : 'King of the Pump claimed!'
        : xpOutcome.promotedLabel
        ? lang === 'fi'
          ? `Ylennys: ${xpOutcome.promotedLabel}!`
          : `Promoted to ${xpOutcome.promotedLabel}!`
        : xpOutcome.isStaleBounty
        ? lang === 'fi'
          ? '2× Palkkioasema päivitetty!'
          : '2× Stale Bounty claimed!'
        : lang === 'fi'
        ? 'Kiitos päivityksestä!'
        : 'Price published — nice work!',
      subtitle:
        payload.updates.length > 1
          ? lang === 'fi'
            ? `${stationLabel} · ${payload.updates.length} polttoainehintaa`
            : `${stationLabel} · ${payload.updates.length} fuel grades updated`
          : `${stationLabel} · ${FUEL_LABELS[single.fuelType].short} ${fmt} €/L`,
      reasons: xpOutcome.reasons,
      leveledUp: xpOutcome.leveledUp,
      newLevel: xpOutcome.newLevel,
      promotedTier: xpOutcome.promotedTier,
      promotedLabel: xpOutcome.promotedLabel,
      newTownUnlocked: xpOutcome.newTownUnlocked,
      claimedMayorStation: xpOutcome.claimedMayorStation,
      completedQuests: xpOutcome.completedQuests,
      unlockedBadges: xpOutcome.newlyUnlockedBadges,
      isBounty: xpOutcome.isStaleBounty,
    });
  };

  const handleRequestBrowserNotifications = async () => {
    if (!('Notification' in window)) {
      showToast(
        lang === 'fi'
          ? 'Selainilmoitukset eivät ole tuettuja tässä selaimessa.'
          : 'Browser notifications are not supported here.'
      );
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setAlertSettings((prev) => ({ ...prev, browserNotificationsEnabled: true }));
      showToast(lang === 'fi' ? 'Push-hälytykset käytössä' : 'Push alerts enabled');
    } else {
      showToast(
        lang === 'fi' ? 'Ilmoituslupa evättiin selaimessa.' : 'Notification permission declined.'
      );
    }
  };

  const handleResetPreferences = () => {
    setStationOverrides({});
    setExtraOsmStations([]);
    setCars(DEFAULT_CARS);
    setActiveCarId(DEFAULT_CARS[0].id);
    setFuelType(DEFAULT_CARS[0].fuelType);
    setWallet(DEFAULT_LOYALTY_WALLET);
    setAlertSettings(DEFAULT_ALERT_SETTINGS);
    setActiveRoute(null);
    setAlertBanner(null);
    setSelectedStationId(null);
    setMapLayerMode('standard');
    setEasyRead(false);
    setHideSuspectedTrolls(false);
    setExperienceMode('simple');
    setPureWalletMath(true);
    setFillScale('full');
    setFavoriteStationIds([]);
    setFillUpLogs([]);
    if (!account) {
      setStoredDriverStats(DEFAULT_DRIVER_STATS);
    }
    setReporterStrikes({});
    setHasExplicitLang(false);
    const detectedLang = detectBrowserLanguage();
    setLangState(detectedLang);
    try {
      localStorage.removeItem(STORAGE_KEYS.lang);
    } catch {
      // ignore
    }
    applyTheme('system');
    showToast(detectedLang === 'fi' ? 'Asetukset palautettu' : 'Preferences reset');
  };

  const navItems: Array<{ id: ActiveTab; label: string; Icon: PhosphorIcon; dot?: boolean }> = [
    { id: 'map', label: t.navExplore, Icon: GasPump },
    { id: 'route', label: t.navRoute, Icon: RoadHorizon, dot: Boolean(activeRoute) },
    { id: 'radar', label: t.navRadar, Icon: Gauge, dot: radarAnalysis.verdict === 'fill_now' },
    { id: 'ranks', label: t.navRanks, Icon: Trophy },
    { id: 'discounts', label: t.navDiscounts, Icon: SealPercent },
    { id: 'garage', label: t.navGarage, Icon: CarProfileIcon },
  ];

  const mobileNavItems = navItems.filter((n) => n.id !== 'ranks');

  const favoriteEvaluated = useMemo(
    () =>
      favoriteStationIds
        .map((id) => allEvaluated.find((e) => e.station.id === id))
        .filter((e): e is EvaluatedStation => Boolean(e)),
    [favoriteStationIds, allEvaluated]
  );

  const bestStation = evaluatedStations.find((e) => e.isBestDeal) ?? null;
  const beatenCheaper = useMemo(
    () => (bestStation ? findBeatenCheaperSign(bestStation, allEvaluated) : null),
    [bestStation, allEvaluated]
  );
  const simpleRunnerUps = useMemo(
    () =>
      bestStation
        ? evaluatedStations
            .filter(
              (s) =>
                s.hasPrice &&
                s.station.id !== bestStation.station.id &&
                s.antiTroll.status !== 'suspected_troll'
            )
            .slice(0, 2)
        : [],
    [bestStation, evaluatedStations]
  );
  const nearestStationsPreview = useMemo(
    () => [...evaluatedStations].sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 5),
    [evaluatedStations]
  );
  const showTopPickHero =
    activeTab === 'map' && !activeRoute && !isSearching && Boolean(bestStation);
  const exploreListItems =
    showTopPickHero && exploreSort === 'best' && bestStation
      ? exploreStations.filter((s) => s.station.id !== bestStation.station.id)
      : exploreStations;

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Classic, Calm Top Header — 3 airy balanced zones */}
      <header className="shrink-0 z-30 relative flex items-center justify-between gap-4 px-4 sm:px-5 h-[60px] bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
        {/* Left: Quiet Brand Identity + Subtle Location */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <BensaTutkaLogo size={24} />
            <span className="font-semibold text-[15px] tracking-[-0.015em] text-[var(--text-primary)]">
              BensaTutka
            </span>
          </div>

          <span
            aria-hidden="true"
            className="hidden sm:block w-px h-4 bg-[var(--border-subtle)]"
          />

          <button
            type="button"
            onClick={handleRequestGps}
            className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2 -ml-1.5 rounded-md text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer max-w-[200px]"
            title={
              locationMode === 'gps'
                ? 'Live GPS active — click to refresh'
                : 'Click to detect your live GPS location'
            }
          >
            {locationMode === 'locating' ? (
              <Loader2 className="w-3.5 h-3.5 text-[var(--text-muted)] animate-spin shrink-0" />
            ) : (
              <LocateFixed
                className={`w-3.5 h-3.5 shrink-0 ${
                  locationMode === 'gps' ? 'text-[var(--signal-best)]' : 'text-[var(--text-muted)]'
                }`}
              />
            )}
            <span className="truncate">{locationLabel}</span>
          </button>
        </div>

        {/* Center: Classic Borderless Fuel Grade Tabs with Crisp Underline */}
        <div
          role="group"
          aria-label="Fuel grade"
          className="hidden md:flex items-center gap-1 h-full"
        >
          {(Object.keys(FUEL_LABELS) as FuelType[]).map((f) => {
            const active = fuelType === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFuelType(f)}
                aria-pressed={active}
                className={`relative h-full px-3.5 inline-flex items-center text-[13px] transition-colors cursor-pointer ${
                  active
                    ? 'font-semibold text-[var(--text-primary)]'
                    : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span>{FUEL_LABELS[f].short}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[var(--accent-primary)]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Quiet Car Label · Driver Rank Pill · Report Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('garage')}
            className="hidden xl:inline-flex items-center gap-2 px-2.5 h-9 rounded-lg text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title={lang === 'fi' ? 'Vaihda auto Autotallissa' : 'Switch vehicle in Garage'}
          >
            <Car className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>
              {activeCar.make} {activeCar.model}
            </span>
          </button>

          {/* Signed-in Driver Rank Pill OR Clean Sign In Action */}
          {account ? (
            <button
              type="button"
              onClick={() => {
                setActiveTab('ranks');
                setPanelCollapsed(false);
              }}
              title={
                lang === 'fi'
                  ? `${driverProgress.fullTierLabelFi} · ${driverProgress.xp} XP — avaa viikkolista & merkit`
                  : `${driverProgress.fullTierLabelEn} · ${driverProgress.xp} XP — open leaderboard & badges`
              }
              className={`inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                activeTab === 'ranks'
                  ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/50 text-[var(--text-primary)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-primary)]'
              }`}
            >
              {account.avatarDataUrl ? (
                <DriverAvatar
                  handle={account.handle}
                  avatarDataUrl={account.avatarDataUrl}
                  tier={driverProgress.tier.id}
                  size="xs"
                />
              ) : (
                <RankCrest tier={driverProgress.tier.id} size={20} />
              )}
              <span className="font-telemetry">LVL {driverProgress.level}</span>
              <span className="hidden sm:inline font-telemetry text-[11px] text-[var(--text-muted)] font-semibold">
                {driverProgress.xp} XP
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPendingReportStationId(undefined);
                setAuthDialogReason('general');
                setAuthDialogOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-xs font-semibold border transition-colors cursor-pointer bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-primary)]"
            >
              <SignInIcon size={15} weight="bold" className="text-[var(--accent-primary)]" />
              <span>{lang === 'fi' ? 'Kirjaudu' : 'Sign in'}</span>
            </button>
          )}

          {/* Mobile-only Settings shortcut (desktop uses bottom-left rail Settings) */}
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-label={t.navSettings}
            className={`md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg transition-colors cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            <GearSix size={20} weight={activeTab === 'settings' ? 'duotone' : 'regular'} />
          </button>

          <button
            type="button"
            onClick={() => openReportFlow(selectedStationId)}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-[13px] font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            <span className="hidden sm:inline">{t.reportPrice}</span>
          </button>
        </div>
      </header>

      {/* Live Price-Hike Early-Warning Banner */}
      {alertBanner && (
        <div
          role="alert"
          className="shrink-0 z-20 flex items-center justify-between gap-3 px-4 py-2.5 bg-[#B91C1C] text-white text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Flame className="w-4 h-4 shrink-0" />
            <div className="min-w-0 truncate">
              <strong className="font-bold mr-1.5">{alertBanner.title}:</strong>
              <span className="opacity-95">{alertBanner.message}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {alertBanner.stationId && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('map');
                  handleSelectStation(alertBanner.stationId!);
                }}
                className="px-2.5 py-1 rounded-md bg-white text-[#991B1B] font-semibold hover:brightness-95 cursor-pointer"
              >
                {lang === 'fi' ? 'Avaa asema' : 'Open holdout'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setAlertBanner(null)}
              aria-label="Dismiss alert"
              className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Responsive Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Desktop Left Navigation Rail — Premium Phosphor Duotone Cockpit Rail */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex flex-col items-center justify-between w-[88px] shrink-0 py-4 px-2 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)]"
        >
          <div className="flex flex-col items-center gap-1.5 w-full">
            {navItems.map(({ id, label, Icon, dot }) => {
              const isActive = activeTab === id && !panelCollapsed;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleRailTabClick(id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={
                    activeTab === id
                      ? panelCollapsed
                        ? t.expandPanel
                        : t.collapsePanel
                      : label
                  }
                  className={`group relative flex flex-col items-center justify-center gap-1.5 w-full py-2.5 px-1 rounded-xl text-[11px] tracking-[0.01em] border transition-all duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-sm)]'
                      : 'border-transparent text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <Icon
                    size={22}
                    weight={isActive ? 'duotone' : 'regular'}
                    className={`transition-colors ${
                      isActive
                        ? 'text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
                    }`}
                  />
                  <span className="leading-[1.35] truncate max-w-full">{label}</span>
                  {dot && (
                    <span
                      aria-hidden="true"
                      className="absolute top-2 right-2.5 w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Quiet balanced footer — Dedicated Settings & Driver Account */}
          <div className="w-full pt-3 border-t border-[var(--border-subtle)] flex flex-col items-center">
            <button
              type="button"
              onClick={() => handleRailTabClick('settings')}
              aria-current={activeTab === 'settings' && !panelCollapsed ? 'page' : undefined}
              className={`group relative flex flex-col items-center justify-center gap-1.5 w-full py-2.5 px-1 rounded-xl text-[11px] tracking-[0.01em] border transition-all duration-150 cursor-pointer ${
                activeTab === 'settings' && !panelCollapsed
                  ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-sm)]'
                  : 'border-transparent text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <GearSix
                size={22}
                weight={activeTab === 'settings' && !panelCollapsed ? 'duotone' : 'regular'}
                className={
                  activeTab === 'settings' && !panelCollapsed
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] transition-colors'
                }
              />
              <span className="leading-[1.35] truncate max-w-full">{t.navSettings}</span>
              {account && (
                <span
                  aria-label="Signed in"
                  className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[var(--signal-best)]"
                />
              )}
            </button>
          </div>
        </nav>

        {/* Left Flush Surface Panel (smoothly collapsible on desktop for full-screen map) */}
        <main
          className={`${
            mobileShowMap && (activeTab === 'map' || activeTab === 'route')
              ? 'hidden'
              : 'flex'
          } ${
            panelCollapsed ? 'md:hidden' : 'md:flex'
          } flex-col w-full md:w-[396px] lg:w-[416px] shrink-0 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] min-h-0 overflow-hidden`}
        >
          {/* Mobile Live Location & Fuel Strip */}
          <div className="flex md:hidden items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)] shrink-0">
            <button
              type="button"
              onClick={handleRequestGps}
              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold max-w-[160px] cursor-pointer"
            >
              {locationMode === 'locating' ? (
                <Loader2 className="w-3.5 h-3.5 text-[var(--accent-primary)] animate-spin shrink-0" />
              ) : (
                <LocateFixed
                  className={`w-3.5 h-3.5 shrink-0 ${
                    locationMode === 'gps'
                      ? 'text-[var(--signal-best)]'
                      : 'text-[var(--accent-primary)]'
                  }`}
                />
              )}
              <span className="truncate">{locationLabel}</span>
            </button>

            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)]">
              {(Object.keys(FUEL_LABELS) as FuelType[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFuelType(f)}
                  className={`px-2 h-7 rounded-md text-[11px] font-semibold cursor-pointer ${
                    fuelType === f
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {FUEL_LABELS[f].short}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {activeTab === 'map' && (
              <>
                {/* Top Explore Mode Bar: Simple ("Just take me there") vs Pro ("Nerd telemetry") + Pure € / + Time */}
                {!activeRoute && (
                  <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
                    <div
                      role="group"
                      aria-label={lang === 'fi' ? 'Näkymätila' : 'View mode'}
                      className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
                    >
                      <button
                        type="button"
                        onClick={() => setExperienceMode('simple')}
                        aria-pressed={experienceMode === 'simple'}
                        className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          experienceMode === 'simple'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                            : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Lightning
                          size={13}
                          weight={experienceMode === 'simple' ? 'duotone' : 'regular'}
                          className={
                            experienceMode === 'simple' ? 'text-[var(--accent-primary)]' : ''
                          }
                        />
                        <span>{lang === 'fi' ? 'Helppo' : 'Simple'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExperienceMode('pro')}
                        aria-pressed={experienceMode === 'pro'}
                        className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          experienceMode === 'pro'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]'
                            : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <PhosphorSliders
                          size={13}
                          weight={experienceMode === 'pro' ? 'duotone' : 'regular'}
                          className={
                            experienceMode === 'pro' ? 'text-[var(--accent-primary)]' : ''
                          }
                        />
                        <span>{lang === 'fi' ? 'Tarkka' : 'Pro'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setFillScale((s) => (s === 'full' ? 'half' : 'full'))}
                        title={
                          lang === 'fi'
                            ? 'Vaihda täyden ja puolikkaan tankin välillä (vaikuttaa kiertotien kannattavuuteen)'
                            : 'Toggle full vs half tank (recalculates whether driving further is worth it)'
                        }
                        className={`inline-flex items-center gap-1 px-2 h-7 rounded-lg text-[11px] font-telemetry font-semibold border transition-colors cursor-pointer ${
                          fillScale === 'half'
                            ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/40 text-[var(--accent-primary)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>
                          {fillScale === 'full'
                            ? lang === 'fi'
                              ? `Täysi (${effectiveCar.typicalFillLiters}L)`
                              : `Full (${effectiveCar.typicalFillLiters}L)`
                            : lang === 'fi'
                            ? `Puoli (${effectiveCar.typicalFillLiters}L)`
                            : `Half (${effectiveCar.typicalFillLiters}L)`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPureWalletMath((v) => !v)}
                        title={
                          lang === 'fi'
                            ? 'Pelkkä € laskee tankkauksen + edestakaisen ajon bensan. + Aika lisää myös ajoajan arvon Autotallista.'
                            : 'Pure € counts fuel bill + gas burned driving there & back. + Time also adds your drive-time rate from Garage.'
                        }
                        className={`inline-flex items-center gap-1 px-2 h-7 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                          pureWalletMath
                            ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            : 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/40 text-[var(--accent-primary)]'
                        }`}
                      >
                        {pureWalletMath ? (
                          <CurrencyEur size={12} weight="bold" />
                        ) : (
                          <Clock size={12} weight="bold" />
                        )}
                        <span>
                          {pureWalletMath
                            ? lang === 'fi'
                              ? 'Pelkkä €'
                              : 'Pure €'
                            : lang === 'fi'
                            ? '+ Aika'
                            : '+ Time'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Starred Favorite Stations Quick Strip */}
                {!activeRoute && favoriteEvaluated.length > 0 && (
                  <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <Star size={12} weight="fill" className="text-amber-400" />
                      <span>{lang === 'fi' ? 'Suosikkiasemat' : 'Favorite stations'}</span>
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                      {favoriteEvaluated.map((fav) => (
                        <button
                          key={fav.station.id}
                          type="button"
                          onClick={() => handleSelectStation(fav.station.id)}
                          className="inline-flex items-center gap-2 px-2.5 h-8 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] shrink-0 cursor-pointer transition-colors"
                        >
                          <ChainBadge brand={fav.station.brand} size="sm" />
                          <span className="text-xs font-semibold text-[var(--text-primary)] max-w-[115px] truncate">
                            {getCleanStationTitle(fav.station)}
                          </span>
                          <span className="font-telemetry text-xs font-bold text-[var(--signal-best)]">
                            {fav.hasPrice ? `${formatPriceNum(fav.effectivePrice, lang)} €` : '—'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* SIMPLE MODE: Zero-scroll apartment winner + 2 runner-ups, OR clean nearest real stations awaiting first price */}
                {experienceMode === 'simple' && !activeRoute && bestStation ? (
                  <div>
                    <TopPickHero
                      item={bestStation}
                      car={effectiveCar}
                      radar={radarAnalysis}
                      beatenCheaper={beatenCheaper}
                      mode="simple"
                      navApp={navApp}
                      isFavorite={favoriteStationIds.includes(bestStation.station.id)}
                      onToggleFavorite={() => handleToggleFavorite(bestStation.station.id)}
                      onShareDeal={() => void handleShareDeal(bestStation)}
                      onOpenDetails={() => handleSelectStation(bestStation.station.id)}
                      lang={lang}
                      t={t}
                    />

                    {simpleRunnerUps.length > 0 && (
                      <section className="px-4 py-4 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text-secondary)]">
                            {lang === 'fi'
                              ? 'Muut hyvät vaihtoehdot lähellä'
                              : 'Next best options nearby'}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {lang === 'fi' ? 'Ero #1:een' : 'vs #1'}
                          </span>
                        </div>

                        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 overflow-hidden">
                          {simpleRunnerUps.map((item, idx) => {
                            const extraEur = Math.max(
                              0,
                              item.trueTotalCostEur - bestStation.trueTotalCostEur
                            );
                            const mins = estimateOneWayMinutes(item.distanceKm);
                            return (
                              <button
                                key={item.station.id}
                                type="button"
                                onClick={() => handleSelectStation(item.station.id)}
                                onMouseEnter={() => setHoveredStationId(item.station.id)}
                                onMouseLeave={() => setHoveredStationId(null)}
                                className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer text-left"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="font-telemetry text-xs font-bold text-[var(--text-muted)] w-4 shrink-0">
                                    #{idx + 2}
                                  </span>
                                  <ChainBadge brand={item.station.brand} size="sm" />
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                                      {getCleanStationTitle(item.station)}
                                    </div>
                                    <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 flex-wrap">
                                      <span>
                                        {t.minDrive(mins)} · {formatKm(item.distanceKm, lang)}
                                      </span>
                                      {item.priceEntry && (() => {
                                        const f = getPriceFreshness(item.priceEntry.updatedAt, lang);
                                        return (
                                          <span
                                            className={
                                              f.tier === 'stale'
                                                ? 'text-[var(--signal-warn)] font-semibold'
                                                : 'text-[var(--text-muted)]'
                                            }
                                          >
                                            · {f.relative}
                                            {f.tier === 'stale'
                                              ? lang === 'fi'
                                                ? ' (vanha?)'
                                                : ' (old?)'
                                              : ''}
                                          </span>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] whitespace-nowrap">
                                    {formatPriceNum(item.effectivePrice, lang)} €
                                  </div>
                                  <div className="font-telemetry text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                                    {extraEur >= 0.05
                                      ? `+${formatEur(extraEur, lang)}`
                                      : lang === 'fi'
                                      ? 'Sama hinta'
                                      : 'Same cost'}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => setExperienceMode('pro')}
                          className="w-full inline-flex items-center justify-center gap-2 h-10 rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                        >
                          <PhosphorSliders size={14} weight="regular" />
                          <span>
                            {lang === 'fi'
                              ? `Selaa ja suodata kaikkia asemia (${nearbyCount} lähellä)`
                              : `Browse & filter all stations (${nearbyCount} nearby)`}
                          </span>
                        </button>
                      </section>
                    )}
                  </div>
                ) : experienceMode === 'simple' && !activeRoute && !bestStation ? (
                  <div>
                    <section className="px-4 py-5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 space-y-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--accent-primary)]">
                          {lang === 'fi'
                            ? `${FUEL_LABELS[fuelType].short} · ${locationLabel}`
                            : `${FUEL_LABELS[fuelType].short} · ${locationLabel}`}
                        </div>
                        <h2 className="text-[18px] font-bold tracking-tight text-[var(--text-primary)] mt-1 leading-snug">
                          {lang === 'fi'
                            ? 'Ei vielä ilmoitettuja live-hintoja lähelläsi'
                            : 'No live prices reported nearby yet'}
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          {lang === 'fi'
                            ? 'Kaikki 1 495 Suomen asemaa ovat kartalla. Ilmoita lähimmän aseman tolppahinta, niin todelliset ajokululaskelmat ja #1-suositus käynnistyvät heti.'
                            : 'All 1,495 active Finnish stations are on the map. Report a nearby pump sign to unlock live rankings and real detour savings.'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openReportFlow(nearestStationsPreview[0]?.station.id ?? null)}
                        className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>
                          {lang === 'fi'
                            ? 'Ilmoita lähimmän aseman hinta (+53 XP)'
                            : 'Report nearest pump price (+53 XP)'}
                        </span>
                      </button>
                    </section>

                    {nearestStationsPreview.length > 0 && (
                      <section className="px-4 py-4 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text-secondary)]">
                            {lang === 'fi' ? 'Lähimmät asemat' : 'Nearest stations'}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {lang === 'fi' ? 'Napauta avataksesi' : 'Tap to inspect'}
                          </span>
                        </div>

                        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 overflow-hidden">
                          {nearestStationsPreview.map((item) => {
                            const mins = estimateOneWayMinutes(item.distanceKm);
                            return (
                              <button
                                key={item.station.id}
                                type="button"
                                onClick={() => handleSelectStation(item.station.id)}
                                onMouseEnter={() => setHoveredStationId(item.station.id)}
                                onMouseLeave={() => setHoveredStationId(null)}
                                className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer text-left"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <ChainBadge brand={item.station.brand} size="sm" />
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                                      {getCleanStationTitle(item.station)}
                                    </div>
                                    <div className="text-[11px] text-[var(--text-secondary)]">
                                      {t.minDrive(mins)} · {formatKm(item.distanceKm, lang)}
                                    </div>
                                  </div>
                                </div>
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                                  {lang === 'fi' ? 'Ilmoita' : 'Report'}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => setExperienceMode('pro')}
                          className="w-full inline-flex items-center justify-center gap-2 h-10 rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                        >
                          <PhosphorSliders size={14} weight="regular" />
                          <span>
                            {lang === 'fi'
                              ? `Selaa ja suodata kaikkia asemia (${nearbyCount} lähellä)`
                              : `Browse & filter all stations (${nearbyCount} nearby)`}
                          </span>
                        </button>
                      </section>
                    )}
                  </div>
                ) : (
                  <>
                    {/* PRO MODE: Compact Hero Top Pick with Winner Proof + Full Searchable Telemetry List */}
                    {showTopPickHero && bestStation && (
                      <TopPickHero
                        item={bestStation}
                        car={effectiveCar}
                        radar={radarAnalysis}
                        beatenCheaper={beatenCheaper}
                        mode="pro"
                        navApp={navApp}
                        isFavorite={favoriteStationIds.includes(bestStation.station.id)}
                        onToggleFavorite={() => handleToggleFavorite(bestStation.station.id)}
                        onShareDeal={() => void handleShareDeal(bestStation)}
                        onOpenDetails={() => handleSelectStation(bestStation.station.id)}
                        lang={lang}
                        t={t}
                      />
                    )}

                {/* Sticky Search + Plain 1-Tap Sort Tabs + Filters */}
                <search className="sticky top-0 z-10 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md space-y-2.5">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <label htmlFor="station-search" className="visually-hidden">
                        {t.searchPlaceholder}
                      </label>
                      <input
                        id="station-search"
                        type="search"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder={t.searchPlaceholder}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm placeholder:text-[var(--text-muted)]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowFilters((v) => !v)}
                      aria-expanded={showFilters}
                      className={`inline-flex items-center gap-1.5 px-3.5 h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        showFilters || selectedBrands.length > 0 || requiredPerks.length > 0 || hideSuspectedTrolls
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{t.filter}</span>
                      {selectedBrands.length + requiredPerks.length > 0 && (
                        <span className="font-telemetry">
                          ({selectedBrands.length + requiredPerks.length})
                        </span>
                      )}
                    </button>
                  </div>

                  {/* 3 Big Plain-Language Sort Pills: Best deal | Closest | Cheapest */}
                  {!activeRoute && (
                    <div
                      role="group"
                      aria-label="Sort stations"
                      className="grid grid-cols-3 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
                    >
                      {(
                        [
                          { id: 'best', label: t.sortBest },
                          { id: 'closest', label: t.sortClosest },
                          { id: 'cheapest', label: t.sortCheapest },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setExploreSort(opt.id)}
                          aria-pressed={exploreSort === opt.id}
                          className={`h-9 rounded-[9px] text-[13px] font-bold transition-colors cursor-pointer ${
                            exploreSort === opt.id
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {showFilters && (
                    <div className="pt-2 space-y-3 border-t border-[var(--border-subtle)]">
                      <div>
                        <div className="text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                          {t.chainsInFinland}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {ACTIVE_BRANDS.map((brand) => {
                            const active = selectedBrands.includes(brand);
                            return (
                              <button
                                key={brand}
                                type="button"
                                onClick={() => handleToggleBrand(brand)}
                                aria-pressed={active}
                                className={`px-3 h-8 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border-[var(--btn-primary-bg)]'
                                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {brand}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                          {t.stationPerks}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(Object.keys(PERK_META) as StationPerk[]).map((perk) => {
                            const active = requiredPerks.includes(perk);
                            const matchCount = perkMatchCounts[perk];
                            return (
                              <button
                                key={perk}
                                type="button"
                                onClick={() => handleTogglePerk(perk)}
                                aria-pressed={active}
                                className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border-[var(--btn-primary-bg)]'
                                    : matchCount === 0
                                    ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)] opacity-55'
                                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                <span>{t.perkLabels[perk]}</span>
                                <span
                                  className={`font-telemetry text-[11px] ${
                                    active ? 'opacity-80' : 'text-[var(--text-muted)]'
                                  }`}
                                >
                                  {matchCount}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <label className="flex items-center justify-between text-xs cursor-pointer">
                        <span className="text-[var(--text-secondary)] font-medium">
                          {t.hideTrolls(trollCount)}
                        </span>
                        <ToggleSwitch
                          checked={hideSuspectedTrolls}
                          onChange={setHideSuspectedTrolls}
                        />
                      </label>
                    </div>
                  )}

                  {/* Simple Human Count Line (never overwhelming "1507 stations"!) */}
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span className="truncate font-medium">
                      {activeRoute
                        ? `${activeRoute.from.name} → ${activeRoute.to.name}`
                        : isSearching || selectedBrands.length > 0 || requiredPerks.length > 0
                        ? t.matchingStations(exploreStations.length)
                        : t.nearbyStations(nearbyCount)}
                    </span>
                    {activeRoute && (
                      <button
                        type="button"
                        onClick={() => setActiveRoute(null)}
                        className="font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer shrink-0 ml-2"
                      >
                        {t.clearRoute}
                      </button>
                    )}
                  </div>
                </search>

                {/* Hairline-Separated Station List */}
                {exploreListItems.length > 0 ? (
                  <div>
                    {exploreListItems.slice(0, visibleLimit).map((item) => (
                      <StationCard
                        key={item.station.id}
                        item={item}
                        isSelected={selectedStationId === item.station.id}
                        isFavorite={favoriteStationIds.includes(item.station.id)}
                        onSelect={() => handleSelectStation(item.station.id)}
                        onHoverChange={setHoveredStationId}
                        routeMode={Boolean(activeRoute)}
                        proMode={!activeRoute && experienceMode === 'pro'}
                        hideSuspiciousPrices={hideSuspectedTrolls}
                        navApp={navApp}
                        lang={lang}
                        t={t}
                      />
                    ))}

                    {exploreListItems.length > visibleLimit && (
                      <div className="p-4">
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((n) => n + 40)}
                          className="w-full h-11 rounded-xl text-sm font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                        >
                          {t.showMore(
                            Math.min(visibleLimit, exploreListItems.length),
                            exploreListItems.length
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="px-6 py-10 text-center space-y-2">
                    <AlertTriangle className="w-5 h-5 mx-auto text-[var(--signal-warn)]" />
                    <p className="text-sm font-bold">{t.noMatchesTitle}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{t.noMatchesHint}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedBrands([]);
                        setRequiredPerks([]);
                        setHideSuspectedTrolls(false);
                        setActiveRoute(null);
                      }}
                      className="mt-2 px-4 h-10 rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] cursor-pointer"
                    >
                      {t.clearFilters}
                    </button>
                  </div>
                )}
                  </>
                )}
              </>
            )}

            {activeTab === 'route' && (
              <div>
                <RouteFinderBar
                  activeRoute={activeRoute}
                  stationCount={activeRoute ? routeDisplayStations.length : 0}
                  totalCorridorCount={activeRoute ? routeCorridorEvaluated.length : 0}
                  isLoadingRoute={isLoadingRoute}
                  currentLocationHub={currentLocationHub}
                  recentRoutes={recentRoutes}
                  routeSegment={routeSegment}
                  routeSort={routeSort}
                  routeRangeKm={routeRangeKm}
                  routePerks={routePerks}
                  lang={lang}
                  t={t}
                  onBuildRoute={handleBuildRoute}
                  onUpdateMaxDetour={handleUpdateMaxDetour}
                  onClearRoute={() => {
                    setActiveRoute(null);
                    setRouteSegment('any');
                    setRouteRangeKm(null);
                    setRoutePerks([]);
                    showToast(lang === 'fi' ? 'Reitti tyhjennetty' : 'Cleared route');
                  }}
                  onRemoveRecentRoute={(id) =>
                    setRecentRoutes((prev) => prev.filter((r) => r.id !== id))
                  }
                  onChangeRouteSegment={setRouteSegment}
                  onChangeRouteSort={setRouteSort}
                  onChangeRouteRangeKm={setRouteRangeKm}
                  onToggleRoutePerk={handleToggleRoutePerk}
                />

                {activeRoute && routeDisplayStations.length > 0 && (
                  <div>
                    {routeDisplayStations.slice(0, visibleLimit).map((item) => (
                      <StationCard
                        key={item.station.id}
                        item={item}
                        isSelected={selectedStationId === item.station.id}
                        onSelect={() => handleSelectStation(item.station.id)}
                        onHoverChange={setHoveredStationId}
                        routeMode
                        showInlineNav={item.isBestDeal}
                        navApp={navApp}
                        lang={lang}
                        t={t}
                      />
                    ))}
                    {routeDisplayStations.length > visibleLimit && (
                      <div className="p-4">
                        <button
                          type="button"
                          onClick={() => setVisibleLimit((n) => n + 40)}
                          className="w-full h-10 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                        >
                          {t.showMore(visibleLimit, routeDisplayStations.length)}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeRoute && routeDisplayStations.length === 0 && (
                  <div className="px-6 py-10 text-center space-y-2">
                    <AlertTriangle className="w-5 h-5 mx-auto text-[var(--signal-warn)]" />
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {t.routeNoStopsInWindow}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRouteSegment('any');
                        setRouteRangeKm(null);
                        setRoutePerks([]);
                      }}
                      className="mt-2 px-4 h-9 rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] cursor-pointer"
                    >
                      {t.routeResetWindow}
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'radar' && (
              <RadarView
                fuelType={fuelType}
                car={activeCar}
                radar={radarAnalysis}
                history={liveCycleHistory}
                nearbyEvaluated={allEvaluated}
                alertSettings={alertSettings}
                lang={lang}
                onUpdateAlertSettings={setAlertSettings}
                onSelectStation={(id) => {
                  setActiveTab('map');
                  handleSelectStation(id);
                }}
                onRequestBrowserNotifications={handleRequestBrowserNotifications}
              />
            )}

            {activeTab === 'ranks' && (
              <CommunityView
                account={account}
                driverStats={driverStats}
                userStanding={currentUserStanding}
                allStations={stations}
                locationLabel={locationLabel}
                nearbyEvaluated={allEvaluated}
                liveLeaderboardDrivers={liveLeaderboardDrivers}
                liveMayors={liveMayors}
                soundEnabled={soundEnabled}
                onToggleSound={() => setSoundEnabled((v) => !v)}
                lang={lang}
                onUploadAvatar={(url) => void handleUploadAvatar(url)}
                onOpenReportForStation={(id) => openReportFlow(id)}
                onOpenSettings={() => {
                  if (!account) {
                    setPendingReportStationId(undefined);
                    setAuthDialogReason('general');
                    setAuthDialogOpen(true);
                  } else {
                    setActiveTab('settings');
                  }
                }}
              />
            )}

            {activeTab === 'discounts' && (
              <DiscountsView
                wallet={wallet}
                car={activeCar}
                localMedianPump={radarAnalysis.localMedianNow}
                nearbyEvaluated={allEvaluated}
                lang={lang}
                onChangeWallet={setWallet}
                onSelectStation={(id) => {
                  setActiveTab('map');
                  handleSelectStation(id);
                }}
              />
            )}

            {activeTab === 'garage' && (
              <GarageView
                cars={cars}
                activeCarId={activeCar.id}
                localMedianPump={radarAnalysis.localMedianNow}
                fillUpLogs={fillUpLogs}
                lang={lang}
                onSelectCar={handleSelectCar}
                onUpdateCar={(updated) => {
                  setCars((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
                  if (updated.id === activeCar.id && updated.fuelType !== fuelType) {
                    setFuelType(updated.fuelType);
                  }
                }}
                onAddCar={(newCar) => {
                  setCars((prev) => [...prev, newCar]);
                  setActiveCarId(newCar.id);
                  setFuelType(newCar.fuelType);
                  showToast(
                    lang === 'fi'
                      ? `Lisätty: ${newCar.make} ${newCar.model}`
                      : `Added ${newCar.make} ${newCar.model}`
                  );
                }}
                onDeleteCar={(id) => {
                  setCars((prev) => {
                    const remaining = prev.filter((c) => c.id !== id);
                    if (activeCarId === id && remaining[0]) {
                      setActiveCarId(remaining[0].id);
                      setFuelType(remaining[0].fuelType);
                    }
                    return remaining;
                  });
                }}
                onAddFillUpLog={handleAddFillUpLog}
                onDeleteFillUpLog={(id) => {
                  setFillUpLogs((prev) => prev.filter((entry) => entry.id !== id));
                  if (supabaseUserId) {
                    void deleteFillUpFromSupabase(id);
                  }
                }}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                account={account}
                driverStats={driverStats}
                onUpdateHandle={(nextHandle) => {
                  setAccount((prev) => (prev ? { ...prev, handle: nextHandle } : prev));
                  if (supabaseUserId) {
                    void updateSupabaseHandle(supabaseUserId, nextHandle).then((res) => {
                      if (!res.ok) {
                        showToast(
                          lang === 'fi'
                            ? `Nimimerkki on jo käytössä (${res.error})`
                            : `Handle unavailable (${res.error})`
                        );
                      } else {
                        void fetchLiveLeaderboardProfiles(25).then(setLiveLeaderboardDrivers);
                      }
                    });
                  }
                  showToast(
                    lang === 'fi'
                      ? `Nimimerkki päivitetty: ${nextHandle}`
                      : `Driver handle updated to ${nextHandle}`
                  );
                }}
                onUpdateAvatar={(url) => void handleUploadAvatar(url)}
                onSignOut={() => {
                  void signOutFromSupabase();
                  setSupabaseUserId(null);
                  setAccount(null);
                  setStoredDriverStats(DEFAULT_DRIVER_STATS);
                  showToast(lang === 'fi' ? 'Kirjauduttu ulos' : 'Signed out');
                }}
                lang={lang}
                onChangeLang={setLang}
                easyRead={easyRead}
                onChangeEasyRead={setEasyRead}
                theme={theme}
                systemTheme={systemTheme}
                onChangeTheme={applyTheme}
                navApp={navApp}
                onChangeNavApp={setNavApp}
                mapLayerMode={mapLayerMode}
                onChangeMapLayerMode={setMapLayerMode}
                locationLabel={locationLabel}
                locationMode={locationMode}
                onRequestGps={handleRequestGps}
                hideSuspectedTrolls={hideSuspectedTrolls}
                trollCount={trollCount}
                onChangeHideSuspectedTrolls={setHideSuspectedTrolls}
                stationCount={stations.length}
                liveDbStatus={liveDbStatus}
                livePriceCount={livePriceCount}
                isCloudSignedIn={Boolean(supabaseUserId)}
                isSyncingOsm={isSyncingOsm}
                onRefreshStations={() =>
                  void handleSyncOsmArea(userLocation.lat, userLocation.lng)
                }
                onResetPreferences={handleResetPreferences}
              />
            )}
          </div>
        </main>

        {/* Full-Bleed MapLibre Vector Map */}
        <section
          aria-label="Interactive Finnish fuel price map"
          className={`${
            mobileShowMap && (activeTab === 'map' || activeTab === 'route')
              ? 'flex'
              : 'hidden md:flex'
          } flex-1 relative min-w-0`}
        >
          <FuelMap
            stations={mapDisplayStations}
            selectedStationId={selectedStationId}
            hoveredStationId={hoveredStationId}
            onSelectStation={handleSelectStation}
            userLocation={userLocation}
            focusTarget={focusTarget}
            activeRoute={activeRoute}
            resolvedTheme={resolvedTheme}
            mapLayerMode={mapLayerMode}
            onChangeMapLayerMode={setMapLayerMode}
            onRequestGps={handleRequestGps}
            onMapViewportMoved={setMapViewCenter}
            hideSuspiciousPrices={hideSuspectedTrolls}
          />

          {/* Google-Maps-Style Desktop Collapse / Expand Handle on the Panel Edge */}
          <button
            type="button"
            onClick={() => setPanelCollapsed((c) => !c)}
            aria-label={panelCollapsed ? t.expandPanel : t.collapsePanel}
            title={panelCollapsed ? t.expandPanel : t.collapsePanel}
            className="hidden md:inline-flex items-center justify-center absolute left-0 top-1/2 -translate-y-1/2 z-20 w-6 h-14 rounded-r-xl bg-[var(--bg-surface)]/95 hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-l-0 border-[var(--border-strong)] shadow-[var(--shadow-md)] transition-colors cursor-pointer"
          >
            {panelCollapsed ? (
              <CaretRight size={15} weight="bold" />
            ) : (
              <CaretLeft size={15} weight="bold" />
            )}
          </button>

          {/* Google-Maps-Style "Search this area" Pill — stays centered inside open map strip clear of map controls */}
          {showSearchThisArea && (
            <div
              className={`pointer-events-none absolute top-3.5 left-3 z-20 flex justify-center transition-[right] duration-200 ${
                selectedStation ? 'right-16 md:right-[448px]' : 'right-16'
              }`}
            >
              <button
                type="button"
                onClick={() => void handleSearchThisArea()}
                className="pointer-events-auto inline-flex items-center gap-2 px-4 h-9 rounded-full text-xs font-bold bg-[var(--bg-surface)]/95 hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] transition-colors cursor-pointer whitespace-nowrap max-w-full truncate"
              >
                <Search className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                <span className="truncate">{t.searchThisArea}</span>
              </button>
            </div>
          )}

          {/* Mobile-only Floating Best-Deal Pill (hidden on desktop since Top Pick is in the sidebar) */}
          {bestStation && !selectedStation && (
            <button
              type="button"
              onClick={() => handleSelectStation(bestStation.station.id)}
              className="md:hidden absolute left-3 bottom-4 z-10 flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)]/95 backdrop-blur-sm border border-[var(--border-strong)] shadow-[var(--shadow-lg)] transition cursor-pointer text-left max-w-[calc(100%-24px)]"
            >
              <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {activeRoute ? t.bestRoutePill : t.bestNetPill}
                </div>
                <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {bestStation.station.name} ·{' '}
                  <span className="font-telemetry text-[var(--accent-primary)]">
                    {formatPriceNum(bestStation.effectivePrice, lang)} €/L
                  </span>
                </div>
              </div>
            </button>
          )}
        </section>

        {/* Non-Modal Station Inspector Slide-Over */}
        {selectedStation && (
          <div className="absolute inset-0 md:inset-y-0 md:left-auto md:right-0 md:w-[380px] z-30 shadow-[var(--shadow-lg)] border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <StationDetailPanel
              item={selectedStation}
              car={effectiveCar}
              routeMode={Boolean(activeRoute)}
              navApp={navApp}
              isFavorite={favoriteStationIds.includes(selectedStation.station.id)}
              mayor={getStationMayor(
                selectedStation.station,
                driverStats,
                currentUserHandle,
                liveMayors[selectedStation.station.id]
              )}
              reporterStanding={
                selectedStation.priceEntry
                  ? getReporterStanding(
                      lookupReporterRecord(reporterStrikes, selectedStation.priceEntry.reporter),
                      lang
                    )
                  : undefined
              }
              lang={lang}
              t={t}
              onClose={() => setSelectedStationId(null)}
              onToggleFavorite={handleToggleFavorite}
              onShareDeal={(st) => void handleShareDeal(st)}
              onQuickLogFillUp={handleQuickLogFillUp}
              onSelectFuelType={setFuelType}
              onConfirmPrice={handleConfirmPrice}
              onFlagPrice={handleFlagPrice}
              onToggleStationPerk={handleToggleStationPerk}
              onOpenReport={(id) => openReportFlow(id)}
            />
          </div>
        )}

        {/* Mobile Floating Map / List Switcher */}
        {(activeTab === 'map' || activeTab === 'route') && !selectedStation && (
          <button
            type="button"
            onClick={() => setMobileShowMap((v) => !v)}
            className="md:hidden fixed bottom-[76px] left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 px-4 h-11 rounded-full text-xs font-semibold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] shadow-[var(--shadow-lg)] cursor-pointer"
          >
            {mobileShowMap ? (
              <>
                <List className="w-4 h-4" />
                <span>{t.mapToggleList(exploreListItems.length)}</span>
              </>
            ) : (
              <>
                <MapIcon className="w-4 h-4" />
                <span>{t.mapToggleMap}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Mobile Bottom Navigation — Phosphor Duotone */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden shrink-0 z-20 grid grid-cols-5 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)]"
      >
        {mobileNavItems.map(({ id, label, Icon, dot }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                setSelectedStationId(null);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[58px] text-[11px] transition-colors cursor-pointer ${
                isActive ? 'text-[var(--accent-primary)] font-semibold' : 'text-[var(--text-muted)] font-medium'
              }`}
            >
              <Icon size={21} weight={isActive ? 'duotone' : 'regular'} />
              <span className="leading-[1.35]">{label}</span>
              {dot && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 right-5 w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Native <dialog> Report Price & Pylon OCR Modal */}
      <ReportPriceDialog
        open={reportOpen}
        stations={stations}
        userLocation={activeOrigin}
        initialStationId={reportStationId}
        initialFuelType={fuelType}
        reporterStanding={currentUserStanding}
        isSignedIn={isVerifiedDriver}
        onRequireSignIn={() => {
          setReportOpen(false);
          setPendingReportStationId(reportStationId);
          setAuthDialogReason('report');
          setAuthDialogOpen(true);
        }}
        lang={lang}
        onClose={() => setReportOpen(false)}
        onSubmitReport={handleSubmitReport}
      />

      {/* Native <dialog> Sign In / Create Account / Email Verification Gate */}
      <AuthDialog
        open={authDialogOpen}
        reason={authDialogReason}
        lang={lang}
        onClose={() => setAuthDialogOpen(false)}
        onAuthenticated={() => {
          setAuthDialogOpen(false);
          void hydrateCloudUser().then(() => {
            if (pendingReportStationId !== undefined) {
              const target = pendingReportStationId;
              setPendingReportStationId(undefined);
              setReportStationId(target);
              setReportOpen(true);
            }
          });
        }}
        onPasswordUpdated={() => {
          setAuthDialogOpen(false);
          showToast(
            lang === 'fi' ? 'Salasana päivitetty!' : 'Password updated!'
          );
        }}
      />

      {/* XP & Confetti Celebration Overlay */}
      <ConfettiBurst
        event={celebration}
        lang={lang}
        onDismiss={() => setCelebration(null)}
      />

      {/* Live Status Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-xs font-semibold shadow-[var(--shadow-lg)] max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
