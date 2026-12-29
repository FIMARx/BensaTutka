import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Clock,
  Fuel,
  Loader2,
  Pencil,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from 'lucide-react';
import { FINLAND_HUBS } from '../data/finlandStations';
import type { ActiveRoute, CityHub, FuelType, StationPerk } from '../types/fuel';
import { usePlaceField } from '../hooks/usePlaceField';
import { formatKm, type Language, type Translations } from '../i18n/translations';
import { PlaceSearchInput } from './PlaceSearchInput';

export type RouteSegmentFilter = 'any' | 'early' | 'mid' | 'arrival';
export type RouteSortMode = 'best' | 'along' | 'cheapest';

export interface SavedRouteEntry {
  id: string;
  from: CityHub;
  to: CityHub;
  maxDetourKm: number;
}

const ROUTE_QUICK_PERKS: StationPerk[] = [
  'shop_cafe',
  'car_wash',
  'ev_fast',
  '24_7',
  'high_flow_diesel',
];

const POPULAR_CORRIDORS: Array<{
  highway: string;
  highwayEn?: string;
  roadCode: string;
  roadCodeEn?: string;
  fromId: string;
  toId: string;
  approxKm: number;
  approxDurationEn: string;
  approxDurationFi: string;
}> = [
  {
    highway: 'Vt 3 · E12',
    roadCode: 'Vt 3',
    fromId: 'helsinki',
    toId: 'tampere',
    approxKm: 179,
    approxDurationEn: '2h 10m',
    approxDurationFi: '2 t 10 min',
  },
  {
    highway: 'Vt 1 · E18',
    roadCode: 'Vt 1',
    fromId: 'helsinki',
    toId: 'turku',
    approxKm: 168,
    approxDurationEn: '2h 00m',
    approxDurationFi: '2 t 00 min',
  },
  {
    highway: 'Vt 4 · E75',
    roadCode: 'Vt 4',
    fromId: 'helsinki',
    toId: 'jyvaskyla',
    approxKm: 270,
    approxDurationEn: '3h 15m',
    approxDurationFi: '3 t 15 min',
  },
  {
    highway: 'Vt 4 · E75',
    roadCode: 'Vt 4 pohj.',
    roadCodeEn: 'Vt 4 north',
    fromId: 'tampere',
    toId: 'oulu',
    approxKm: 476,
    approxDurationEn: '5h 30m',
    approxDurationFi: '5 t 30 min',
  },
  {
    highway: 'Vt 5 · E63',
    roadCode: 'Vt 5',
    fromId: 'lahti',
    toId: 'kuopio',
    approxKm: 282,
    approxDurationEn: '3h 20m',
    approxDurationFi: '3 t 20 min',
  },
  {
    highway: 'Vt 6',
    roadCode: 'Vt 6',
    fromId: 'lappeenranta',
    toId: 'joensuu',
    approxKm: 235,
    approxDurationEn: '2h 55m',
    approxDurationFi: '2 t 55 min',
  },
  {
    highway: 'Vt 7 · E18',
    roadCode: 'Vt 7',
    fromId: 'helsinki',
    toId: 'porvoo',
    approxKm: 52,
    approxDurationEn: '45m',
    approxDurationFi: '45 min',
  },
  {
    highway: 'Vt 8 · E8',
    roadCode: 'Vt 8',
    fromId: 'turku',
    toId: 'vaasa',
    approxKm: 332,
    approxDurationEn: '4h 05m',
    approxDurationFi: '4 t 05 min',
  },
  {
    highway: 'Vt 9 · E63',
    roadCode: 'Vt 9',
    fromId: 'turku',
    toId: 'tampere',
    approxKm: 164,
    approxDurationEn: '2h 00m',
    approxDurationFi: '2 t 00 min',
  },
  {
    highway: 'Kehä III',
    roadCode: 'Kehä III',
    fromId: 'espoo',
    toId: 'vantaa',
    approxKm: 32,
    approxDurationEn: '30m',
    approxDurationFi: '30 min',
  },
  {
    highway: 'Vt 4 · Lappi',
    highwayEn: 'Vt 4 · Lapland',
    roadCode: 'Lappi',
    roadCodeEn: 'Lapland',
    fromId: 'oulu',
    toId: 'rovaniemi',
    approxKm: 222,
    approxDurationEn: '2h 40m',
    approxDurationFi: '2 t 40 min',
  },
];

const EXTRA_ROUTE_HUBS: Record<string, CityHub> = {
  tornio: { id: 'tornio', name: 'Tornio', region: 'Lappi', lat: 65.8481, lng: 24.1466 },
  kilpisjarvi: { id: 'kilpisjarvi', name: 'Kilpisjärvi', region: 'Lappi', lat: 69.0486, lng: 20.7931 },
  ivalo: { id: 'ivalo', name: 'Ivalo', region: 'Lappi', lat: 68.6592, lng: 27.5389 },
  kotka: { id: 'kotka', name: 'Kotka', region: 'Kymenlaakso', lat: 60.4664, lng: 26.9458 },
};

function resolveHub(id: string): CityHub {
  return FINLAND_HUBS.find((h) => h.id === id) ?? EXTRA_ROUTE_HUBS[id] ?? FINLAND_HUBS[0];
}

const EUROPEAN_ROUTES: Array<{
  code: string;
  fromId: string;
  toId: string;
  approxKm: number;
  approxDurationEn: string;
  approxDurationFi: string;
}> = [
  { code: 'E8', fromId: 'turku', toId: 'oulu', approxKm: 625, approxDurationEn: '7h 30m', approxDurationFi: '7 t 30 min' },
  { code: 'E8', fromId: 'turku', toId: 'tornio', approxKm: 750, approxDurationEn: '9h 00m', approxDurationFi: '9 t 00 min' },
  { code: 'E8', fromId: 'turku', toId: 'rovaniemi', approxKm: 840, approxDurationEn: '9h 50m', approxDurationFi: '9 t 50 min' },
  { code: 'E8', fromId: 'tornio', toId: 'kilpisjarvi', approxKm: 420, approxDurationEn: '5h 10m', approxDurationFi: '5 t 10 min' },
  { code: 'E75', fromId: 'helsinki', toId: 'rovaniemi', approxKm: 815, approxDurationEn: '9h 30m', approxDurationFi: '9 t 30 min' },
  { code: 'E75', fromId: 'rovaniemi', toId: 'ivalo', approxKm: 288, approxDurationEn: '3h 20m', approxDurationFi: '3 t 20 min' },
  { code: 'E12', fromId: 'helsinki', toId: 'vaasa', approxKm: 420, approxDurationEn: '5h 00m', approxDurationFi: '5 t 00 min' },
  { code: 'E18', fromId: 'turku', toId: 'kotka', approxKm: 295, approxDurationEn: '3h 20m', approxDurationFi: '3 t 20 min' },
  { code: 'E63', fromId: 'turku', toId: 'kuopio', approxKm: 455, approxDurationEn: '5h 20m', approxDurationFi: '5 t 20 min' },
];

interface RouteFinderBarProps {
  activeRoute: ActiveRoute | null;
  stationCount: number;
  totalCorridorCount: number;
  isLoadingRoute: boolean;
  currentLocationHub: CityHub;
  recentRoutes: SavedRouteEntry[];
  routeSegment: RouteSegmentFilter;
  routeSort: RouteSortMode;
  routeRangeKm: number | null;
  routePerks: StationPerk[];
  fuelType?: FuelType;
  lang: Language;
  t: Translations;
  onBuildRoute: (from: CityHub, to: CityHub, maxDetourKm: number) => void;
  onUpdateMaxDetour: (maxDetourKm: number) => void;
  onClearRoute: () => void;
  onRemoveRecentRoute: (id: string) => void;
  onChangeRouteSegment: (seg: RouteSegmentFilter) => void;
  onChangeRouteSort: (sort: RouteSortMode) => void;
  onChangeRouteRangeKm: (km: number | null) => void;
  onToggleRoutePerk: (perk: StationPerk) => void;
}

export const RouteFinderBar: React.FC<RouteFinderBarProps> = ({
  activeRoute,
  stationCount,
  totalCorridorCount,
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
  onBuildRoute,
  onUpdateMaxDetour,
  onClearRoute,
  onRemoveRecentRoute,
  onChangeRouteSegment,
  onChangeRouteSort,
  onChangeRouteRangeKm,
  onToggleRoutePerk,
}) => {
  const isEv = fuelType === 'EV';
  const defaultDest = FINLAND_HUBS.find((h) => h.id === 'tampere') ?? FINLAND_HUBS[1];
  const from = usePlaceField(activeRoute?.from ?? currentLocationHub);
  const to = usePlaceField(activeRoute?.to ?? defaultDest);
  const [maxDetourKm, setMaxDetourKm] = useState<number>(activeRoute?.maxDetourKm ?? 8);
  const [editingForm, setEditingForm] = useState<boolean>(!activeRoute);
  const [showCustomFilters, setShowCustomFilters] = useState<boolean>(false);
  /** The form was sent while a typed place was still being searched for */
  const [isSent, setIsSent] = useState(false);

  // "My location" follows the driver
  const fromHub = from.place.id === 'current-gps' ? currentLocationHub : from.place;
  const toHub = to.place.id === 'current-gps' ? currentLocationHub : to.place;

  // A new route closes the form. A changed detour keeps the same line and leaves it open.
  const routeLine = activeRoute?.coordinates;
  const { choose: chooseFrom } = from;
  const { choose: chooseTo } = to;
  useEffect(() => {
    if (activeRoute) {
      chooseFrom(activeRoute.from);
      chooseTo(activeRoute.to);
      setMaxDetourKm(activeRoute.maxDetourKm);
    }
    setEditingForm(!activeRoute);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeLine]);

  const areChosen = from.status === 'chosen' && to.status === 'chosen';
  const isSamePlace =
    areChosen &&
    (fromHub.id === toHub.id ||
      (Math.abs(fromHub.lat - toHub.lat) < 0.005 && Math.abs(fromHub.lng - toHub.lng) < 0.005));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // What was typed counts also when it was not picked from the list
    from.confirm();
    to.confirm();
    setIsSent(true);
  };

  useEffect(() => {
    if (!isSent) return;
    if (from.status === 'searching' || to.status === 'searching') return;
    setIsSent(false);
    if (areChosen && !isSamePlace) onBuildRoute(fromHub, toHub, maxDetourKm);
  }, [isSent, from.status, to.status, areChosen, isSamePlace, fromHub, toHub, maxDetourKm, onBuildRoute]);

  const handleSwap = () => {
    from.choose(toHub);
    to.choose(fromHub);
    if (activeRoute && !isSamePlace) onBuildRoute(toHub, fromHub, maxDetourKm);
  };

  const handleDetourChange = (km: number) => {
    setMaxDetourKm(km);
    if (activeRoute) {
      onUpdateMaxDetour(km);
    }
  };

  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (lang === 'fi') {
      return h > 0 ? `${h} t ${m} min` : `${m} min`;
    }
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const activeFilterCount =
    (routeSegment !== 'any' ? 1 : 0) + (routeRangeKm !== null ? 1 : 0) + routePerks.length;

  return (
    <div>
      {/* Compact Sticky Route Summary Bar (when route is active & form is collapsed) */}
      {activeRoute && !editingForm && (
        <div className="sticky top-0 z-10 bg-[var(--bg-surface)] wide:bg-[var(--bg-surface)]/95 wide:backdrop-blur-md border-b border-[var(--border-subtle)] px-4 py-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--text-primary)] truncate">
                <span className="truncate">{activeRoute.from.name}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                <span className="truncate">{activeRoute.to.name}</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] font-telemetry mt-0.5">
                <span>{formatKm(activeRoute.distanceKm, lang)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(activeRoute.durationMin)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-sans font-semibold text-[var(--text-primary)]">
                  {t.routeStopsCount(stationCount)}
                  {stationCount !== totalCorridorCount ? ` / ${totalCorridorCount}` : ''}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setEditingForm(true)}
                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>{t.routeEdit}</span>
              </button>
              <button
                type="button"
                onClick={onClearRoute}
                aria-label={t.routeClear}
                title={t.routeClear}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!activeRoute.isLiveOsrm && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--signal-warn-bg)] border border-[var(--signal-warn-border)] text-[12px] text-[var(--text-secondary)] leading-snug">
              <TriangleAlert className="w-3.5 h-3.5 mt-0.5 text-[var(--signal-warn)] shrink-0" />
              <span className="flex-1">
                {lang === 'fi'
                  ? 'Tiereittiä ei saatu juuri nyt. Matka ja aika ovat arvioita, ja reitti on kartalla suorana viivana.'
                  : 'The road route is not available right now. Distance and time are estimates, and the map shows a straight line.'}
              </span>
              <button
                type="button"
                disabled={isLoadingRoute}
                onClick={() => onBuildRoute(activeRoute.from, activeRoute.to, activeRoute.maxDetourKm)}
                className="font-semibold text-[var(--accent-text)] hover:underline cursor-pointer shrink-0 disabled:opacity-50"
              >
                {lang === 'fi' ? 'Yritä uudelleen' : 'Try again'}
              </button>
            </div>
          )}

          {/* 3-Tab Route Sort + Customize Filters Toggle */}
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label={lang === 'fi' ? 'Pysähdysten järjestys' : 'Sort route stops'}
              className="flex-1 grid grid-cols-3 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
            >
              {(
                [
                  { id: 'best', label: t.routeSortBest },
                  { id: 'along', label: t.routeSortAlong },
                  { id: 'cheapest', label: t.routeSortCheapest },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeRouteSort(opt.id)}
                  aria-pressed={routeSort === opt.id}
                  className={`h-8 rounded-[9px] text-xs font-bold transition-colors cursor-pointer truncate px-1 ${
                    routeSort === opt.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowCustomFilters((v) => !v)}
              aria-expanded={showCustomFilters}
              className={`inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                showCustomFilters || activeFilterCount > 0
                  ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {activeFilterCount > 0 && <span className="font-telemetry">({activeFilterCount})</span>}
            </button>
          </div>

          {/* 1-Tap "Where along the drive" Strip — always visible for fast road-trip control */}
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: 'any', label: t.routeSegAny },
                { id: 'early', label: t.routeSegEarly },
                { id: 'mid', label: t.routeSegMid },
                { id: 'arrival', label: t.routeSegArrival },
              ] as const
            ).map((seg) => (
              <button
                key={seg.id}
                type="button"
                onClick={() => onChangeRouteSegment(seg.id)}
                aria-pressed={routeSegment === seg.id}
                className={`h-7 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer truncate px-1 ${
                  routeSegment === seg.id
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border-[var(--btn-primary-bg)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {seg.label}
              </button>
            ))}
          </div>

          {/* Expandable Custom Road-Trip Preferences: Max Detour, Fuel Range Guard & Pit-Stop Perks */}
          {showCustomFilters && (
            <div className="pt-2.5 space-y-3 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  {t.routeMaxDetour}
                </span>
                <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                  {[3, 8, 15].map((km) => (
                    <button
                      key={km}
                      type="button"
                      onClick={() => handleDetourChange(km)}
                      aria-pressed={maxDetourKm === km}
                      className={`px-2.5 h-7 rounded-md text-[12px] font-semibold font-telemetry cursor-pointer transition-colors ${
                        maxDetourKm === km
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      ≤{km} km
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
                    <Fuel className="w-3 h-3 text-[var(--accent-text)]" />
                    {isEv
                      ? lang === 'fi'
                        ? 'Akun toimintamatka'
                        : 'Battery range left'
                      : t.routeRangeLimit}
                  </span>
                  <span className="font-telemetry font-bold text-[var(--text-primary)]">
                    {routeRangeKm === null
                      ? isEv
                        ? lang === 'fi'
                          ? 'Täysi akku'
                          : 'Full battery'
                        : t.routeRangeAny
                      : t.routeRangeMax(routeRangeKm)}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {([null, 80, 150, 250] as const).map((km) => (
                    <button
                      key={km ?? 'all'}
                      type="button"
                      onClick={() => onChangeRouteRangeKm(km)}
                      aria-pressed={routeRangeKm === km}
                      className={`h-7 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer ${
                        routeRangeKm === km
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {km === null
                        ? isEv
                          ? lang === 'fi'
                            ? 'Täysi akku'
                            : 'Full battery'
                          : t.routeRangeAny
                        : `≤${km} km`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  {t.routePitStopPerks}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ROUTE_QUICK_PERKS.map((perk) => {
                    const active = routePerks.includes(perk);
                    return (
                      <button
                        key={perk}
                        type="button"
                        onClick={() => onToggleRoutePerk(perk)}
                        aria-pressed={active}
                        className={`px-2.5 h-7 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border-[var(--btn-primary-bg)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t.perkLabels[perk]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full A -> B Searchable Form (when no route yet OR user tapped Edit) */}
      {(!activeRoute || editingForm) && (
        <div className="px-4 pt-4 pb-4 space-y-3.5 border-b border-[var(--border-subtle)]">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[17px] font-bold tracking-tight">
              {isEv
                ? lang === 'fi'
                  ? 'Reitin latauspaikat'
                  : 'Route charging stops'
                : t.routeTitle}
            </h2>
            {activeRoute && (
              <button
                type="button"
                onClick={() => setEditingForm(false)}
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                {t.doneLabel}
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-stretch gap-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2">
              <div
                className="flex flex-col items-center justify-center py-2.5 pl-1.5 pr-0.5 shrink-0"
                aria-hidden="true"
              >
                <span className="w-2.5 h-2.5 rounded-full border-2 border-[var(--text-secondary)]" />
                <span className="w-px flex-1 my-1 bg-[var(--border-strong)]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)]" />
              </div>

              <div className="flex-1 min-w-0 divide-y divide-[var(--border-subtle)]">
                <div className="pb-1">
                  <PlaceSearchInput
                    id="route-from"
                    label={t.routeFrom}
                    field={from}
                    currentLocationHub={currentLocationHub}
                    placeholder={t.routeSearchFromPlaceholder}
                    lang={lang}
                    t={t}
                    onEnter={() => document.getElementById('route-to')?.focus()}
                  />
                </div>
                <div className="pt-1">
                  <PlaceSearchInput
                    id="route-to"
                    label={t.routeTo}
                    field={to}
                    currentLocationHub={currentLocationHub}
                    placeholder={t.routeSearchToPlaceholder}
                    lang={lang}
                    t={t}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleSwap}
                className="self-center inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0"
                aria-label={t.routeSwapAria}
              >
                <ArrowUpDown className="w-4 h-4" />
              </button>
            </div>

            {/* Max Detour Label + Segmented Control + Find Stops CTA */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-medium text-[var(--text-muted)]">
                {t.routeMaxDetour}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[10rem] grid grid-cols-3 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                  {[3, 8, 15].map((km) => (
                    <button
                      key={km}
                      type="button"
                      onClick={() => handleDetourChange(km)}
                      aria-pressed={maxDetourKm === km}
                      className={`flex items-center justify-center h-9 rounded-[9px] text-xs font-semibold font-telemetry cursor-pointer transition-colors ${
                        maxDetourKm === km
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      ≤{km} km
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={isLoadingRoute || isSent || isSamePlace}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer disabled:opacity-45 grow sm:grow-0 whitespace-nowrap"
                >
                  {isLoadingRoute || isSent ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t.routeRouting}</span>
                    </>
                  ) : (
                    <span>{t.routeFindStops}</span>
                  )}
                </button>
              </div>
            </div>

            {isSamePlace && (
              <p className="text-xs text-[var(--signal-danger)]">{t.routeSamePlaceError}</p>
            )}
          </form>
        </div>
      )}

      {/* Rich Idle State (Recent Custom Routes + Popular Finnish Highways — Zero Blank Void!) */}
      {!activeRoute && (
        <div className="divide-y divide-[var(--border-subtle)]">
          {recentRoutes.length > 0 && (
            <section className="px-4 py-4 space-y-2">
              <h3 className="text-xs font-bold text-[var(--text-secondary)]">
                {t.routeRecentTitle}
              </h3>
              <div className="space-y-1.5">
                {recentRoutes.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors pr-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onBuildRoute(entry.from, entry.to, entry.maxDetourKm)}
                      className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2.5 text-left cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {entry.from.name} → {entry.to.name}
                      </span>
                      <span className="text-[12px] font-telemetry text-[var(--text-muted)] shrink-0">
                        ≤{entry.maxDetourKm} km
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveRecentRoute(entry.id)}
                      aria-label={
                        lang === 'fi'
                          ? `Poista ${entry.from.name} – ${entry.to.name}`
                          : `Remove ${entry.from.name} to ${entry.to.name}`
                      }
                      className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="px-4 py-4 space-y-2.5">
            <h3 className="text-xs font-bold text-[var(--text-secondary)]">
              {lang === 'fi' ? 'Valtatiet ja pääväylät' : 'Finnish highways'}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {POPULAR_CORRIDORS.map((corridor) => {
                const from = resolveHub(corridor.fromId);
                const to = resolveHub(corridor.toId);
                return (
                  <button
                    key={`chip-${corridor.roadCode}`}
                    type="button"
                    onClick={() => onBuildRoute(from, to, maxDetourKm)}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] font-telemetry text-xs font-bold text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    {lang === 'en' && corridor.roadCodeEn ? corridor.roadCodeEn : corridor.roadCode}
                  </button>
                );
              })}
            </div>

            <h3 className="text-xs font-bold text-[var(--text-secondary)] pt-2">
              {lang === 'fi' ? 'Eurooppatiet (E-tiet)' : 'European routes (E-roads)'}
            </h3>
            <div className="space-y-1.5">
              {EUROPEAN_ROUTES.map((route) => {
                const from = resolveHub(route.fromId);
                const to = resolveHub(route.toId);
                return (
                  <button
                    key={`eroad-${route.code}-${route.fromId}-${route.toId}`}
                    type="button"
                    onClick={() => onBuildRoute(from, to, maxDetourKm)}
                    className="w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[#007A3D] transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center justify-center min-w-[38px] px-1.5 h-6 rounded bg-[#007A3D] text-white font-telemetry text-[12px] font-extrabold shrink-0">
                        {route.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                          {from.name} → {to.name}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] font-telemetry">
                          ~{route.approxKm} km ·{' '}
                          {lang === 'fi' ? route.approxDurationFi : route.approxDurationEn}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  </button>
                );
              })}
            </div>

            <h4 className="text-xs font-semibold text-[var(--text-muted)] pt-2">
              {t.routePopularTitle}
            </h4>
            <div className="space-y-2">
              {POPULAR_CORRIDORS.slice(0, 6).map((corridor) => {
                const from = FINLAND_HUBS.find((h) => h.id === corridor.fromId)!;
                const to = FINLAND_HUBS.find((h) => h.id === corridor.toId)!;
                return (
                  <button
                    key={`${corridor.fromId}-${corridor.toId}`}
                    type="button"
                    onClick={() => onBuildRoute(from, to, maxDetourKm)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex items-center justify-center px-2 h-6 rounded-md bg-[var(--signal-best-bg)] text-[var(--signal-best)] font-telemetry text-[12px] font-bold shrink-0">
                        {corridor.highway}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                          {from.name} → {to.name}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] font-telemetry">
                          ~{corridor.approxKm} km ·{' '}
                          {lang === 'fi' ? corridor.approxDurationFi : corridor.approxDurationEn}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
