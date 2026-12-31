import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Car,
  Flame,
  Loader2,
  LocateFixed,
  Plus,
  Search,
  SlidersHorizontal,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  CaretLeft,
  CaretRight,
  CarProfile as CarProfileIcon,
  ChatCircleDots,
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
import { FINLAND_HUBS } from './data/finlandStations';
import { stationList } from './data/stationStore';
import {
  EXTRA_FUELS,
  fuelShortLabel,
  PERK_META,
  PRIMARY_FUELS,
  type ActiveRoute,
  type ActiveTab,
  type AlertSettings,
  type CarProfile,
  type CityHub,
  type CycleDayPoint,
  type EvaluatedStation,
  type EvChargeType,
  type FillUpLog,
  type FuelType,
  type Station,
  type StationBrand,
  type StationPerk,
  type ThemePreference,
  type XpCelebrationEvent,
} from './types/fuel';
import {
  LOCAL_RADIUS_KM,
  canBeBest,
  analyzePriceHikeRadar,
  evaluateStations,
  findBeatenCheaperSign,
  haversineKm,
  usualPrice,
} from './engine/fuelMath';
import {
  countUserHeldCrowns,
  describeProgress,
  getDriverProgress,
  getStationMayor,
  rollStatsToNow,
  type LeaderboardDriver,
  type LiveStationMayorRecord,
} from './engine/gamification';
import { priceLevels } from './engine/priceLevel';
import type { EmailLink } from './engine/emailLink';
import { MAX_FAVORITES, toggleFavorite } from './engine/garage';
import { countPrices } from './engine/livePrices';
import { carTitle } from './engine/garageForms';
import { getReporterStanding } from './engine/moderation';
import { createAutoRefresh } from './engine/autoRefresh';
import { findPriceAlerts } from './engine/priceAlerts';
import { historyFor, type ReportedPrice } from './engine/priceHistory';
import {
  shouldAsk,
  type DismissedPrompt,
  type PriceCheckRequest,
} from './engine/priceCheck';
import {
  clearQueuedChecks,
  createCheckQueueFlusher,
  enqueueCheck,
  readQueuedChecks,
} from './engine/checkQueue';
import type { WeeklyTask, XpEventRow } from './engine/points';
import type { GpsFix } from './engine/priceReport';
import { withTimeout } from './engine/withTimeout';
import { driverStore, useDriver } from './hooks/useDriver';
import { linkedFuel, linkedOpenReport, placeStore, useAppPlace } from './hooks/useAppPlace';
import { useAtStation } from './hooks/useAtStation';
import { useHeight } from './hooks/useHeight';
import { useLayout } from './hooks/useLayout';
import { useLivePrices } from './hooks/useLivePrices';
import { useLoadable } from './hooks/useLoadable';
import { usePriceAlerts } from './hooks/usePriceAlerts';
import {
  checkPrices,
  fetchLeaderboard,
  fetchReportedPrices,
  fetchStationMayors,
  fetchWeeklyTasks,
  fetchXpEvents,
  saveAvatar,
  saveHandle,
  submitGuestPrices,
  toggleStationPerk,
} from './services/bensatutkaDb';
import { STORAGE_KEYS, localStore } from './services/storage';
import {
  estimateOneWayMinutes,
  getCleanStationTitle,
  matchesStationQuery,
} from './engine/stationDisplay';
import {
  queryLocationPermission,
  startLocating,
  type LocationPermissionState,
} from './engine/locationFlow';
import { stationLink } from './engine/appAddress';
import { NOT_COVERED, type MapCover } from './engine/mapCover';
import { sheetHeights, type SheetStop } from './engine/sheetSnap';
import {
  fetchApproximateFinlandLocation,
  placeLabel,
  reverseGeocodeFinland,
  type ResolvedPlace,
} from './services/externalGeo';
import {
  TRANSLATIONS,
  detectBrowserLanguage,
  formatDecimal,
  formatEur,
  formatKm,
  formatPriceNum,
  getPriceFreshness,
  type Language,
} from './i18n/translations';
import { BensaTutkaLogo, ChainBadge } from './components/BrandIcons';
import { FuelIcon } from './components/FuelIcon';
import { FuelMap, type MapLayerMode } from './components/FuelMap';
import { PhoneNav } from './components/PhoneNav';
import { PhoneSheet } from './components/PhoneSheet';
import { EvChargeModeBar, FuelTabs, PhoneTopBar } from './components/PhoneTopBar';
import { TopPickHero } from './components/TopPickHero';
import { StationCard } from './components/StationCard';
import type {
  RouteSegmentFilter,
  RouteSortMode,
  SavedRouteEntry,
} from './components/RouteFinderBar';
import { LazyDialog, LazyTab, LoadingNote } from './components/LazyTab';
import { PAGES } from './components/pages';
import { ConnectionNotice } from './components/ConnectionNotice';
import type { AuthGateReason } from './components/AuthDialog';
import { ToggleSwitch } from './components/ToggleSwitch';

type ExploreSortMode = 'best' | 'closest' | 'cheapest';
type ExperienceMode = 'simple' | 'pro';
type FillScaleMode = 'full' | 'half';

/** A permission question can stay unanswered for ever, so the app stops waiting for it after this. */
const LOCATE_STARTUP_GIVE_UP_MS = 10_000;
const LOCATE_TAP_GIVE_UP_MS = 18_000;

const ACTIVE_BRANDS: StationBrand[] = ['Neste', 'Neste Express', 'ABC', 'St1', 'SEO', 'Other'];

function getInitialLanguage(): { lang: Language; isExplicit: boolean } {
  const chosen = localStore.read<unknown>(STORAGE_KEYS.lang, null);
  return chosen === 'fi' || chosen === 'en'
    ? { lang: chosen, isExplicit: true }
    : { lang: detectBrowserLanguage(), isExplicit: false };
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

const NO_HISTORY: CycleDayPoint[] = [];
const NO_STATIONS: Station[] = [];

/** These pages work without the station list. */
const NEEDS_NO_STATIONS: ActiveTab[] = ['lounge', 'garage', 'settings', 'me', 'points', 'driver', 'privacy', 'terms'];

/** OpenStreetMap and our own list can place the same station a few dozen metres apart. */
const isSameStation = (a: Station, b: Station) =>
  a.id === b.id || (Math.abs(a.lat - b.lat) < 0.0011 && Math.abs(a.lng - b.lng) < 0.002);

/** Search and fuels at the top of the map: upright, with large text, and only the search sideways */
const PHONE_TOP_PX = 116;
const LARGE_TEXT_TOP_PX = 130;
const SIDEWAYS_TOP_PX = 64;
const STATION_PANEL_PX = 380;

const readSheetStop = (): SheetStop => {
  const saved = localStore.read<unknown>(STORAGE_KEYS.sheet, 'half');
  return saved === 'low' || saved === 'full' ? saved : 'half';
};

export function App() {
  const initialLangState = useMemo(getInitialLanguage, []);
  const [lang, setLangState] = useState<Language>(initialLangState.lang);
  const [hasExplicitLang, setHasExplicitLang] = useState<boolean>(initialLangState.isExplicit);
  const setLang = useCallback((next: Language) => {
    setLangState(next);
    setHasExplicitLang(true);
    localStore.write(STORAGE_KEYS.lang, next);
  }, []);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = setToast;
  /** Shows a message in the language in use at that moment, also from work that started earlier. */
  const langRef = useRef(lang);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  const say = useCallback((fi: string, en: string) => {
    setToast(langRef.current === 'fi' ? fi : en);
  }, []);
  const sayServerError = useCallback(
    (code: string) => {
      void import('./engine/serverMessages')
        .then(({ describeServerError }) =>
          say(describeServerError(code, 'fi'), describeServerError(code, 'en'))
        )
        .catch(() => say('Toiminto epäonnistui. Yritä uudelleen.', 'Action failed. Please try again.'));
    },
    [say]
  );

  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [authDialogReason, setAuthDialogReason] = useState<AuthGateReason>('general');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutStateRef = useRef({ armedAt: 0 });
  const hasUnseenWhatsNew = useMemo(() => {
    try {
      return localStorage.getItem('bensatutka:whats-new-seen') !== '2026-12-27';
    } catch {
      return false;
    }
  }, []);
  /** The report that made the driver sign in; it opens once the account is there. */
  const [pendingReport, setPendingReport] = useState<{
    stationId: string | null;
    signedIn: boolean;
  } | null>(null);

  const handleEmailLink = useCallback(
    (link: EmailLink) => {
      if (link === 'recovery') {
        setAuthDialogReason('recovery');
        setAuthDialogOpen(true);
      } else if (link === 'confirmed') {
        say(
          'Sähköposti vahvistettu — tervetuloa BensaTutkaan!',
          'Email verified — welcome to BensaTutka!'
        );
      } else {
        say(
          'Linkki on vanhentunut tai jo käytetty. Kirjaudu sisään tai pyydä uusi linkki.',
          'This link has expired or was already used. Sign in or request a new one.'
        );
      }
    },
    [say]
  );
  const { account, stats, standing, garage, fillUps } = useDriver(handleEmailLink);
  const { cars, wallet, alertSettings, favoriteStationIds } = garage;
  const { updateGarage } = driverStore;

  const live = useLivePrices();
  const livePriceCount = useMemo(() => countPrices(live.prices), [live.prices]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardDriver[]>([]);
  /** null until they have been read once */
  const [liveMayors, setLiveMayors] = useState<Record<string, LiveStationMayorRecord> | null>(null);
  /** Prices reported in the last two weeks for one fuel */
  const [reported, setReported] = useState<{ fuelType: FuelType; prices: ReportedPrice[] } | null>(null);
  const [ownReportCount, setOwnReportCount] = useState(0);
  const [extraOsmStations, setExtraOsmStations] = useState<Station[]>([]);

  /** null until the file with the stations has arrived */
  const { value: allStations, problem: stationsProblem } = useLoadable(stationList);
  const [evChargerStations, setEvChargerStations] = useState<Station[]>([]);
  const [evChargersLoaded, setEvChargersLoaded] = useState(false);
  const evModuleRef = useRef<typeof import('./services/evChargersDb') | null>(null);

  const { place, go } = useAppPlace();
  const { tab: activeTab, stationId: selectedStationId, driverHandle, townSlug } = place;
  const driverReturnTabRef = useRef<ActiveTab>('ranks');
  const [suggestStationId, setSuggestStationId] = useState<string | null>(null);
  const [mathBarOpen, setMathBarOpen] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const layout = useLayout();
  const isWide = layout === 'wide';
  const [bodyRef, bodyHeight] = useHeight<HTMLDivElement>();
  const [sheetStop, setSheetStop] = useState<SheetStop>(readSheetStop);
  useEffect(() => localStore.write(STORAGE_KEYS.sheet, sheetStop), [sheetStop]);
  const [stationStop, setStationStop] = useState<SheetStop>('half');
  const savedLocation = useMemo(() => {
    const raw = localStore.read<{
      lat: number;
      lng: number;
      zoom?: number;
      place?: ResolvedPlace;
      manual?: boolean;
    } | null>(STORAGE_KEYS.lastLocation, null);
    if (!raw || !Number.isFinite(raw.lat) || !Number.isFinite(raw.lng)) return null;
    const validZoom =
      typeof raw.zoom === 'number' && Number.isFinite(raw.zoom) && raw.zoom >= 4.5 && raw.zoom <= 18
        ? raw.zoom
        : undefined;
    return { ...raw, zoom: validZoom };
  }, []);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number }>(() =>
    savedLocation
      ? { lat: savedLocation.lat, lng: savedLocation.lng }
      : { lat: FINLAND_HUBS[0].lat, lng: FINLAND_HUBS[0].lng }
  );
  const [searchAreaOverride, setSearchAreaOverride] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [mapViewCenter, setMapViewCenter] = useState<{ lat: number; lng: number } | null>(null);
  const mapViewZoomRef = useRef<number>(savedLocation?.zoom ?? 11.4);
  const [hoveredStationId, setHoveredStationId] = useState<string | null>(null);
  const [locationPlace, setLocationPlace] = useState<ResolvedPlace | null>(
    () => savedLocation?.place ?? null
  );
  const [locationMode, setLocationMode] = useState<'locating' | 'gps' | 'approx' | 'fallback'>(
    () => (savedLocation ? 'approx' : 'locating')
  );
  const [locationError, setLocationError] = useState<string | null>(null);
  const locationPermRef = useRef<LocationPermissionState>('unknown');
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    preserveCloserZoom?: boolean;
    ts: number;
  } | null>(null);

  /** The user chose what the map shows, so a position found later must not pull it away. */
  const viewTakenRef = useRef(Boolean(savedLocation?.manual));

  const activeCar = useMemo(
    () => cars.find((c) => c.id === garage.activeCarId) ?? cars[0],
    [cars, garage.activeCarId]
  );

  const [fuelType, setFuelType] = useState<FuelType>(
    () => linkedFuel ?? (placeStore.getPlace().stationId?.startsWith('ev-') ? 'EV' : activeCar.fuelType)
  );
  const [evChargeMode, setEvChargeMode] = useState<EvChargeType>(
    () => activeCar.evChargeType ?? 'DC'
  );
  const manualFuelRef = useRef(
    Boolean(linkedFuel || placeStore.getPlace().stationId?.startsWith('ev-'))
  );
  const manualEvChargeRef = useRef(false);
  const [showExtraFuels, setShowExtraFuels] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bt:extraFuels') === '1';
    } catch {
      return false;
    }
  });
  const handleToggleExtraFuels = useCallback((v: boolean) => {
    setShowExtraFuels(v);
    try {
      window.localStorage.setItem('bt:extraFuels', v ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    if (!v) {
      setFuelType((cur) => (EXTRA_FUELS.includes(cur) && cur !== 'EV' ? '95E10' : cur));
    }
  }, []);
  // Follow the active car unless the driver opened a ?fuel=/ev- link or picked a fuel manually
  useEffect(() => {
    if (!manualFuelRef.current) setFuelType(activeCar.fuelType);
  }, [activeCar.id, activeCar.fuelType]);

  // Follow the active car's preferred EV charging type unless switched manually or via AC link
  useEffect(() => {
    if (!manualEvChargeRef.current) setEvChargeMode(activeCar.evChargeType ?? 'DC');
  }, [activeCar.id, activeCar.evChargeType]);

  // Auto-switch to EV when opening a shared /asema/ev-... link or Lounge EV attachment
  useEffect(() => {
    if (selectedStationId?.startsWith('ev-')) {
      manualFuelRef.current = true;
      setFuelType('EV');
    }
  }, [selectedStationId]);

  // Auto-align DC/AC mode & map camera once EV chargers finish loading for a selected ev- station
  useEffect(() => {
    if (!selectedStationId?.startsWith('ev-') || !evChargersLoaded) return;
    const ev = evChargerStations.find((s) => s.id === selectedStationId);
    if (!ev || !evModuleRef.current) return;
    if (!evModuleRef.current.supportsEvChargeMode(ev, evChargeMode)) {
      manualEvChargeRef.current = true;
      setEvChargeMode(evModuleRef.current.supportsEvChargeMode(ev, 'AC') ? 'AC' : 'DC');
    }
  }, [selectedStationId, evChargersLoaded, evChargerStations, evChargeMode]);

  const handleSelectFuelType = useCallback(
    (next: FuelType) => {
      manualFuelRef.current = true;
      if (
        selectedStationId &&
        ((next !== 'EV' && selectedStationId.startsWith('ev-')) ||
          (next === 'EV' && !selectedStationId.startsWith('ev-')))
      ) {
        go({ stationId: null });
      }
      setFuelType(next);
    },
    [selectedStationId, go]
  );

  const handleSelectEvChargeMode = useCallback(
    (next: EvChargeType) => {
      manualEvChargeRef.current = true;
      if (selectedStationId?.startsWith('ev-')) {
        const cur = evChargerStations.find((s) => s.id === selectedStationId);
        if (cur && evModuleRef.current && !evModuleRef.current.supportsEvChargeMode(cur, next)) {
          go({ stationId: null });
        }
      }
      setEvChargeMode(next);
    },
    [selectedStationId, evChargerStations, go]
  );

  // Lazy-load official Finnish EV chargers & live €/kWh tariffs only when in EV mode
  useEffect(() => {
    if (fuelType !== 'EV' || evChargerStations.length > 0) return;
    let cancelled = false;
    void import('./services/evChargersDb')
      .then((m) => {
        evModuleRef.current = m;
        return m.fetchEvChargerStations();
      })
      .then((rows) => {
        if (!cancelled && rows.length > 0) setEvChargerStations(rows);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setEvChargersLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fuelType, evChargerStations.length]);

  const fuelStations = useMemo(
    () =>
      [...(allStations ?? NO_STATIONS), ...extraOsmStations].map((s) => {
        const prices = live.prices[s.id];
        const perks = live.perks[s.id];
        return prices || perks ? { ...s, prices: prices ?? s.prices, perks: perks ?? s.perks } : s;
      }),
    [allStations, live.prices, live.perks, extraOsmStations]
  );

  // All 1,800+ fuel stations (or 3,600+ official live-priced Finnish DC/AC chargers in EV mode)
  const stations = useMemo(() => {
    if (fuelType === 'EV' && evChargerStations.length > 0 && evModuleRef.current) {
      const mergedEv = evModuleRef.current.applyEvChargeMode(
        evChargerStations,
        live.prices,
        evChargeMode,
        live.perks
      );
      const communityEv = fuelStations.filter((s) => Boolean(s.prices.EV));
      return [...mergedEv, ...communityEv];
    }
    return fuelStations;
  }, [fuelStations, live.prices, live.perks, fuelType, evChargerStations, evChargeMode]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrands, setSelectedBrands] = useState<StationBrand[]>([]);
  const [requiredPerks, setRequiredPerks] = useState<StationPerk[]>([]);
  const [hideSuspectedTrolls, setHideSuspectedTrolls] = useState<boolean>(() =>
    localStore.read<boolean>(STORAGE_KEYS.hideTrolls, false)
  );
  const [showFilters, setShowFilters] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(35);
  const [exploreSort, setExploreSort] = useState<ExploreSortMode>('best');
  const [experienceMode, setExperienceMode] = useState<ExperienceMode>(() =>
    localStore.read<ExperienceMode>(STORAGE_KEYS.experienceMode, 'simple')
  );
  const [pureWalletMath, setPureWalletMath] = useState<boolean>(() =>
    localStore.read<boolean>(STORAGE_KEYS.pureWalletMath, true)
  );
  const [fillScale, setFillScale] = useState<FillScaleMode>(() =>
    localStore.read<FillScaleMode>(STORAGE_KEYS.fillScale, 'full')
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    localStore.read<boolean>(STORAGE_KEYS.soundFx, true)
  );
  const [celebration, setCelebration] = useState<XpCelebrationEvent | null>(null);

  const effectiveCar = useMemo<CarProfile>(() => {
    const baseCar =
      fuelType === 'EV' && activeCar.fuelType !== 'EV'
        ? {
            ...activeCar,
            fuelType: 'EV' as const,
            consumptionPer100km: 18,
            tankLiters: 75,
            typicalFillLiters: 50,
          }
        : activeCar;
    if (fillScale === 'full') return baseCar;
    const halfUnits = Math.max(10, Math.round(baseCar.typicalFillLiters / 2));
    return { ...baseCar, typicalFillLiters: halfUnits };
  }, [activeCar, fillScale, fuelType]);

  // Accessibility and map preferences (managed in Settings)
  const [easyRead, setEasyRead] = useState<boolean>(() =>
    localStore.read<boolean>(STORAGE_KEYS.easyRead, false)
  );
  const [navApp, setNavApp] = useState<'waze' | 'google'>(() =>
    localStore.read<'waze' | 'google'>(STORAGE_KEYS.navApp, 'waze')
  );
  const [mapLayerMode, setMapLayerMode] = useState<MapLayerMode>(() =>
    localStore.read<MapLayerMode>(STORAGE_KEYS.mapLayer, 'standard')
  );
  const driverStats = useMemo(() => rollStatsToNow(stats), [stats]);
  const driverProgress = useMemo(() => getDriverProgress(driverStats.xp), [driverStats.xp]);
  const currentUserStanding = useMemo(() => getReporterStanding(standing, lang), [standing, lang]);
  const crownsHeld = useMemo(
    () => countUserHeldCrowns(liveMayors ?? {}),
    [liveMayors]
  );
  const t = TRANSLATIONS[lang];
  const loadingStations = lang === 'fi' ? 'Ladataan asemia…' : 'Loading stations…';
  const hasWhatItNeeds = allStations !== null || NEEDS_NO_STATIONS.includes(activeTab);
  const locationLabel = locationPlace
    ? placeLabel(locationPlace, lang)
    : locationMode === 'locating'
    ? t.locating
    : locationMode === 'gps'
    ? t.yourLocation
    : 'Helsinki';

  const [activeRoute, setActiveRoute] = useState<ActiveRoute | null>(null);
  const [recentRoutes, setRecentRoutes] = useState<SavedRouteEntry[]>(() =>
    localStore.read<SavedRouteEntry[]>(STORAGE_KEYS.recentRoutes, [])
  );
  const [routeSegment, setRouteSegment] = useState<RouteSegmentFilter>('any');
  const [routeSort, setRouteSort] = useState<RouteSortMode>('best');
  const [routeRangeKm, setRouteRangeKm] = useState<number | null>(null);
  const [routePerks, setRoutePerks] = useState<StationPerk[]>([]);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);
  const [isSyncingOsm, setIsSyncingOsm] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const reportOpenRef = useRef(reportOpen);
  useEffect(() => {
    reportOpenRef.current = reportOpen;
  }, [reportOpen]);
  const [reportStationId, setReportStationId] = useState<string | null>(null);
  const [weeklyTasks, setWeeklyTasks] = useState<WeeklyTask[]>([]);
  const [xpEvents, setXpEvents] = useState<XpEventRow[]>([]);
  const [xpEventsLoading, setXpEventsLoading] = useState(false);
  /** Where the device really was, unlike userLocation, which can also be a guess */
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const atStationResult = useAtStation(
    gpsFix,
    fuelType === 'EV' ? stations : (allStations ?? NO_STATIONS)
  );
  const [dismissedPrompt, setDismissedPrompt] = useState<DismissedPrompt | null>(null);

  const [theme, setTheme] = useState<ThemePreference>(getStoredTheme);
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  );

  const resolvedTheme: 'dark' | 'light' = theme === 'system' ? systemTheme : theme;

  useEffect(() => {
    try {
      const raw = localStorage.getItem('bensatutka_v1_appearance_css');
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<'dark' | 'light', Record<string, string>>;
      const vars = parsed?.[resolvedTheme];
      if (!vars) return;
      for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
    } catch {
      // Ignore storage/parse errors
    }
  }, [resolvedTheme]);

  useEffect(() => {
    localStore.write(STORAGE_KEYS.easyRead, easyRead);
    localStore.write(STORAGE_KEYS.navApp, navApp);
    localStore.write(STORAGE_KEYS.mapLayer, mapLayerMode);
    localStore.write(STORAGE_KEYS.recentRoutes, recentRoutes);
    localStore.write(STORAGE_KEYS.hideTrolls, hideSuspectedTrolls);
    localStore.write(STORAGE_KEYS.experienceMode, experienceMode);
    localStore.write(STORAGE_KEYS.pureWalletMath, pureWalletMath);
    localStore.write(STORAGE_KEYS.fillScale, fillScale);
    localStore.write(STORAGE_KEYS.soundFx, soundEnabled);
  }, [
    easyRead,
    navApp,
    mapLayerMode,
    recentRoutes,
    hideSuspectedTrolls,
    experienceMode,
    pureWalletMath,
    fillScale,
    soundEnabled,
  ]);

  // Apply Easy-Read Large Text mode, document lang, and localized tab title cleanly
  useEffect(() => {
    document.documentElement.classList.toggle('bt-easy-read', easyRead);
    document.documentElement.lang = lang;
    document.title =
      lang === 'fi'
        ? 'BensaTutka – Polttoaineen ja latauksen hintatutka'
        : 'BensaTutka – Fuel & EV charging price radar for Finland';
  }, [easyRead, lang]);

  // Opened from the /ilmoita PWA home-screen quick-report shortcut
  const handledQuickReportRef = useRef(false);
  useEffect(() => {
    if (!linkedOpenReport || handledQuickReportRef.current) return;
    handledQuickReportRef.current = true;
    setReportStationId(atStationResult?.stationId ?? null);
    setReportOpen(true);
    if (window.location.pathname.startsWith('/ilmoita')) {
      window.history.replaceState(window.history.state, '', '/');
    }
  }, [atStationResult?.stationId]);

  // The app was opened with a link to a station (waits for EV chargers on /asema/ev-... links)
  const linkIsReadRef = useRef(false);
  useEffect(() => {
    if (!allStations || linkIsReadRef.current) return;
    const { stationId } = placeStore.getPlace();
    if (!stationId) {
      linkIsReadRef.current = true;
      return;
    }
    const isEvLink = stationId.startsWith('ev-');
    if (isEvLink && !evChargersLoaded) return;
    linkIsReadRef.current = true;
    const station = (isEvLink ? evChargerStations : allStations).find((s) => s.id === stationId);
    if (!station) {
      placeStore.go({ stationId: null });
      say('Asemaa ei löytynyt. Se on voitu poistaa.', 'This station was not found. It may have been removed.');
      return;
    }
    if (isEvLink && evModuleRef.current && !evModuleRef.current.supportsEvChargeMode(station, evChargeMode)) {
      manualEvChargeRef.current = true;
      setEvChargeMode(evModuleRef.current.supportsEvChargeMode(station, 'AC') ? 'AC' : 'DC');
    }
    viewTakenRef.current = true;
    setFocusTarget({ lat: station.lat, lng: station.lng, zoom: 16.2, preserveCloserZoom: true, ts: Date.now() });
  }, [allStations, evChargerStations, evChargersLoaded, evChargeMode, say]);

  const loadLeaderboard = useCallback(async () => setLeaderboard(await fetchLeaderboard()), []);
  const loadMayors = useCallback(async () => {
    const mayors = await fetchStationMayors();
    setLiveMayors(mayors);
    return mayors;
  }, []);
  const loadWeeklyTasks = useCallback(async () => {
    setWeeklyTasks(await fetchWeeklyTasks());
  }, []);
  const loadXpEvents = useCallback(async () => {
    setXpEventsLoading(true);
    try {
      setXpEvents(await fetchXpEvents(50));
    } finally {
      setXpEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!account) {
      setWeeklyTasks([]);
      setXpEvents([]);
      return;
    }
    void loadWeeklyTasks().catch(() => {});
  }, [account, loadWeeklyTasks]);

  useEffect(() => {
    if (!account || activeTab !== 'points') return;
    void loadXpEvents().catch(() => {});
  }, [account, activeTab, loadXpEvents]);

  // Rankings and history come after the prices: at the start and when a lost connection is back.
  // When reading them fails, what was read before stays, and they are tried again.
  const showsRanks = activeTab === 'ranks';
  useEffect(() => {
    if (live.status !== 'connected') return;
    const ranks = createAutoRefresh({
      load: async () => {
        await Promise.all([loadLeaderboard(), loadMayors()]);
      },
    });
    void ranks.refresh();
    return ranks.stop;
    // Which crowns are the driver's own depends on who is signed in
  }, [live.status, showsRanks, account?.id, loadLeaderboard, loadMayors]);

  useEffect(() => {
    if (live.status !== 'connected') return;
    let current = true;
    const history = createAutoRefresh({
      load: async () => {
        const prices = await fetchReportedPrices(fuelType);
        if (current) setReported({ fuelType, prices });
      },
    });
    void history.refresh();
    return () => {
      current = false;
      history.stop();
    };
  }, [live.status, fuelType, livePriceCount, ownReportCount]);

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

  // The page's colours follow data-theme (no :has() in Firefox 115), the bot check reads the tag.
  // Also when the setting was changed in another tab.
  useEffect(() => {
    document
      .querySelector('meta[name="color-scheme"]')
      ?.setAttribute('content', theme === 'system' ? 'light dark' : theme);
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  const applyTheme = useCallback((next: ThemePreference) => {
    setTheme(next);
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

  useEffect(() => {
    if (!toast) return;
    // Long enough to read: about 14 characters a second
    const t = window.setTimeout(() => setToast(null), Math.max(3200, toast.length * 70));
    return () => window.clearTimeout(t);
  }, [toast]);

  const stationsMatchingSearchAndBrand = useMemo(() => {
    const q = searchQuery.trim();
    return stations.filter((s) => {
      if (fuelType === 'RE85' && !s.prices.RE85 && !s.supportsRe85) return false;
      if (fuelType === 'LPO' && !s.prices.LPO && !s.supportsLpo) return false;
      if (fuelType === 'CNG' && !s.prices.CNG && !s.supportsCng) return false;
      if (
        fuelType === 'HVO' &&
        !s.prices.HVO &&
        !s.supportsHvo &&
        s.brand !== 'Neste' &&
        s.brand !== 'Neste Express' &&
        s.brand !== 'St1' &&
        s.brand !== 'ABC'
      ) {
        return false;
      }
      if (selectedBrands.length > 0 && !selectedBrands.includes(s.brand)) return false;
      if (q && !matchesStationQuery(s, q)) return false;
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
        pureWalletMath,
        lang,
      }),
    [
      filteredStations,
      fuelType,
      effectiveCar,
      wallet,
      activeOrigin,
      activeRoute,
      pureWalletMath,
      lang,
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
        lang,
      }),
    [stations, fuelType, effectiveCar, wallet, activeOrigin, pureWalletMath, lang]
  );
  const levels = useMemo(() => priceLevels(allEvaluated, Date.now()), [allEvaluated]);

  const priceHistory = useMemo(() => {
    const nearby = allEvaluated.filter((e) => e.distanceKm <= LOCAL_RADIUS_KM);
    return historyFor(
      reported?.fuelType === fuelType ? reported.prices : [],
      new Set(nearby.map((e) => e.station.id))
    );
  }, [allEvaluated, reported, fuelType]);
  const localHistory = priceHistory.isLocal ? priceHistory.days : NO_HISTORY;

  const radarAnalysis = useMemo(
    () => analyzePriceHikeRadar(allEvaluated, localHistory, LOCAL_RADIUS_KM, lang),
    [allEvaluated, localHistory, lang]
  );

  /** For the garage and the discounts, which follow the car and not the fuel chosen in the header */
  const carFuelPrice = useMemo(() => {
    const pool = activeCar.fuelType === 'EV' ? stations : fuelStations;
    return usualPrice(pool, activeCar.fuelType, activeOrigin);
  }, [stations, fuelStations, activeCar.fuelType, activeOrigin]);

  const alertsFor = useCallback(
    (settings: AlertSettings) =>
      findPriceAlerts({
        evaluated: allEvaluated,
        radar: radarAnalysis,
        localHistory,
        settings,
        fuelType,
        lang,
      }),
    [allEvaluated, radarAnalysis, localHistory, fuelType, lang]
  );
  const currentAlerts = useMemo(() => alertsFor(alertSettings), [alertsFor, alertSettings]);
  const priceAlerts = usePriceAlerts(currentAlerts, {
    // Without a place "near you" would mean Helsinki
    isReady:
      allStations !== null &&
      live.status === 'connected' &&
      (searchAreaOverride !== null || locationMode === 'gps' || locationMode === 'approx'),
    notifies: alertSettings.browserNotificationsEnabled,
  });
  const alertBanner = priceAlerts.open;

  const handleUpdateAlertSettings = (next: AlertSettings) => {
    updateGarage({ alertSettings: next });
    // The radar already shows what the new settings match
    priceAlerts.markSeen(alertsFor(next));
  };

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
      pureWalletMath,
      lang,
    });
  }, [
    stations,
    fuelType,
    effectiveCar,
    wallet,
    activeOrigin,
    activeRoute,
    pureWalletMath,
    lang,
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

    const now = Date.now();
    const bestVerifiedIdx = list.findIndex((item) => canBeBest(item, now));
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

  const addOsmStations = useCallback((found: Station[]) => {
    setExtraOsmStations((prev) => {
      const known = [...(stationList.state().value ?? NO_STATIONS), ...prev];
      const added = found.filter((osm) => !known.some((s) => isSameStation(s, osm)));
      return added.length > 0 ? [...prev, ...added] : prev;
    });
  }, []);

  const ensureLocalStationsNear = useCallback(
    async (lat: number, lng: number) => {
      const list = await stationList.load();
      if (!list) return;
      const nearbyCount = list.filter(
        (s) => haversineKm(lat, lng, s.lat, s.lng) <= 15
      ).length;
      if (nearbyCount >= 3) return;
      try {
        const { fetchOsmStationsNear } = await import('./services/routeAndOsm');
        addOsmStations(await fetchOsmStationsNear(lat, lng, 15_000));
      } catch {
        // Silent background enrichment
      }
    },
    [addOsmStations]
  );

  const stopLocatingRef = useRef(() => {});

  const locateUser = useCallback(
    (interactive: boolean, knownPermission?: LocationPermissionState) => {
      stopLocatingRef.current();
      if (interactive) viewTakenRef.current = false;
      let active = true;
      let hasGps = false;
      setLocationMode('locating');
      setLocationError(null);

      const useAsOrigin = (coords: { lat: number; lng: number }, zoom: number) => {
        setUserLocation(coords);
        if (!viewTakenRef.current) setFocusTarget({ ...coords, zoom, ts: Date.now() });
        void ensureLocalStationsNear(coords.lat, coords.lng);
      };

      const stop = startLocating({
        geolocation: navigator.geolocation,
        giveUpMs: interactive ? LOCATE_TAP_GIVE_UP_MS : LOCATE_STARTUP_GIVE_UP_MS,
        permissionState: knownPermission ?? locationPermRef.current,
        onPosition: async ({ lat, lng, accuracyM }) => {
          hasGps = true;
          locationPermRef.current = 'granted';
          setLocationError(null);
          setGpsFix({ lat, lng, at: Date.now(), accuracyM });
          setLocationMode('gps');
          mapViewZoomRef.current = 12.2;
          useAsOrigin({ lat, lng }, 12.2);
          const place = await reverseGeocodeFinland(lat, lng);
          if (!active) return;
          setLocationPlace(place);
          localStore.write(STORAGE_KEYS.lastLocation, {
            lat,
            lng,
            zoom: 12.2,
            place,
            manual: false,
          });
          if (interactive) {
            say(`Sijainti: ${placeLabel(place, 'fi')}`, `Location: ${placeLabel(place, 'en')}`);
          }
        },
        onGiveUp: async (reason, detail) => {
          const perm = await queryLocationPermission(navigator.permissions);
          locationPermRef.current = perm;
          if (!active || hasGps) return;

          const diagnostic = detail
            ? `code ${detail.code}${detail.message ? `: ${detail.message}` : ''}`
            : reason;
          setLocationError(diagnostic);

          // On silent startup, never let a coarse IP fallback (often the ISP hub in Espoo)
          // overwrite an existing saved place or pull the map away from what the driver chose.
          if (!interactive && (savedLocation || viewTakenRef.current)) {
            setLocationMode((prev) => (prev === 'locating' ? 'approx' : prev));
            return;
          }

          // Always try to keep a real area estimate instead of stranding the driver in Helsinki
          const approx = await fetchApproximateFinlandLocation();
          if (!active || hasGps) return;
          if (approx) {
            setLocationMode('approx');
            setLocationPlace(approx.place);
            mapViewZoomRef.current = 11.6;
            useAsOrigin({ lat: approx.lat, lng: approx.lng }, 11.6);
            localStore.write(STORAGE_KEYS.lastLocation, {
              lat: approx.lat,
              lng: approx.lng,
              zoom: 11.6,
              place: approx.place,
              manual: false,
            });
          } else {
            setLocationMode((prev) => (prev === 'locating' ? 'fallback' : prev));
          }

          if (!interactive) return;

          if (reason === 'denied' && perm === 'denied') {
            say(
              'Sijainti on estetty tässä selaimessa. Napauta osoiterivin kuvaketta ja salli sijainti.',
              'Location is blocked in this browser. Tap the icon in the address bar and allow Location.'
            );
          } else if (reason === 'denied') {
            say(
              approx
                ? `Selain esti tarkan paikannuksen — käytetään arviota (${approx.place.label}). Voit myös hakea osoitteesi hakupalkista.`
                : 'Selain esti tarkan paikannuksen. Voit hakea paikkakuntasi tai osoitteesi hakupalkista.',
              approx
                ? `Browser rejected GPS — using estimate (${approx.place.label}). You can also search your address.`
                : 'Browser rejected GPS. You can search your town or address in the search bar.'
            );
          } else if (approx) {
            say(
              `Tarkkaa GPS-sijaintia ei saatu — käytetään arviota (${approx.place.label})`,
              `No exact GPS fix — using an estimate (${approx.place.label})`
            );
          } else {
            say(
              'GPS-signaalia ei saatu — tarkista että laitteen Sijainti on päällä tai hae paikkakuntasi.',
              'Could not get a GPS fix — check that device Location is ON or search your town.'
            );
          }
        },
      });
      stopLocatingRef.current = () => {
        active = false;
        stop();
      };
    },
    [ensureLocalStationsNear, say]
  );

  // Auto-locate on startup ONLY when permission is already granted; calling getCurrentPosition
  // without a user gesture triggers Chrome's Quiet UI and suppresses the permission prompt.
  useEffect(() => {
    let cancelled = false;
    stopLocatingRef.current = () => {
      cancelled = true;
    };
    void (async () => {
      const perm = await queryLocationPermission(navigator.permissions);
      locationPermRef.current = perm;
      if (cancelled) return;
      // Respect an explicitly chosen town/area (search or manual map pan) on reload:
      // do not let startup geolocation or a 10s IP fallback jump the map elsewhere.
      if (savedLocation?.manual) {
        void ensureLocalStationsNear(savedLocation.lat, savedLocation.lng);
        return;
      }
      if (perm === 'granted') {
        locateUser(false, 'granted');
        return;
      }
      if (savedLocation) {
        void ensureLocalStationsNear(savedLocation.lat, savedLocation.lng);
        return;
      }
      const approx = await fetchApproximateFinlandLocation();
      if (cancelled) return;
      if (approx) {
        setLocationMode('approx');
        setLocationPlace(approx.place);
        setUserLocation({ lat: approx.lat, lng: approx.lng });
        mapViewZoomRef.current = 11.6;
        localStore.write(STORAGE_KEYS.lastLocation, {
          lat: approx.lat,
          lng: approx.lng,
          zoom: 11.6,
          place: approx.place,
          manual: false,
        });
        if (!viewTakenRef.current) {
          setFocusTarget({ lat: approx.lat, lng: approx.lng, zoom: 11.6, ts: Date.now() });
        }
        void ensureLocalStationsNear(approx.lat, approx.lng);
      } else {
        setLocationMode('fallback');
      }
    })();
    return () => {
      cancelled = true;
      stopLocatingRef.current();
    };
  }, [locateUser, ensureLocalStationsNear, savedLocation]);

  const handleRequestGps = () => {
    setSearchAreaOverride(null);
    setMapViewCenter(null);
    locateUser(true);
  };

  const showSearchThisArea = useMemo(() => {
    if (!mapViewCenter || activeRoute) return false;
    return haversineKm(activeOrigin.lat, activeOrigin.lng, mapViewCenter.lat, mapViewCenter.lng) > 6;
  }, [mapViewCenter, activeOrigin, activeRoute]);

  const mapPanSaveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (mapPanSaveTimerRef.current !== null) {
        window.clearTimeout(mapPanSaveTimerRef.current);
      }
    };
  }, []);

  const handleMapViewportMoved = useCallback((view: { lat: number; lng: number; zoom: number }) => {
    setMapViewCenter({ lat: view.lat, lng: view.lng });
    mapViewZoomRef.current = view.zoom;
    if (mapPanSaveTimerRef.current !== null) {
      window.clearTimeout(mapPanSaveTimerRef.current);
    }
    mapPanSaveTimerRef.current = window.setTimeout(() => {
      const prev = localStore.read<{
        lat: number;
        lng: number;
        zoom?: number;
        place?: ResolvedPlace;
        manual?: boolean;
      } | null>(STORAGE_KEYS.lastLocation, null);
      const movedKm = prev ? haversineKm(prev.lat, prev.lng, view.lat, view.lng) : 999;
      const keepPlace = prev?.place && movedKm < 4 ? prev.place : undefined;
      const isManualMove = Boolean(prev?.manual) || movedKm > 0.35;
      localStore.write(STORAGE_KEYS.lastLocation, {
        lat: Number(view.lat.toFixed(5)),
        lng: Number(view.lng.toFixed(5)),
        zoom: Number(view.zoom.toFixed(2)),
        ...(keepPlace ? { place: keepPlace } : {}),
        manual: isManualMove,
      });
    }, 500);
  }, []);

  const searchAreaSeqRef = useRef(0);
  const handleSearchThisArea = async () => {
    if (!mapViewCenter) return;
    const seq = ++searchAreaSeqRef.current;
    const center = mapViewCenter;
    const zoom = Number(mapViewZoomRef.current.toFixed(2));
    viewTakenRef.current = true;
    setSearchAreaOverride(center);
    setUserLocation(center);
    setSearchQuery('');
    const place = await reverseGeocodeFinland(center.lat, center.lng);
    if (seq !== searchAreaSeqRef.current) return;
    setLocationPlace(place);
    localStore.write(STORAGE_KEYS.lastLocation, {
      lat: Number(center.lat.toFixed(5)),
      lng: Number(center.lng.toFixed(5)),
      zoom,
      place,
      manual: true,
    });
    void ensureLocalStationsNear(center.lat, center.lng);
    say(`Asemat alueella: ${place.label}`, `Showing stations near ${place.label}`);
  };

  /** A place picked in the search over the map */
  const handlePickPlace = (place: CityHub) => {
    viewTakenRef.current = true;
    go({ tab: 'map', stationId: null });
    setSheetStop((stop) => (stop === 'full' ? 'half' : stop));
    const coords = { lat: place.lat, lng: place.lng };
    const resolved: ResolvedPlace = { label: place.name, city: place.name };
    mapViewZoomRef.current = 12.2;
    setSearchAreaOverride(coords);
    setUserLocation(coords);
    setLocationPlace(resolved);
    setLocationMode((prev) => (prev === 'gps' ? 'gps' : 'approx'));
    localStore.write(STORAGE_KEYS.lastLocation, {
      lat: place.lat,
      lng: place.lng,
      zoom: 12.2,
      place: resolved,
      manual: true,
    });
    setSearchQuery('');
    setFocusTarget({ lat: place.lat, lng: place.lng, zoom: 12.2, ts: Date.now() });
    void ensureLocalStationsNear(place.lat, place.lng);
  };

  const handlePhoneTab = (id: ActiveTab) => {
    // The map's own button, pressed on the map: show more of the map
    if (id === 'map' && activeTab === 'map' && !selectedStationId) setSheetStop('low');
    openTab(id);
  };

  /** Opens a tab so that it can be seen: the panel can be collapsed or covered. */
  const openTab = useCallback((id: ActiveTab) => {
    // On a phone the station covers the page
    go(isWide ? { tab: id } : { tab: id, stationId: null });
    setPanelCollapsed(false);
  }, [go, isWide]);

  const openDriverProfile = useCallback(
    (handle: string) => {
      if (activeTab !== 'driver') driverReturnTabRef.current = activeTab;
      go({ tab: 'driver', stationId: null, driverHandle: handle });
      setPanelCollapsed(false);
    },
    [activeTab, go]
  );

  const handleRailTabClick = (id: ActiveTab) => {
    if (activeTab === id) {
      setPanelCollapsed((c) => !c);
    } else {
      openTab(id);
    }
  };

  const syncAppToCar = (car: CarProfile) => {
    manualFuelRef.current = false;
    manualEvChargeRef.current = false;
    if (
      selectedStationId &&
      ((car.fuelType !== 'EV' && selectedStationId.startsWith('ev-')) ||
        (car.fuelType === 'EV' && !selectedStationId.startsWith('ev-')))
    ) {
      go({ stationId: null });
    }
    setFuelType(car.fuelType);
    setEvChargeMode(car.evChargeType ?? 'DC');
  };

  const handleSelectCar = (id: string) => {
    const car = cars.find((c) => c.id === id);
    if (!car) return;
    updateGarage({ activeCarId: id });
    syncAppToCar(car);
    showToast(`${carTitle(car, lang)} · ${fuelShortLabel(car.fuelType, lang)}`);
  };

  const handleSelectStation = (id: string) => {
    go({ stationId: id });
    lookAtStation(id);
  };

  const lookAtStation = (id: string) => {
    viewTakenRef.current = true;
    setStationStop('half');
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

  const showStationOnMap = (id: string) => {
    go({ tab: 'map', stationId: id });
    setPanelCollapsed(false);
    lookAtStation(id);
  };

  const handleToggleBrand = (brand: StationBrand) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const handleTogglePerk = (perk: StationPerk) => {
    const turningOn = !requiredPerks.includes(perk);
    setRequiredPerks((prev) =>
      prev.includes(perk) ? prev.filter((p) => p !== perk) : [...prev, perk]
    );
    if (perk === 'ev_fast') {
      if (turningOn) {
        setFuelType('EV');
      } else if (fuelType === 'EV' && activeCar.fuelType !== 'EV') {
        setFuelType(activeCar.fuelType);
      }
    }
  };

  const routeRequest = useRef(0);
  const handleBuildRoute = useCallback(
    async (from: CityHub, to: CityHub, maxDetourKm: number) => {
      viewTakenRef.current = true;
      const request = ++routeRequest.current;
      setIsLoadingRoute(true);
      const { fetchRoadRoute } = await import('./services/routeAndOsm');
      const route = await fetchRoadRoute(from, to, maxDetourKm);
      // Only the route that was asked for last counts
      if (request !== routeRequest.current) return;
      setIsLoadingRoute(false);
      setActiveRoute(route);
      setRouteSegment('any');
      setRouteRangeKm(null);
      setRecentRoutes((prev) => {
        const entryId = `${from.name.toLowerCase()}__${to.name.toLowerCase()}`;
        const next: SavedRouteEntry = { id: entryId, from, to, maxDetourKm };
        return [next, ...prev.filter((r) => r.id !== entryId)].slice(0, 4);
      });
      showToast(`${from.name} → ${to.name} (${route.isLiveOsrm ? '' : '~'}${formatKm(route.distanceKm, lang)})`);
    },
    [lang, showToast]
  );

  const handleClearRoute = () => {
    routeRequest.current++;
    setIsLoadingRoute(false);
    setActiveRoute(null);
    setRouteSegment('any');
    setRouteRangeKm(null);
    setRoutePerks([]);
    say('Reitti tyhjennetty', 'Cleared route');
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
      const { fetchOsmStationsNear } = await import('./services/routeAndOsm');
      const found = await fetchOsmStationsNear(lat, lng, 14_000);
      const known = [...((await stationList.load()) ?? NO_STATIONS), ...extraOsmStations];
      const added = found.filter((osm) => !known.some((s) => isSameStation(s, osm)));
      addOsmStations(added);
      if (added.length > 0) {
        say(
          `Lisätty ${added.length} ${added.length === 1 ? 'uusi asema' : 'uutta asemaa'} OpenStreetMapista`,
          `Added ${added.length} new ${added.length === 1 ? 'station' : 'stations'} from OpenStreetMap`
        );
      } else {
        say('Kaikki alueen asemat ovat jo kartalla', 'All stations in this area are already on the map');
      }
    } catch {
      say(
        'OpenStreetMap ei vastaa juuri nyt. Yritä hetken kuluttua uudelleen.',
        'OpenStreetMap is not answering right now. Try again in a moment.'
      );
    } finally {
      setIsSyncingOsm(false);
    }
  };

  const askToSignIn = useCallback((reason: AuthGateReason, stationId?: string | null) => {
    setPendingReport(reason === 'report' ? { stationId: stationId ?? null, signedIn: false } : null);
    setAuthDialogReason(reason);
    setAuthDialogOpen(true);
  }, []);

  const closeAuthDialog = () => {
    setAuthDialogOpen(false);
    // Closed without signing in: the report is not wanted any more
    setPendingReport((p) => (p?.signedIn ? p : null));
  };

  const requireVerifiedAuth = useCallback(
    (reason: AuthGateReason, stationId?: string | null): boolean => {
      if (!account) {
        askToSignIn(reason, stationId);
        return false;
      }
      if (!account.emailVerified) {
        openTab('settings');
        sayServerError('email_not_verified');
        return false;
      }
      return true;
    },
    [account, askToSignIn, openTab, sayServerError]
  );

  /** Says why the server refused something. A sign-in that has ended can be renewed right away. */
  const explainRefusal = (code: string, reason: AuthGateReason, stationId?: string) => {
    sayServerError(code);
    if (code !== 'auth_required') return;
    void driverStore.load().catch(() => {});
    askToSignIn(reason, stationId);
  };

  const openReportFlow = useCallback(
    (stationId: string | null) => {
      if (stationId && extraOsmStations.some((s) => s.id === stationId)) {
        sayServerError('station_not_found');
        return;
      }
      const isFeedEv =
        stationId !== null &&
        stations.some(
          (s) => s.id === stationId && s.isEvFeed && s.prices.EV?.source === 'station_feed'
        );
      setReportStationId(isFeedEv ? null : stationId);
      setReportOpen(true);
      if (gpsFix) {
        // The app may have been opened at home, before the drive to the station
        navigator.geolocation.getCurrentPosition(
          ({ coords }) =>
            setGpsFix({
              lat: coords.latitude,
              lng: coords.longitude,
              at: Date.now(),
              accuracyM: Number.isFinite(coords.accuracy) ? coords.accuracy : undefined,
            }),
          () => {},
          { enableHighAccuracy: true, timeout: 15_000 }
        );
      }
    },
    [extraOsmStations, stations, gpsFix, sayServerError]
  );

  // Go on with the report that needed the sign-in
  useEffect(() => {
    if (!pendingReport?.signedIn || !account) return;
    setPendingReport(null);
    openReportFlow(pendingReport.stationId);
  }, [pendingReport, account, openReportFlow]);

  // Desktop keyboard shortcuts (lazy-loaded on first keydown — zero startup bytes)
  useEffect(() => {
    if (!isWide) return;
    let modPromise: Promise<typeof import('./engine/shortcuts')> | null = null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''))) return;
      if (e.key === '/') e.preventDefault();
      if (!modPromise) modPromise = import('./engine/shortcuts');
      void modPromise.then((mod) => {
        if (!mod.shouldHandleShortcutEvent(e)) return;
        const res = mod.shortcutStep(shortcutStateRef.current, e.key);
        shortcutStateRef.current = res.state;
        if (res.tab) {
          e.preventDefault();
          openTab(res.tab);
        } else if (res.action === 'report') {
          e.preventDefault();
          openReportFlow(selectedStationId);
        } else if (res.action === 'help') {
          e.preventDefault();
          setShortcutsOpen(true);
        } else if (res.action === 'search') {
          e.preventDefault();
          openTab('map');
          setExperienceMode('pro');
          window.setTimeout(() => {
            (document.getElementById('station-search') as HTMLInputElement | null)?.focus();
          }, 40);
        }
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isWide, openTab, openReportFlow, selectedStationId]);

  /**
   * Shows what the driver earned, with everything reached by it. `onlyNews` is for small gains that
   * a message has already told: then only a new level, badge or the like is shown.
   */
  const celebrate = async (
    event: Omit<XpCelebrationEvent, 'id' | 'unlockedBadges'>,
    { stationId, onlyNews = false }: { stationId?: string; onlyNews?: boolean } = {}
  ) => {
    const loaded = await withTimeout(Promise.all([loadMayors(), driverStore.refreshDriver()]), 3000).then(
      ([mayors]) => mayors,
      () => null
    );
    const mayors = loaded ?? liveMayors ?? {};
    const mayorsBefore = liveMayors ?? mayors;
    const progress = describeProgress(
      { stats: driverStats, crowns: countUserHeldCrowns(mayorsBefore) },
      {
        stats: rollStatsToNow(driverStore.getState().stats),
        crowns: countUserHeldCrowns(mayors),
      },
      lang
    );
    const tookCrown =
      stationId !== undefined &&
      mayors[stationId]?.isMine === true &&
      mayorsBefore[stationId]?.isMine !== true;
    const isNews =
      progress.leveledUp ||
      progress.promotedTier !== undefined ||
      progress.completedQuests.length > 0 ||
      progress.unlockedBadges.length > 0 ||
      tookCrown;
    if (onlyNews && !isNews) return;

    const celebKind = isNews || event.newTownUnlocked ? 'major' : 'xp';
    void import('./engine/soundFx').then((m) => m.playCelebrationFeedback(celebKind, soundEnabled));
    const title = tookCrown
      ? lang === 'fi'
        ? 'Olet nyt aseman kuningas!'
        : 'Station crown claimed!'
      : progress.promotedLabel
      ? lang === 'fi'
        ? `Ylennys: ${progress.promotedLabel}!`
        : `Promoted to ${progress.promotedLabel}!`
      : event.title;
    setCelebration({
      id: Date.now(),
      ...event,
      ...progress,
      title,
      claimedMayorStation: tookCrown ? stationId : undefined,
    });
  };

  const handleToggleStationPerk = async (stationId: string, perk: StationPerk) => {
    if (!requireVerifiedAuth('perk')) return;
    const answer = await toggleStationPerk(stationId, perk);
    if (!answer.ok) {
      explainRefusal(answer.error, 'perk');
      // The change may have been saved although its answer was lost
      if (answer.error === 'no_answer') live.refresh();
      return;
    }
    live.setStationPerks(stationId, answer.perks);
    const fi = TRANSLATIONS.fi.perkLabels[perk];
    const en = TRANSLATIONS.en.perkLabels[perk];
    if (answer.perks.includes(perk)) say(`Lisätty: ${fi}`, `Confirmed: ${en}`);
    else say(`Poistettu: ${fi}`, `Removed: ${en}`);
  };

  const handleToggleFavorite = (stationId: string) => {
    const next = toggleFavorite(favoriteStationIds, stationId);
    if (next === 'full') {
      say(
        `Suosikkeja voi olla ${MAX_FAVORITES}. Poista ensin jokin niistä.`,
        `You can have ${MAX_FAVORITES} favorites. Remove one of them first.`
      );
      return;
    }
    updateGarage({ favoriteStationIds: next });
    if (next.includes(stationId)) say('Lisätty suosikkiasemiin ★', 'Saved to favorite stations ★');
    else say('Poistettu suosikeista', 'Removed from favorites');
  };

  const handleShareDeal = async (item: EvaluatedStation) => {
    const url = stationLink(window.location.origin, item.station.id, item.fuelType);
    const name = getCleanStationTitle(item.station);
    const fuelLabel = fuelShortLabel(item.fuelType, lang);
    // The price on the sign: the driver's own discounts do not apply to the receiver
    const price = formatPriceNum(item.pumpPrice, lang);
    const unit = item.fuelType === 'EV' ? '€/kWh' : '€/L';
    const text = item.hasPrice
      ? lang === 'fi'
        ? `${name} (${item.station.city}) — ${fuelLabel} nyt ${price} ${unit} BensaTutkassa!`
        : `${name} (${item.station.city}) — ${fuelLabel} is ${price} ${unit} on BensaTutka!`
      : lang === 'fi'
      ? `${name} (${item.station.city}) BensaTutkassa`
      : `${name} (${item.station.city}) on BensaTutka`;

    if (navigator.share) {
      try {
        await navigator.share({ title: `BensaTutka · ${name}`, text, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return; // closed by the driver
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      say('Hintalinkki kopioitu', 'Price link copied');
    } catch {
      say('Linkkiä ei voitu kopioida', 'The link could not be copied');
    }
  };

  const handleChangeAvatar = async (image: Blob | null) => {
    if (!account) return askToSignIn('general');
    try {
      driverStore.updateAccount({ avatarDataUrl: await saveAvatar(account.id, image) });
    } catch {
      say(
        'Kuvaa ei voitu tallentaa. Tarkista yhteys ja yritä uudelleen.',
        'The photo could not be saved. Check your connection and try again.'
      );
      return;
    }
    void loadLeaderboard().catch(() => {});
    if (image) say('Profiilikuva päivitetty!', 'Profile photo updated!');
    else say('Profiilikuva poistettu', 'Profile photo removed');
  };

  const handleChangeHandle = async (handle: string) => {
    if (!account) return 'failed';
    const result = await saveHandle(account.id, handle);
    if (result === 'ok') {
      driverStore.updateAccount({ handle });
      void loadLeaderboard().catch(() => {});
      say(`Nimimerkki päivitetty: ${handle}`, `Driver handle updated to ${handle}`);
    }
    return result;
  };

  const handleSignOut = async () => {
    say('Kirjaudutaan ulos…', 'Signing out…');
    if (!(await driverStore.signOut())) {
      const signOutAnyway = window.confirm(
        lang === 'fi'
          ? 'Viimeisimpiä muutoksiasi ei saatu tallennettua tilillesi. Ne katoavat, jos kirjaudut ulos nyt. Kirjaudutaanko silti ulos?'
          : 'Your latest changes could not be saved to your account. They will be lost if you sign out now. Sign out anyway?'
      );
      if (!signOutAnyway) return;
      await driverStore.signOut({ loseUnsaved: true });
    }
    clearQueuedChecks(localStore, STORAGE_KEYS.pendingChecks);
    say('Kirjauduttu ulos', 'Signed out');
  };

  const handleAddFillUpLog = async (entry: Omit<FillUpLog, 'id' | 'loggedAt'>) => {
    const { sent, xp } = await driverStore.addFillUp(entry);
    const ev = entry.fuelType === 'EV';
    if (!account) {
      say(
        ev ? 'Lataus kirjattu tälle laitteelle' : 'Tankkaus kirjattu tälle laitteelle',
        ev ? 'Charge saved on this device' : 'Fill-up saved on this device'
      );
    } else if (!sent) {
      say(
        ev
          ? 'Lataus on tallessa tällä laitteella. Se lähetetään tilillesi, kun yhteys toimii.'
          : 'Tankkaus on tallessa tällä laitteella. Se lähetetään tilillesi, kun yhteys toimii.',
        ev
          ? 'Charge saved on this device. It will be sent to your account when the connection works.'
          : 'Fill-up saved on this device. It will be sent to your account when the connection works.'
      );
    } else if (xp === 0) {
      say(ev ? 'Lataus kirjattu' : 'Tankkaus kirjattu', ev ? 'Charge logged' : 'Fill-up logged');
    } else {
      void celebrate({
        xpGained: xp,
        title: ev
          ? lang === 'fi'
            ? 'Lataus kirjattu!'
            : 'Charge logged!'
          : lang === 'fi'
          ? 'Tankkaus kirjattu!'
          : 'Fill-up logged!',
        subtitle: `${entry.stationName} · ${formatDecimal(entry.liters, 1, lang)} ${
          ev ? 'kWh' : 'L'
        } (${formatEur(entry.totalEur, lang)})`,
        reasons: [],
      });
    }
  };

  const handleDeleteFillUpLog = async (id: string) => {
    try {
      await driverStore.removeFillUp(id);
    } catch {
      say(
        'Merkintää ei voitu poistaa. Tarkista yhteys ja yritä uudelleen.',
        'The entry could not be deleted. Check your connection and try again.'
      );
    }
  };

  const handleQuickLogFillUp = (item: EvaluatedStation) => {
    const liters = effectiveCar.typicalFillLiters;
    return handleAddFillUpLog({
      carId: activeCar.id,
      // The database does not know stations that only OpenStreetMap has
      stationId: item.station.isOsmLive ? undefined : item.station.id,
      stationName: getCleanStationTitle(item.station),
      fuelType: item.fuelType,
      liters,
      pricePerLiter: Number(item.effectivePrice.toFixed(3)),
      totalEur: Number((liters * item.effectivePrice).toFixed(2)),
      savedVsMedianEur: Number(Math.max(0, item.netSavingsVsLocalMedianEur).toFixed(2)),
    });
  };

  const checkQueueFlusherRef = useRef<ReturnType<typeof createCheckQueueFlusher> | null>(null);
  if (!checkQueueFlusherRef.current) {
    checkQueueFlusherRef.current = createCheckQueueFlusher({
      store: localStore,
      key: STORAGE_KEYS.pendingChecks,
      send: (queuedReq) => checkPrices(queuedReq),
    });
  }

  useEffect(() => {
    const driverId = account?.id;
    if (!driverId) return;

    const runFlush = async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const summary = await checkQueueFlusherRef.current!.flush(driverId);
      if (summary.stationIds.length > 0) {
        for (const sid of new Set(summary.stationIds)) {
          void live.refreshStation(sid);
        }
        void driverStore.refreshDriver().catch(() => {});
        void loadLeaderboard().catch(() => {});
        say(
          summary.sent === 1
            ? 'Tallennettu hintatarkistus lähetettiin.'
            : `${summary.sent} tallennettua hintatarkistusta lähetettiin.`,
          summary.sent === 1
            ? 'Your saved price check was sent.'
            : `${summary.sent} saved price checks were sent.`
        );
      }
      if (summary.expired > 0) {
        say(
          'Odottanut hintatarkistus vanheni yli 30 minuutissa eikä sitä voitu enää lähettää.',
          'A saved price check expired after 30 minutes and could no longer be sent.'
        );
      }
    };

    void runFlush();
    const onOnline = () => void runFlush();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void runFlush();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [account?.id, live, loadLeaderboard, say]);

  const isGuestReporter = !account || !account.emailVerified;

  const handleCheck = async (
    req: PriceCheckRequest,
    meta: { primaryFuelType: FuelType; station: Station }
  ): Promise<{ message: string | null; changedFuels?: FuelType[] }> => {
    if (isGuestReporter) {
      const guestAnswer = await submitGuestPrices(req);
      void live.refreshStation(req.stationId);
      if (!guestAnswer.ok) {
        const { describeServerError } = await import('./engine/serverMessages');
        const problem = describeServerError(guestAnswer.error, lang);
        if (!reportOpenRef.current) showToast(problem);
        return { message: problem };
      }
      setReportOpen(false);
      setDismissedPrompt({ stationId: req.stationId, at: Date.now() });
      setFuelType(meta.primaryFuelType);
      handleSelectStation(req.stationId);
      say(
        'Kiitos! Hinta päivitetty. Luo ilmainen tili, niin keräät myös pisteitä ja asemakruunuja.',
        'Thanks! Price updated. Create a free account to also earn XP and station crowns.'
      );
      return { message: null };
    }

    const seenAt = new Date().toISOString();
    const answer = await checkPrices(req);
    void live.refreshStation(req.stationId);

    if (!answer.ok) {
      if (answer.error === 'auth_required') {
        setReportOpen(false);
        explainRefusal('auth_required', 'report', req.stationId);
        return { message: null };
      }
      if (answer.error === 'no_answer' && account) {
        enqueueCheck(localStore, STORAGE_KEYS.pendingChecks, {
          driverId: account.id,
          seenAt,
          request: {
            stationId: req.stationId,
            checks: req.checks,
            atStation: req.atStation,
            photo: req.photo,
          },
        });
        setReportOpen(false);
        setDismissedPrompt({ stationId: req.stationId, at: Date.now() });
        say(
          'Ei yhteyttä. Vastauksesi on tallessa ja lähetetään, kun yhteys toimii.',
          'No connection. Your answer is saved and will be sent when the connection works.'
        );
        return { message: null };
      }
      void driverStore.refreshDriver().catch(() => {});
      const { describeServerError } = await import('./engine/serverMessages');
      const problem = describeServerError(answer.error, lang);
      if (!reportOpenRef.current) showToast(problem);
      return { message: problem };
    }

    const changedFuels = answer.lines
      .filter((line) => line.result === 'price_changed')
      .map((line) => line.fuelType);
    if (changedFuels.length > 0) {
      await live.refreshStation(req.stationId);
      return {
        changedFuels,
        message:
          lang === 'fi'
            ? 'Joku ehti päivittää hinnan juuri ennen sinua. Tarkista uusi hinta ja yritä uudelleen.'
            : 'Someone updated the price just before you. Check the new price and try again.',
      };
    }

    if (
      answer.lines.length > 0 &&
      answer.lines.every((line) => line.result === 'not_at_station')
    ) {
      return {
        message:
          lang === 'fi'
            ? '”Kaikki oikein” lasketaan vain asemalla.'
            : '"All are right" only counts at the station.',
      };
    }

    setReportOpen(false);
    setDismissedPrompt({ stationId: req.stationId, at: Date.now() });
    setFuelType(meta.primaryFuelType);
    handleSelectStation(req.stationId);
    setOwnReportCount((n) => n + 1);
    void loadLeaderboard().catch(() => {});
    void loadWeeklyTasks().catch(() => {});
    if (activeTab === 'points') void loadXpEvents().catch(() => {});

    const stationLabel = getCleanStationTitle(meta.station);
    const { summarizeEarned } = await import('./engine/points');
    const pointLines = summarizeEarned(answer.earned, lang);
    const hasSummary = answer.points > 0 || answer.waiting > 0 || answer.dailyLimit;
    if (!hasSummary) {
      say('Kiitos tarkistuksesta!', 'Thank you!');
      return { message: null };
    }

    void celebrate(
      {
        xpGained: answer.points,
        title: lang === 'fi' ? 'Kiitos!' : 'Thank you!',
        subtitle: stationLabel,
        reasons: [],
        pointLines,
        waitingPoints: answer.waiting,
        dailyLimitReached: answer.dailyLimit,
        newTownUnlocked: answer.newTown ?? undefined,
        isBounty: answer.wasOld,
      },
      { stationId: req.stationId }
    );
    return { message: null };
  };

  const handleToggleNotifications = async (on: boolean) => {
    const save = (browserNotificationsEnabled: boolean) =>
      updateGarage((g) => ({ alertSettings: { ...g.alertSettings, browserNotificationsEnabled } }));
    if (!on) {
      save(false);
      say('Ilmoitukset pois päältä', 'Notifications off');
      return;
    }
    if (!('Notification' in window)) {
      say('Tämä selain ei tue ilmoituksia.', 'This browser does not support notifications.');
      return;
    }
    if ((await Notification.requestPermission()) === 'granted') {
      save(true);
      say('Ilmoitukset päällä', 'Notifications on');
    } else {
      say('Selain ei antanut lupaa ilmoituksiin.', 'The browser did not allow notifications.');
    }
  };

  const handleTogglePureWallet = () => {
    setPureWalletMath(!pureWalletMath);
    if (pureWalletMath && activeCar.hourlyTimeValueEur === 0) {
      say(
        'Ajoajan arvo on 0 €/h. Muuta sitä autotallissa.',
        'Your driving time value is €0/h. Change it in the garage.'
      );
    }
  };

  const handleResetPreferences = () => {
    driverStore.resetGarage();
    setExtraOsmStations([]);
    setActiveRoute(null);
    go({ stationId: null });
    setMapLayerMode('standard');
    setEasyRead(false);
    setHideSuspectedTrolls(false);
    setExperienceMode('simple');
    setPureWalletMath(true);
    setFillScale('full');
    setHasExplicitLang(false);
    const detectedLang = detectBrowserLanguage();
    setLangState(detectedLang);
    localStore.remove(STORAGE_KEYS.lang);
    applyTheme('system');
    void import('./engine/appearance').then((m) => m.clearStoredAppearance()).catch(() => {});
    showToast(detectedLang === 'fi' ? 'Asetukset palautettu' : 'Preferences reset');
  };

  const [loungeUnread, setLoungeUnread] = useState(false);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  useEffect(() => {
    if (activeTab === 'lounge') setLoungeUnread(false);
  }, [activeTab]);

  // Lazy unread indicator for Driver Lounge (0 kB startup cost; listens via Realtime pulse)
  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | null = null;
    const readSeen = () => {
      try {
        return Number(localStorage.getItem('bensatutka:lounge-last-seen-id') || '0') || 0;
      } catch {
        return 0;
      }
    };
    const timer = window.setTimeout(() => {
      void import('./services/chatDb').then(async ({ fetchLatestChatMessageId, subscribeChatPulse }) => {
        if (cancelled) return;
        const latest = await fetchLatestChatMessageId();
        if (cancelled) return;
        const seen = readSeen();
        if (latest && seen > 0 && latest > seen && activeTabRef.current !== 'lounge') {
          setLoungeUnread(true);
        }
        unsub = subscribeChatPulse(({ latestMessageId }) => {
          if (cancelled || activeTabRef.current === 'lounge') return;
          if (latestMessageId > readSeen()) setLoungeUnread(true);
        });
      });
    }, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsub?.();
    };
  }, []);

  const navItems: Array<{ id: ActiveTab; label: string; Icon: PhosphorIcon; dot?: boolean }> = [
    { id: 'map', label: t.navExplore, Icon: GasPump },
    { id: 'route', label: t.navRoute, Icon: RoadHorizon, dot: Boolean(activeRoute) },
    { id: 'drive', label: lang === 'fi' ? 'Ajotila' : 'Drive', Icon: Lightning },
    { id: 'radar', label: t.navRadar, Icon: Gauge, dot: radarAnalysis.verdict === 'fill_now' },
    { id: 'ranks', label: t.navRanks, Icon: Trophy },
    { id: 'lounge', label: t.navLounge, Icon: ChatCircleDots, dot: loungeUnread },
    { id: 'discounts', label: t.navDiscounts, Icon: SealPercent },
    { id: 'garage', label: t.navGarage, Icon: CarProfileIcon },
  ];

  const favoriteEvaluated = useMemo(
    () =>
      favoriteStationIds
        .map((id) => allEvaluated.find((e) => e.station.id === id))
        .filter((e): e is EvaluatedStation => Boolean(e)),
    [favoriteStationIds, allEvaluated]
  );

  const dismissCelebration = useCallback(() => setCelebration(null), []);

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
  // Phones: the map with a sheet over it, or beside the list. Other pages take all the room.
  const isRouteForm = activeTab === 'route' && !activeRoute;
  const showsMap =
    selectedStation !== null || activeTab === 'map' || (activeTab === 'route' && (layout !== 'phone' || !isRouteForm));
  const hasSheet = layout === 'phone' && showsMap;
  const phoneTop = easyRead ? LARGE_TEXT_TOP_PX : PHONE_TOP_PX;
  const cover = useMemo<MapCover>(() => {
    if (layout === 'wide') return { ...NOT_COVERED, right: selectedStation ? STATION_PANEL_PX : 0 };
    if (layout === 'sideways') return { ...NOT_COVERED, top: SIDEWAYS_TOP_PX };
    const stop = selectedStation ? stationStop : sheetStop;
    const heights = sheetHeights(bodyHeight, phoneTop, easyRead);
    return { ...NOT_COVERED, top: phoneTop, bottom: heights[stop === 'full' ? 'half' : stop] };
  }, [layout, selectedStation !== null, stationStop, sheetStop, bodyHeight, phoneTop, easyRead]);
  const pagesOfMe: Partial<Record<ActiveTab, string>> = {
    points: lang === 'fi' ? 'Pisteet' : 'Points',
    garage: t.navGarage,
    discounts: t.navDiscounts,
    radar: t.navRadar,
    settings: t.navSettings,
  };
  const pageOfMe = isWide ? undefined : pagesOfMe[activeTab];

  return (
    <div className="bt-frame flex flex-col sideways:flex-row overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Classic, Calm Top Header — 3 airy balanced zones */}
      {isWide && (
      <header className="shrink-0 z-30 relative flex items-center justify-between gap-2 lg:gap-4 px-3 lg:px-5 h-[60px] bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
        {/* Left: Quiet Brand Identity + Subtle Location */}
        <div className="flex items-center gap-2 lg:gap-3.5 min-w-0 shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            <BensaTutkaLogo size={24} />
            <span className="hidden lg:inline font-semibold text-[15px] tracking-[-0.015em] text-[var(--text-primary)]">
              BensaTutka
            </span>
          </div>

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-4 bg-[var(--border-subtle)]"
          />

          <button
            type="button"
            onClick={handleRequestGps}
            className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2 rounded-md text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer max-w-[120px] lg:max-w-[200px]"
            title={
              lang === 'fi'
                ? 'Paikanna uudelleen'
                : 'Find my location again'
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

        {/* Center: Classic Borderless Fuel Grade Tabs with Safe Centering & Crisp Underline */}
        {(() => {
          const headerFuels: FuelType[] =
            showExtraFuels || (EXTRA_FUELS.includes(fuelType) && fuelType !== 'EV')
              ? [...PRIMARY_FUELS, ...EXTRA_FUELS]
              : ([...PRIMARY_FUELS, 'EV'] as FuelType[]);
          const compactTabs = headerFuels.length > 5;
          return (
            <div
              role="group"
              data-scroll-x
              aria-label={lang === 'fi' ? 'Polttoaine tai lataus' : 'Fuel or charging'}
              className="flex-1 min-w-0 flex items-center gap-0.5 lg:gap-1 h-full overflow-x-auto no-scrollbar"
            >
              {headerFuels.map((f) => {
                const active = fuelType === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => handleSelectFuelType(f)}
                    aria-pressed={active}
                    className={`relative h-full first:ml-auto last:mr-auto ${
                      compactTabs ? 'px-2 lg:px-2.5' : 'px-2.5 lg:px-3.5'
                    } inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap text-[13px] transition-colors cursor-pointer ${
                      active
                        ? 'font-semibold text-[var(--text-primary)]'
                        : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                    }`}
                  >
                    <FuelIcon fuel={f} active={active} className="w-3.5 h-3.5 shrink-0" />
                    <span>{fuelShortLabel(f, lang)}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className={`absolute ${
                          compactTabs ? 'inset-x-2 lg:inset-x-2.5' : 'inset-x-2.5 lg:inset-x-3'
                        } bottom-0 h-[2px] rounded-full bg-[var(--accent-primary)]`}
                      />
                    )}
                  </button>
                );
              })}
              {!compactTabs && (
                <button
                  type="button"
                  onClick={() => handleToggleExtraFuels(true)}
                  aria-label={lang === 'fi' ? 'Näytä HVO, kaasu ja MPÖ' : 'Show HVO, biogas and red diesel'}
                  title={lang === 'fi' ? 'HVO, Kaasu, MPÖ' : 'HVO, Biogas, Red diesel'}
                  className="mr-auto px-2 h-8 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] shrink-0 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })()}

        {/* Right: Quiet Car Label · Driver Rank Pill · Report Action */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openTab('garage')}
            className="hidden xl:inline-flex items-center gap-2 px-2.5 h-9 rounded-lg text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title={lang === 'fi' ? 'Vaihda auto Autotallissa' : 'Switch vehicle in Garage'}
          >
            <Car className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <span>
              {carTitle(activeCar, lang)}
            </span>
          </button>

          {/* Signed-in Driver Rank Pill OR Clean Sign In Action */}
          {account ? (
            <button
              type="button"
              onClick={() => openTab('ranks')}
              title={
                lang === 'fi'
                  ? `${driverProgress.fullTierLabelFi} · ${driverProgress.xp} XP — avaa viikkolista ja merkit`
                  : `${driverProgress.fullTierLabelEn} · ${driverProgress.xp} XP — open leaderboard & badges`
              }
              className={`inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                activeTab === 'ranks'
                  ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/50 text-[var(--text-primary)]'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-primary)]'
              }`}
            >
              {account.avatarDataUrl ? (
                <img
                  src={account.avatarDataUrl}
                  alt=""
                  width={20}
                  height={20}
                  className="w-5 h-5 rounded-full object-cover shrink-0 border border-[var(--border-subtle)]"
                />
              ) : (
                <Trophy size={16} weight="duotone" className="text-[var(--accent-text)] shrink-0" />
              )}
              <span className="font-telemetry">LVL {driverProgress.level}</span>
              <span className="hidden lg:inline font-telemetry text-[12px] text-[var(--text-muted)] font-semibold">
                {driverProgress.xp} XP
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => askToSignIn('general')}
              className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 h-9 rounded-lg text-xs font-semibold border transition-colors cursor-pointer bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-primary)]"
            >
              <SignInIcon size={15} weight="bold" className="text-[var(--accent-text)]" />
              <span>{lang === 'fi' ? 'Kirjaudu' : 'Sign in'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openReportFlow(selectedStationId)}
            aria-label={t.reportPrice}
            className="inline-flex items-center gap-1.5 px-2.5 lg:px-3.5 h-9 rounded-lg text-[13px] font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
            <span className="hidden lg:inline">{t.reportPrice}</span>
            <span className="inline lg:hidden">{lang === 'fi' ? 'Ilmoita' : 'Report'}</span>
          </button>
        </div>
      </header>
      )}

      <div className="flex-1 flex flex-col min-w-0 min-h-0">

      {alertBanner && (
        <div
          role="alert"
          className={`shrink-0 z-20 flex items-center justify-between gap-3 px-4 py-2.5 text-white text-xs ${
            alertBanner.isGoodNews ? 'bg-[#166534]' : 'bg-[#B91C1C]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {alertBanner.isGoodNews ? (
              <TrendingDown className="w-4 h-4 shrink-0" />
            ) : (
              <Flame className="w-4 h-4 shrink-0" />
            )}
            <div className="min-w-0 leading-snug">
              <strong className="font-bold mr-1.5">{alertBanner.title}</strong>
              <span>{alertBanner.message}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {alertBanner.stationId && (
              <button
                type="button"
                onClick={() => {
                  showStationOnMap(alertBanner.stationId!);
                  priceAlerts.close();
                }}
                className="px-2.5 py-1 rounded-md bg-white text-[#111827] font-semibold hover:brightness-95 cursor-pointer"
              >
                {lang === 'fi' ? 'Avaa asema' : 'Open station'}
              </button>
            )}
            <button
              type="button"
              onClick={priceAlerts.close}
              aria-label={lang === 'fi' ? 'Sulje hälytys' : 'Dismiss alert'}
              className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Responsive Split Body */}
      <div ref={bodyRef} className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Desktop Left Navigation Rail — Premium Phosphor Duotone Cockpit Rail */}
        {isWide && (
        <nav
          aria-label={lang === 'fi' ? 'Päävalikko' : 'Primary navigation'}
          className="flex flex-col items-center justify-between gap-2 overflow-hidden w-[88px] shrink-0 py-2.5 xl:py-3.5 px-2 bg-[var(--bg-surface)] border-r border-[var(--border-subtle)]"
        >
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col items-center gap-1 w-full">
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
                  className={`group relative shrink-0 flex flex-col items-center justify-center gap-1 w-full py-2 xl:py-2.5 px-1 rounded-xl text-[12px] tracking-[0.01em] border transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-sm)]'
                      : 'border-transparent text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <Icon
                    size={21}
                    weight={isActive ? 'duotone' : 'regular'}
                    className={`transition-colors ${
                      isActive
                        ? 'text-[var(--accent-text)]'
                        : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
                    }`}
                  />
                  <span className="leading-[1.3] truncate max-w-full">{label}</span>
                  {dot && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-2.5 w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Quiet balanced footer — Dedicated Settings & Driver Account (always pinned in view) */}
          <div className="shrink-0 w-full pt-2 border-t border-[var(--border-subtle)] flex flex-col items-center">
            <button
              type="button"
              onClick={() => handleRailTabClick('settings')}
              aria-current={activeTab === 'settings' && !panelCollapsed ? 'page' : undefined}
              className={`group relative flex flex-col items-center justify-center gap-1 w-full py-2 xl:py-2.5 px-1 rounded-xl text-[12px] tracking-[0.01em] border transition-colors duration-150 cursor-pointer ${
                activeTab === 'settings' && !panelCollapsed
                  ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-sm)]'
                  : 'border-transparent text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <GearSix
                size={21}
                weight={activeTab === 'settings' && !panelCollapsed ? 'duotone' : 'regular'}
                className={
                  activeTab === 'settings' && !panelCollapsed
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] transition-colors'
                }
              />
              <span className="leading-[1.3] truncate max-w-full">{t.navSettings}</span>
            </button>
          </div>
        </nav>
        )}

        {/* The page: a panel beside the map, on an upright phone a sheet over it */}
        <main
          className={`${isWide && panelCollapsed ? 'hidden' : 'contents'} ${
            !isWide && selectedStation ? 'invisible' : ''
          }`}
        >
        <PhoneSheet
          isSheet={hasSheet}
          stop={sheetStop}
          onStop={setSheetStop}
          frame={bodyHeight}
          top={phoneTop} largeText={easyRead}
          title={
            bestStation && sheetStop === 'low' ? (
              <>
                <span className="text-[13px] font-semibold truncate" data-may-cut>
                  {getCleanStationTitle(bestStation.station)}
                </span>
                <span className="shrink-0 text-[15px] font-bold font-telemetry text-[var(--accent-text)]">
                  {formatPriceNum(bestStation.effectivePrice, lang)}{' '}
                  {bestStation.fuelType === 'EV' ? '€/kWh' : '€/L'}
                </span>
              </>
            ) : (
              <span className="text-[13px] font-semibold">
                {allStations ? t.nearbyStations(nearbyCount) : loadingStations}
              </span>
            )
          }
          className={
            hasSheet
              ? ''
              : `min-h-0 shrink-0 overflow-hidden border-r border-[var(--border-subtle)] ${
                  showsMap || isWide ? 'w-full sideways:w-[45%] wide:w-[396px] wide:lg:w-[416px]' : 'w-full'
                }`
          }
          lang={lang}
        >
          {layout === 'sideways' && showsMap && (
            <FuelTabs
              fuelType={fuelType}
              showExtraFuels={showExtraFuels}
              onShowExtraFuels={!showExtraFuels ? () => handleToggleExtraFuels(true) : undefined}
              evChargeMode={evChargeMode}
              onChangeEvChargeMode={handleSelectEvChargeMode}
              lang={lang}
              onChange={handleSelectFuelType}
              className="shrink-0 border-b border-[var(--border-subtle)]"
            />
          )}
          {pageOfMe && (
            <div className="shrink-0 flex items-center gap-1 px-1 border-b border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => go({ tab: 'me' })}
                aria-label={lang === 'fi' ? 'Takaisin omalle sivulle' : 'Back to your page'}
                className="w-11 h-11 inline-flex items-center justify-center cursor-pointer"
              >
                <CaretLeft size={20} weight="bold" />
              </button>
              <span className="text-[15px] font-bold">{pageOfMe}</span>
            </div>
          )}

          <div
            className={`flex-1 min-h-0 ${
              activeTab === 'lounge'
                ? 'flex flex-col overflow-hidden'
                : 'overflow-y-auto overscroll-contain'
            }`}
          >
            {live.status === 'offline' && activeTab !== 'garage' && activeTab !== 'settings' && (
              <ConnectionNotice hasPrices={livePriceCount > 0} onRetry={live.retry} lang={lang} />
            )}

            {!hasWhatItNeeds && (
              <LoadingNote
                problem={stationsProblem}
                waiting={loadingStations}
                lang={lang}
                onRetry={() => void stationList.load()}
              />
            )}

            {hasWhatItNeeds && activeTab === 'map' && (
              <>
                {/* Top Explore Mode Bar: Flat underline Simple/Pro + quiet summary pill with inline math drawer */}
                {!activeRoute && (
                  <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    <div className="px-4 pt-1.5 wide:pt-0 relative flex items-center justify-between gap-2">
                      <div
                        role="group"
                        aria-label={lang === 'fi' ? 'Näkymätila' : 'View mode'}
                        className="flex items-center gap-4"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setExperienceMode('simple');
                            setMathBarOpen(false);
                          }}
                          aria-pressed={experienceMode === 'simple'}
                          className={`relative inline-flex items-center gap-1.5 min-h-[46px] wide:min-h-[40px] text-xs font-semibold transition-colors cursor-pointer ${
                            experienceMode === 'simple'
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Lightning
                            size={14}
                            weight={experienceMode === 'simple' ? 'duotone' : 'regular'}
                            className={
                              experienceMode === 'simple' ? 'text-[var(--accent-text)]' : ''
                            }
                          />
                          <span>{lang === 'fi' ? 'Helppo' : 'Simple'}</span>
                          {experienceMode === 'simple' && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--accent-primary)]"
                            />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setExperienceMode('pro')}
                          aria-pressed={experienceMode === 'pro'}
                          className={`relative inline-flex items-center gap-1.5 min-h-[46px] wide:min-h-[40px] text-xs font-semibold transition-colors cursor-pointer ${
                            experienceMode === 'pro'
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <PhosphorSliders
                            size={14}
                            weight={experienceMode === 'pro' ? 'duotone' : 'regular'}
                            className={
                              experienceMode === 'pro' ? 'text-[var(--accent-text)]' : ''
                            }
                          />
                          <span>{lang === 'fi' ? 'Tarkka' : 'Pro'}</span>
                          {experienceMode === 'pro' && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--accent-primary)]"
                            />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setMathBarOpen((v) => !v)}
                        aria-expanded={mathBarOpen}
                        title={
                          fuelType === 'EV'
                            ? lang === 'fi'
                              ? 'Säädä latausmäärää ja kiertotien laskentaa'
                              : 'Adjust charge size and detour math'
                            : lang === 'fi'
                            ? 'Säädä tankkausmäärää ja kiertotien laskentaa'
                            : 'Adjust fill size and detour math'
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 min-h-[46px] wide:min-h-[36px] rounded-lg text-xs font-telemetry font-semibold transition-colors cursor-pointer shrink-0 ${
                          fillScale === 'half' || !pureWalletMath || mathBarOpen
                            ? 'text-[var(--accent-text)] hover:bg-[var(--bg-elevated)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <span>
                          {(() => {
                            const unit = fuelType === 'EV' ? 'kWh' : 'L';
                            return experienceMode === 'simple' && fillScale === 'full' && pureWalletMath
                              ? `${effectiveCar.typicalFillLiters} ${unit}`
                              : `${effectiveCar.typicalFillLiters} ${unit} · ${
                                  pureWalletMath ? '€' : lang === 'fi' ? '+Aika' : '+Time'
                                }`;
                          })()}
                        </span>
                        <CaretRight
                          size={12}
                          weight="bold"
                          className={`transition-transform duration-150 ${
                            mathBarOpen ? '-rotate-90' : 'rotate-90'
                          }`}
                        />
                      </button>
                    </div>

                    {fuelType === 'EV' && (
                      <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                          {lang === 'fi' ? 'Lataustapa' : 'Charging'}
                        </span>
                        <EvChargeModeBar
                          mode={evChargeMode}
                          lang={lang}
                          onChange={handleSelectEvChargeMode}
                          compact
                        />
                      </div>
                    )}

                    {mathBarOpen && (
                      <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-secondary)]">
                            {fuelType === 'EV'
                              ? lang === 'fi'
                                ? 'Latausmäärä'
                                : 'Charge size'
                              : lang === 'fi'
                              ? 'Tankkausmäärä'
                              : 'Fill size'}
                          </span>
                          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                            {(() => {
                              const isEv = fuelType === 'EV';
                              const unit = isEv ? 'kWh' : 'L';
                              const fullAmt =
                                isEv && activeCar.fuelType !== 'EV'
                                  ? 50
                                  : activeCar.typicalFillLiters;
                              const halfAmt = Math.max(10, Math.round(fullAmt / 2));
                              return (
                                [
                                  {
                                    id: 'full',
                                    label: isEv
                                      ? lang === 'fi'
                                        ? `20–80 % (${fullAmt} kWh)`
                                        : `20–80% (${fullAmt} kWh)`
                                      : lang === 'fi'
                                      ? `Täysi (${fullAmt} ${unit})`
                                      : `Full (${fullAmt} ${unit})`,
                                  },
                                  {
                                    id: 'half',
                                    label: isEv
                                      ? lang === 'fi'
                                        ? `Puoli (${halfAmt} kWh)`
                                        : `Quick (${halfAmt} kWh)`
                                      : lang === 'fi'
                                      ? `Puoli (${halfAmt} ${unit})`
                                      : `Half (${halfAmt} ${unit})`,
                                  },
                                ] as const
                              );
                            })().map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={fillScale === opt.id}
                                onClick={() => setFillScale(opt.id)}
                                className={`px-2.5 min-h-[44px] wide:min-h-[32px] rounded-md text-xs font-telemetry font-semibold transition-colors cursor-pointer ${
                                  fillScale === opt.id
                                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                                    : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-secondary)]">
                            {lang === 'fi' ? 'Kiertotiekulut' : 'Detour math'}
                          </span>
                          <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                            <button
                              type="button"
                              aria-pressed={pureWalletMath}
                              onClick={() => !pureWalletMath && handleTogglePureWallet()}
                              className={`inline-flex items-center gap-1 px-2.5 min-h-[44px] wide:min-h-[32px] rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                pureWalletMath
                                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                                  : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <CurrencyEur size={13} weight="bold" />
                              <span>
                                {fuelType === 'EV'
                                  ? lang === 'fi'
                                    ? 'Vain sähkö'
                                    : 'Energy only'
                                  : lang === 'fi'
                                  ? 'Vain polttoaine'
                                  : 'Fuel only'}
                              </span>
                            </button>
                            <button
                              type="button"
                              aria-pressed={!pureWalletMath}
                              onClick={() => pureWalletMath && handleTogglePureWallet()}
                              className={`inline-flex items-center gap-1 px-2.5 min-h-[44px] wide:min-h-[32px] rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                !pureWalletMath
                                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                                  : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <Clock size={13} weight="bold" />
                              <span>{lang === 'fi' ? '+ Ajoaika' : '+ Drive time'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Compact once-per-release What's New card */}
                {!activeRoute && hasUnseenWhatsNew && (
                  <LazyTab page={PAGES.whatsNew} lang={lang} props={{ lang }} />
                )}

                {/* Starred Favorite Stations Quick Strip */}
                {!activeRoute && favoriteEvaluated.length > 0 && (
                  <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                      <Star size={12} weight="fill" className="text-[var(--signal-gold)]" />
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
                          <ChainBadge brand={fav.station.brand} stationName={fav.station.name} size="sm" />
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
                      evChargeMode={evChargeMode}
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
                          <span className="text-[12px] text-[var(--text-muted)]">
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
                                  <ChainBadge brand={item.station.brand} stationName={item.station.name} size="sm" />
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                                      {getCleanStationTitle(item.station)}
                                    </div>
                                    <div className="text-[12px] text-[var(--text-secondary)] flex items-center gap-1 flex-wrap">
                                      <span>
                                        {t.minDrive(mins)} · {formatKm(item.distanceKm, lang)}
                                      </span>
                                      {item.priceEntry && (() => {
                                        const f = getPriceFreshness(
                                          item.priceEntry.checkedAt ?? item.priceEntry.updatedAt,
                                          lang
                                        );
                                        const isLiveFeed = Boolean(
                                          item.station.isEvFeed && item.priceEntry.source === 'station_feed'
                                        );
                                        const showStale = !isLiveFeed && f.tier === 'stale';
                                        return (
                                          <span
                                            className={
                                              showStale
                                                ? 'text-[var(--signal-warn)] font-semibold'
                                                : 'text-[var(--text-muted)]'
                                            }
                                          >
                                            · {f.relative}
                                            {showStale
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
                                    {formatPriceNum(item.effectivePrice, lang)}{' '}
                                    {item.fuelType === 'EV' ? '€/kWh' : '€'}
                                  </div>
                                  <div className="font-telemetry text-[12px] text-[var(--text-muted)] whitespace-nowrap">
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
                          className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                        >
                          <PhosphorSliders size={14} weight="regular" />
                          <span>
                            {lang === 'fi'
                              ? `Selaa ja suodata kaikkia asemia (${nearbyCount} lähellä)`
                              : `Browse & filter all stations (${nearbyCount} nearby)`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSuggestStationId('__new__')}
                          className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                        >
                          {lang === 'fi'
                            ? '+ Puuttuuko asema kartalta? Ehdota uutta'
                            : '+ Missing a station? Suggest one'}
                        </button>
                      </section>
                    )}
                  </div>
                ) : experienceMode === 'simple' && !activeRoute && !bestStation ? (
                  <div>
                    {live.status === 'connecting' && (
                      <div
                        role="status"
                        className="flex items-center gap-2 px-4 py-5 border-b border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-secondary)]"
                      >
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
                        <span>{lang === 'fi' ? 'Ladataan live-hintoja…' : 'Loading live prices…'}</span>
                      </div>
                    )}

                    {live.status === 'connected' && (
                    <section className="px-4 py-5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 space-y-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--accent-text)]">
                          {fuelShortLabel(fuelType, lang)} · {locationLabel}
                        </div>
                        <h2 className="text-[18px] font-bold tracking-tight text-[var(--text-primary)] mt-1 leading-snug">
                          {lang === 'fi'
                            ? 'Lähellä ei ole vielä ilmoitettuja hintoja'
                            : 'No live prices reported nearby yet'}
                        </h2>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          {fuelType === 'EV'
                            ? lang === 'fi'
                              ? 'Yli 3 600 Suomen DC- ja AC-latauspistettä on kartalla. Ilmoita lähimmän aseman hinta, niin vertailu käynnistyy heti.'
                              : 'Over 3,600 Finnish DC and AC chargers are on the map. Report a nearby tariff to unlock live rankings.'
                            : lang === 'fi'
                            ? 'Yli 1 800 Suomen huoltoasemaa on kartalla. Ilmoita lähimmän aseman tolppahinta, niin todelliset ajokululaskelmat ja #1-suositus käynnistyvät heti.'
                            : 'Over 1,800 Finnish fuel stations are on the map. Report a nearby pump sign to unlock live rankings and real detour savings.'}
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
                            ? 'Ilmoita lähimmän aseman hinta'
                            : fuelType === 'EV'
                            ? 'Report nearest charging price'
                            : 'Report nearest station price'}
                        </span>
                      </button>
                    </section>
                    )}

                    {nearestStationsPreview.length > 0 && (
                      <section className="px-4 py-4 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text-secondary)]">
                            {lang === 'fi' ? 'Lähimmät asemat' : 'Nearest stations'}
                          </span>
                          <span className="text-[12px] text-[var(--text-muted)]">
                            {lang === 'fi' ? 'Napauta avataksesi' : 'Tap to inspect'}
                          </span>
                        </div>

                        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 overflow-hidden">
                          {nearestStationsPreview.map((item) => {
                            const mins = estimateOneWayMinutes(item.distanceKm);
                            return (
                              <div
                                key={item.station.id}
                                onMouseEnter={() => setHoveredStationId(item.station.id)}
                                onMouseLeave={() => setHoveredStationId(null)}
                                className="flex items-center gap-2 pr-3 hover:bg-[var(--bg-elevated)] transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectStation(item.station.id)}
                                  className="flex-1 min-w-0 flex items-center gap-2.5 pl-3 py-2.5 cursor-pointer text-left"
                                >
                                  <ChainBadge brand={item.station.brand} stationName={item.station.name} size="sm" />
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                                      {getCleanStationTitle(item.station)}
                                    </div>
                                    <div className="text-[12px] text-[var(--text-secondary)]">
                                      {t.minDrive(mins)} · {formatKm(item.distanceKm, lang)}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openReportFlow(item.station.id)}
                                  aria-label={`${lang === 'fi' ? 'Ilmoita hinta' : 'Report price'}: ${item.station.name}`}
                                  className="px-2.5 h-7 rounded-md text-[12px] font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer transition-colors"
                                >
                                  {lang === 'fi' ? 'Ilmoita' : 'Report'}
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => setExperienceMode('pro')}
                          className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                        >
                          <PhosphorSliders size={14} weight="regular" />
                          <span>
                            {lang === 'fi'
                              ? `Selaa ja suodata kaikkia asemia (${nearbyCount} lähellä)`
                              : `Browse & filter all stations (${nearbyCount} nearby)`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSuggestStationId('__new__')}
                          className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                        >
                          {lang === 'fi'
                            ? '+ Puuttuuko asema kartalta? Ehdota uutta'
                            : '+ Missing a station? Suggest one'}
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
                        evChargeMode={evChargeMode}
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
                <search className="sticky top-0 z-10 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] wide:bg-[var(--bg-surface)]/95 wide:backdrop-blur-md space-y-2.5">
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
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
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
                      aria-label={lang === 'fi' ? 'Järjestä asemat' : 'Sort stations'}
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
                                  className={`font-telemetry text-[12px] ${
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
                        className="font-semibold text-[var(--accent-text)] hover:underline cursor-pointer shrink-0 ml-2"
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
                        evChargeMode={evChargeMode}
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

                    <div className="px-4 py-3 border-t border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => setSuggestStationId('__new__')}
                        className="w-full min-h-[44px] rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                      >
                        {lang === 'fi'
                          ? '+ Puuttuuko asema kartalta? Ehdota uutta'
                          : '+ Missing a station? Suggest one'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="px-6 py-10 text-center space-y-2">
                    <AlertTriangle className="w-5 h-5 mx-auto text-[var(--signal-warn)]" />
                    <p className="text-sm font-bold">{t.noMatchesTitle}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{t.noMatchesHint}</p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedBrands([]);
                          setRequiredPerks([]);
                          setHideSuspectedTrolls(false);
                          setActiveRoute(null);
                        }}
                        className="px-4 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] cursor-pointer"
                      >
                        {t.clearFilters}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSuggestStationId('__new__')}
                        className="px-4 min-h-[44px] rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                      >
                        {lang === 'fi' ? '+ Ehdota puuttuvaa asemaa' : '+ Suggest missing station'}
                      </button>
                    </div>
                  </div>
                )}
                  </>
                )}
              </>
            )}

            {hasWhatItNeeds && activeTab === 'route' && (
              <div>
                {fuelType === 'EV' && (
                  <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {lang === 'fi' ? 'Lataustapa' : 'Charging'}
                    </span>
                    <EvChargeModeBar
                      mode={evChargeMode}
                      lang={lang}
                      onChange={handleSelectEvChargeMode}
                      compact
                    />
                  </div>
                )}
                <LazyTab
                  page={PAGES.route}
                  lang={lang}
                  props={{
                    activeRoute,
                    stationCount: activeRoute ? routeDisplayStations.length : 0,
                    totalCorridorCount: activeRoute ? routeCorridorEvaluated.length : 0,
                    isLoadingRoute,
                    currentLocationHub,
                    recentRoutes,
                    routeSegment,
                    routeSort,
                    routeRangeKm,
                    routePerks,
                    fuelType,
                    lang,
                    t,
                    onBuildRoute: handleBuildRoute,
                    onUpdateMaxDetour: handleUpdateMaxDetour,
                    onClearRoute: handleClearRoute,
                    onRemoveRecentRoute: (id) =>
                      setRecentRoutes((prev) => prev.filter((r) => r.id !== id)),
                    onChangeRouteSegment: setRouteSegment,
                    onChangeRouteSort: setRouteSort,
                    onChangeRouteRangeKm: setRouteRangeKm,
                    onToggleRoutePerk: handleToggleRoutePerk,
                  }}
                />

                {activeRoute && routeDisplayStations.length > 0 && (
                  <div>
                    {routeDisplayStations.slice(0, visibleLimit).map((item) => (
                      <StationCard
                        key={item.station.id}
                        item={item}
                        isSelected={selectedStationId === item.station.id}
                        isFavorite={favoriteStationIds.includes(item.station.id)}
                        onSelect={() => handleSelectStation(item.station.id)}
                        onHoverChange={setHoveredStationId}
                        routeMode
                        showInlineNav={item.isBestDeal}
                        hideSuspiciousPrices={hideSuspectedTrolls}
                        evChargeMode={evChargeMode}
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

            {hasWhatItNeeds && activeTab === 'radar' && (
              <LazyTab
                page={PAGES.radar}
                lang={lang}
                props={{
                  fuelType,
                  car: effectiveCar,
                  radar: radarAnalysis,
                  history: priceHistory,
                  nearbyEvaluated: allEvaluated,
                  alertSettings,
                  isSignedIn: account !== null,
                  favoriteStationIds,
                  lang,
                  onUpdateAlertSettings: handleUpdateAlertSettings,
                  onSelectStation: showStationOnMap,
                  onToggleNotifications: (on) => void handleToggleNotifications(on),
                  onSignIn: () => askToSignIn('general'),
                }}
              />
            )}

            {hasWhatItNeeds && activeTab === 'ranks' && (
              <LazyTab
                page={PAGES.ranks}
                lang={lang}
                props={{
                  account,
                  driverStats,
                  userStanding: currentUserStanding,
                  allStations: stations,
                  nearbyEvaluated: allEvaluated,
                  liveLeaderboardDrivers: leaderboard,
                  weeklyTasks,
                  crownsHeld,
                  pricesLoaded: live.status === 'connected' || livePriceCount > 0,
                  soundEnabled,
                  onToggleSound: () => setSoundEnabled((v) => !v),
                  lang,
                  onChangeAvatar: handleChangeAvatar,
                  onOpenReportForStation: openReportFlow,
                  onOpenPoints: () => openTab('points'),
                  onOpenDriverProfile: openDriverProfile,
                  onOpenTown: (slug) => {
                    go({ tab: 'town', stationId: null, townSlug: slug });
                    setPanelCollapsed(false);
                  },
                  onOpenLounge: () => openTab('lounge'),
                  hasUnreadLounge: loungeUnread,
                  onSignIn: () => askToSignIn('general'),
                }}
              />
            )}

            {activeTab === 'lounge' && (
              <LazyTab
                page={PAGES.lounge}
                lang={lang}
                props={{
                  account,
                  fuelType,
                  nearbyEvaluated: allEvaluated,
                  lang,
                  onOpenLeague: () => openTab('ranks'),
                  onOpenDriverProfile: openDriverProfile,
                  onSelectStation: showStationOnMap,
                  onSeenLatest: () => setLoungeUnread(false),
                  onSignIn: () => askToSignIn('general'),
                  onNotify: say,
                }}
              />
            )}

            {hasWhatItNeeds && activeTab === 'town' && townSlug && (
              <LazyTab
                page={PAGES.town}
                lang={lang}
                props={{
                  townSlug,
                  fuelType,
                  evChargeMode,
                  onChangeEvChargeMode: handleSelectEvChargeMode,
                  allEvaluated,
                  lang,
                  onChangeFuelType: handleSelectFuelType,
                  onSelectStation: showStationOnMap,
                  onOpenReport: openReportFlow,
                  onBack: () => openTab('map'),
                  onNotify: say,
                }}
              />
            )}

            {activeTab === 'driver' && driverHandle && (
              <LazyTab
                page={PAGES.driver}
                lang={lang}
                props={{
                  handle: driverHandle,
                  isSignedIn: account !== null,
                  activeCarLabel: carTitle(activeCar, lang),
                  lang,
                  onBack: () => openTab(driverReturnTabRef.current),
                  onSignIn: () => askToSignIn('general'),
                  onNotify: say,
                }}
              />
            )}

            {activeTab === 'points' && (
              <LazyTab
                page={PAGES.points}
                lang={lang}
                props={{
                  account,
                  progress: driverProgress,
                  events: xpEvents,
                  loading: xpEventsLoading,
                  stations,
                  lang,
                  onSignIn: () => askToSignIn('general'),
                }}
              />
            )}

            {hasWhatItNeeds && activeTab === 'discounts' && (
              <LazyTab
                page={PAGES.discounts}
                lang={lang}
                props={{
                  wallet,
                  car: activeCar,
                  usualPrice: carFuelPrice,
                  nearbyEvaluated: allEvaluated,
                  lang,
                  onChangeWallet: (next) => updateGarage({ wallet: next }),
                  onSelectStation: showStationOnMap,
                }}
              />
            )}

            {activeTab === 'garage' && (
              <LazyTab
                page={PAGES.garage}
                lang={lang}
                props={{
                  cars,
                  activeCarId: activeCar.id,
                  usualPrice: carFuelPrice,
                  countsTime: !pureWalletMath,
                  onToggleCountsTime: handleTogglePureWallet,
                  isSignedIn: account !== null,
                  fillUpLogs: fillUps,
                  userLocation: activeOrigin,
                  lang,
                  onSelectCar: handleSelectCar,
                  onUpdateCar: (updated) => {
                    updateGarage((g) => ({
                      cars: g.cars.map((c) => (c.id === updated.id ? updated : c)),
                    }));
                    if (updated.id === activeCar.id) syncAppToCar(updated);
                  },
                  onAddCar: (newCar) => {
                    updateGarage((g) => ({ cars: [...g.cars, newCar], activeCarId: newCar.id }));
                    syncAppToCar(newCar);
                    say(
                      `Lisätty: ${newCar.make} ${newCar.model}`,
                      `Added ${newCar.make} ${newCar.model}`
                    );
                  },
                  onDeleteCar: (id) => {
                    const left = cars.filter((c) => c.id !== id);
                    if (left.length === 0) return;
                    const nextActive = activeCar.id === id ? left[0] : activeCar;
                    updateGarage({ cars: left, activeCarId: nextActive.id });
                    if (activeCar.id === id) syncAppToCar(nextActive);
                  },
                  onAddFillUpLog: handleAddFillUpLog,
                  onDeleteFillUpLog: handleDeleteFillUpLog,
                }}
              />
            )}

            {activeTab === 'settings' && (
              <LazyTab
                page={PAGES.settings}
                lang={lang}
                props={{
                  account,
                  driverStats,
                  onUpdateHandle: handleChangeHandle,
                  onUpdateAvatar: handleChangeAvatar,
                  onSignOut: handleSignOut,
                  lang,
                  onChangeLang: setLang,
                  easyRead,
                  onChangeEasyRead: setEasyRead,
                  theme,
                  systemTheme,
                  onChangeTheme: applyTheme,
                  navApp,
                  onChangeNavApp: setNavApp,
                  mapLayerMode,
                  onChangeMapLayerMode: setMapLayerMode,
                  locationLabel,
                  locationMode,
                  locationError,
                  onRequestGps: handleRequestGps,
                  hideSuspectedTrolls,
                  trollCount,
                  onChangeHideSuspectedTrolls: setHideSuspectedTrolls,
                  showExtraFuels,
                  onChangeShowExtraFuels: handleToggleExtraFuels,
                  stationCount: stations.length,
                  liveDbStatus: live.status,
                  livePriceCount,
                  pendingCheckCount: readQueuedChecks(localStore, STORAGE_KEYS.pendingChecks).length,
                  activeCarLabel: carTitle(activeCar, lang),
                  activeCardCount: [
                    wallet.st1WayEnabled,
                    wallet.nesteAppEnabled,
                    wallet.kPlussaEnabled,
                    wallet.abcMobileEnabled,
                    wallet.seoCardEnabled,
                  ].filter(Boolean).length,
                  favoriteCount: favoriteStationIds.length,
                  alertSettings,
                  onOpenTab: openTab,
                  onOpenDriverProfile: openDriverProfile,
                  onNotify: say,
                  isSyncingOsm,
                  onRefreshStations: () => {
                    live.refresh();
                    void handleSyncOsmArea(userLocation.lat, userLocation.lng);
                  },
                  onResetPreferences: handleResetPreferences,
                }}
              />
            )}

            {(activeTab === 'privacy' || activeTab === 'terms') && (
              <LazyTab
                page={PAGES.legal}
                lang={lang}
                props={{
                  doc: activeTab,
                  lang,
                  onBack: () => openTab('settings'),
                  onSwitchDoc: (next) => openTab(next),
                }}
              />
            )}

            {activeTab === 'me' && (
              <LazyTab
                page={PAGES.me}
                lang={lang}
                props={{
                  account,
                  progress: driverProgress,
                  lang,
                  onOpen: openTab,
                  onOpenDriverProfile: openDriverProfile,
                  onSignIn: () => askToSignIn('general'),
                }}
              />
            )}
          </div>
        </PhoneSheet>
        </main>

        {/* Full-Bleed MapLibre Vector Map */}
        <section
          aria-label={
            fuelType === 'EV'
              ? lang === 'fi'
                ? 'Latauspisteiden hintakartta'
                : 'EV charging price map of Finland'
              : lang === 'fi'
              ? 'Polttoaineiden hintakartta'
              : 'Fuel price map of Finland'
          }
          className={
            layout === 'phone'
              ? showsMap
                ? 'absolute inset-0 isolate z-0'
                : 'hidden'
              : isWide || showsMap
              ? 'flex flex-1 relative min-w-0 isolate z-0'
              : 'hidden'
          }
          onPointerDownCapture={() => {
            viewTakenRef.current = true;
          }}
          onWheelCapture={() => {
            viewTakenRef.current = true;
          }}
        >
          <FuelMap
            stations={mapDisplayStations}
            levels={levels}
            selectedStationId={selectedStationId}
            hoveredStationId={hoveredStationId}
            onSelectStation={handleSelectStation}
            userLocation={userLocation}
            initialZoom={savedLocation?.zoom}
            showUserLocation={locationMode === 'gps'}
            focusTarget={focusTarget}
            activeRoute={activeRoute}
            resolvedTheme={resolvedTheme}
            mapLayerMode={mapLayerMode}
            onChangeMapLayerMode={setMapLayerMode}
            onRequestGps={handleRequestGps}
            onMapViewportMoved={handleMapViewportMoved}
            hideSuspiciousPrices={hideSuspectedTrolls}
            cover={cover}
            lang={lang}
          />

          {/* Google-Maps-Style Desktop Collapse / Expand Handle on the Panel Edge */}
          {isWide && (
          <button
            type="button"
            onClick={() => setPanelCollapsed((c) => !c)}
            aria-label={panelCollapsed ? t.expandPanel : t.collapsePanel}
            title={panelCollapsed ? t.expandPanel : t.collapsePanel}
            className="inline-flex items-center justify-center absolute left-0 top-1/2 -translate-y-1/2 z-20 w-6 h-14 rounded-r-xl bg-[var(--bg-surface)]/95 hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-l-0 border-[var(--border-strong)] shadow-[var(--shadow-md)] transition-colors cursor-pointer"
          >
            {panelCollapsed ? (
              <CaretRight size={15} weight="bold" />
            ) : (
              <CaretLeft size={15} weight="bold" />
            )}
          </button>
          )}

          {/* Quiet bar when standing at a station whose prices need a check — never covers map controls */}
          {(() => {
            const hereStation = atStationResult
              ? stations.find((s) => s.id === atStationResult.stationId) ?? null
              : null;
            const ask =
              !reportOpen &&
              !authDialogOpen &&
              celebration === null &&
              activeTab === 'map' &&
              shouldAsk({
                at: atStationResult,
                station: hereStation,
                dismissed: dismissedPrompt,
                now: Date.now(),
              });
            if (!ask || !hereStation) return null;
            return (
              <div
                className="pointer-events-none absolute left-3 z-20 flex justify-start"
                style={{ bottom: cover.bottom + 12, right: cover.right + 68 }}
              >
                <div className="pointer-events-auto max-w-md flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)]">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {lang === 'fi'
                        ? `Olet asemalla ${getCleanStationTitle(hereStation)}`
                        : `At ${getCleanStationTitle(hereStation)}`}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] truncate">
                      {lang === 'fi'
                        ? 'Pitävätkö hinnat paikkansa?'
                        : 'Are these prices still right?'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openReportFlow(hereStation.id)}
                    className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold bg-[var(--accent-primary)] hover:brightness-110 text-[var(--on-accent)] cursor-pointer shrink-0"
                  >
                    {lang === 'fi' ? 'Tarkista' : 'Check'}
                  </button>
                  <button
                    type="button"
                    aria-label={lang === 'fi' ? 'Sulje kysymys' : 'Dismiss prompt'}
                    onClick={() => setDismissedPrompt({ stationId: hereStation.id, at: Date.now() })}
                    className="w-11 h-11 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Google-Maps-Style "Search this area" Pill — stays centered inside open map strip clear of map controls */}
          {showSearchThisArea && (
            <div
              className="pointer-events-none absolute left-3 z-10 flex justify-center transition-[right] duration-200"
              style={{ top: cover.top + (isWide ? 14 : 8), right: cover.right + 68 }}
            >
              <button
                type="button"
                onClick={() => void handleSearchThisArea()}
                className="pointer-events-auto inline-flex items-center gap-2 px-4 h-11 wide:h-9 rounded-full text-xs font-bold bg-[var(--bg-surface)]/95 hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] transition-colors cursor-pointer whitespace-nowrap max-w-full truncate"
              >
                <Search className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                <span className="truncate">{t.searchThisArea}</span>
              </button>
            </div>
          )}

        </section>

        {/* Non-Modal Station Inspector Slide-Over */}
        {selectedStation && (
          <PhoneSheet
            isSheet={layout === 'phone'}
            stop={stationStop}
            onStop={setStationStop}
            frame={bodyHeight}
            top={phoneTop} largeText={easyRead}
            lang={lang}
            className={
              isWide
                ? 'absolute inset-y-0 right-0 w-[380px] z-30 shadow-[var(--shadow-lg)] border-l border-[var(--border-subtle)]'
                : layout === 'sideways'
                ? 'absolute inset-y-0 left-0 w-[45%] z-20 border-r border-[var(--border-subtle)]'
                : ''
            }
          >
            <LazyTab
              page={PAGES.stationDetail}
              lang={lang}
              props={{
                item: selectedStation,
                car: effectiveCar,
                routeMode: Boolean(activeRoute),
                navApp,
                isFavorite: favoriteStationIds.includes(selectedStation.station.id),
                mayor:
                  liveMayors &&
                  getStationMayor(
                    liveMayors[selectedStation.station.id],
                    driverStats.stationUpdateCounts[selectedStation.station.id] ?? 0
                  ),
                isSignedIn: account !== null,
                isOwnPrice:
                  account !== null &&
                  driverStats.ownReportIds.includes(selectedStation.priceEntry?.reportId ?? -1),
                evChargeMode,
                onSelectEvChargeMode: handleSelectEvChargeMode,
                lang,
                t,
                onClose: () => go({ stationId: null }),
                onToggleFavorite: handleToggleFavorite,
                onShareDeal: (st) => void handleShareDeal(st),
                onQuickLogFillUp: handleQuickLogFillUp,
                onSelectFuelType: handleSelectFuelType,
                onToggleStationPerk: handleToggleStationPerk,
                onOpenReport: openReportFlow,
                onSuggestStation: (id) => setSuggestStationId(id),
                onOpenDriverProfile: openDriverProfile,
              }}
            />
          </PhoneSheet>
        )}

        {!isWide && showsMap && (
          <PhoneTopBar
            stations={stations}
            locationLabel={locationLabel}
            isLocating={locationMode === 'locating'}
            hasGps={locationMode === 'gps'}
            lang={lang}
            onLocate={handleRequestGps}
            onPickStation={showStationOnMap}
            onPickPlace={handlePickPlace}
            className="absolute top-2 left-2 right-2 sideways:left-[calc(45%+8px)] z-30"
          >
            {layout === 'phone' && (
              <FuelTabs
                fuelType={fuelType}
                showExtraFuels={showExtraFuels}
                onShowExtraFuels={!showExtraFuels ? () => handleToggleExtraFuels(true) : undefined}
                evChargeMode={evChargeMode}
                onChangeEvChargeMode={handleSelectEvChargeMode}
                lang={lang}
                onChange={handleSelectFuelType}
                className="mt-1.5 rounded-xl overflow-hidden border border-[var(--border-strong)] shadow-[var(--shadow-md)]"
              />
            )}
          </PhoneTopBar>
        )}
      </div>

      </div>

      {!isWide && (
        <PhoneNav
          activeTab={activeTab}
          hasRoute={activeRoute !== null}
          hasUnreadLounge={loungeUnread}
          lang={lang}
          t={t}
          onOpen={handlePhoneTab}
          onReport={() => openReportFlow(selectedStationId)}
        />
      )}

      {activeTab === 'drive' && (
        <LazyTab
          page={PAGES.drive}
          lang={lang}
          props={{
            stations: evaluatedStations,
            origin: activeOrigin,
            fuelType,
            evChargeMode,
            navApp,
            lang,
            onSelectFuelType: handleSelectFuelType,
            onSelectEvChargeMode: handleSelectEvChargeMode,
            onSelectStation: handleSelectStation,
            onOpenReport: openReportFlow,
            onExit: () => go({ tab: 'map', stationId: null }),
          }}
        />
      )}

      {/* Native <dialog> Whole-Sign Price Check & Pylon OCR Modal */}
      <LazyDialog
        page={PAGES.check}
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        lang={lang}
        props={{
          open: reportOpen,
          stations,
          userLocation: activeOrigin,
          atStationResult,
          initialStationId: reportStationId,
          initialFuelType: fuelType,
          ownReportIds: driverStats.ownReportIds,
          reporterStanding: currentUserStanding,
          guestMode: isGuestReporter,
          onSignIn: () => {
            setReportOpen(false);
            askToSignIn('report', reportStationId ?? undefined);
          },
          lang,
          onClose: () => setReportOpen(false),
          onSubmitCheck: handleCheck,
        }}
      />

      {/* Native <dialog> Community Station Correction Suggestion */}
      <LazyDialog
        page={PAGES.suggestStation}
        open={suggestStationId !== null}
        onClose={() => setSuggestStationId(null)}
        lang={lang}
        props={{
          station: stations.find((s) => s.id === suggestStationId) ?? null,
          initialQuery: suggestStationId === '__new__' ? searchQuery.trim() : undefined,
          lang,
          onClose: () => setSuggestStationId(null),
          onNotify: say,
        }}
      />

      {/* Native <dialog> Sign In / Create Account / Email Verification Gate */}
      <LazyDialog
        page={PAGES.signIn}
        open={authDialogOpen}
        onClose={closeAuthDialog}
        lang={lang}
        props={{
          open: authDialogOpen,
          reason: authDialogReason,
          lang,
          onClose: closeAuthDialog,
          onAuthenticated: () => {
            setAuthDialogOpen(false);
            setPendingReport((p) => p && { ...p, signedIn: true });
          },
          onPasswordUpdated: () => {
            setAuthDialogOpen(false);
            say('Salasana päivitetty!', 'Password updated!');
          },
        }}
      />

      {/* Desktop Keyboard Shortcuts Cheat Sheet (opened via "?") */}
      <LazyDialog
        page={PAGES.shortcuts}
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        lang={lang}
        props={{
          lang,
          onClose: () => setShortcutsOpen(false),
        }}
      />

      {/* XP & Confetti Celebration Overlay */}
      <LazyDialog
        page={PAGES.celebration}
        open={celebration !== null}
        lang={lang}
        props={{
          event: celebration,
          lang,
          onDismiss: dismissCelebration,
        }}
      />

      {/* Live Status Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[124px] sideways:top-16 wide:top-16 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] text-xs font-semibold shadow-[var(--shadow-lg)] max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
