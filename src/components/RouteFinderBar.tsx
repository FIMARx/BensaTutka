import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Clock,
  Fuel,
  Loader2,
  LocateFixed,
  MapPin,
  Pencil,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FINLAND_HUBS } from '../data/finlandStations';
import type { ActiveRoute, CityHub, StationPerk } from '../types/fuel';
import { formatKm, type Language, type Translations } from '../i18n/translations';
import { searchFinlandPlaces } from '../services/externalGeo';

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
  fromId: string;
  toId: string;
  approxKm: number;
  approxDurationEn: string;
  approxDurationFi: string;
}> = [
  {
    highway: 'E12',
    fromId: 'helsinki',
    toId: 'tampere',
    approxKm: 179,
    approxDurationEn: '2h 10m',
    approxDurationFi: '2 t 10 min',
  },
  {
    highway: 'E18',
    fromId: 'helsinki',
    toId: 'turku',
    approxKm: 168,
    approxDurationEn: '2h 00m',
    approxDurationFi: '2 t 00 min',
  },
  {
    highway: 'E75',
    fromId: 'helsinki',
    toId: 'jyvaskyla',
    approxKm: 270,
    approxDurationEn: '3h 15m',
    approxDurationFi: '3 t 15 min',
  },
  {
    highway: 'E75',
    fromId: 'tampere',
    toId: 'oulu',
    approxKm: 476,
    approxDurationEn: '5h 30m',
    approxDurationFi: '5 t 30 min',
  },
  {
    highway: 'E75',
    fromId: 'oulu',
    toId: 'rovaniemi',
    approxKm: 222,
    approxDurationEn: '2h 40m',
    approxDurationFi: '2 t 40 min',
  },
];

interface PlaceSearchInputProps {
  id: string;
  label: string;
  value: CityHub;
  currentLocationHub: CityHub;
  placeholder: string;
  t: Translations;
  onSelect: (hub: CityHub) => void;
}

const PlaceSearchInput: React.FC<PlaceSearchInputProps> = ({
  id,
  label,
  value,
  currentLocationHub,
  placeholder,
  t,
  onSelect,
}) => {
  const displayValue =
    value.id === 'current-gps' ? t.routeMyLocation(currentLocationHub.name) : value.name;
  const [text, setText] = useState(displayValue);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<CityHub[]>(() => FINLAND_HUBS.slice(0, 7));
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      setText(displayValue);
    }
  }, [displayValue, open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = text.trim();
    const isCurrentLabel = trimmed === displayValue;
    const effectiveQuery = isCurrentLabel ? '' : trimmed;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (effectiveQuery.length < 2) {
      setSearching(false);
      void searchFinlandPlaces(effectiveQuery, controller.signal).then((items) => {
        if (!controller.signal.aborted) setResults(items);
      });
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchFinlandPlaces(effectiveQuery, controller.signal).then((items) => {
        if (!controller.signal.aborted) {
          setResults(items);
          setSearching(false);
        }
      });
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [text, open, displayValue]);

  const handleChoose = (hub: CityHub) => {
    onSelect(hub);
    setText(hub.id === 'current-gps' ? t.routeMyLocation(currentLocationHub.name) : hub.name);
    setOpen(false);
  };

  return (
    <div className="relative flex items-center gap-2">
      <label htmlFor={id} className="text-[11px] font-medium text-[var(--text-muted)] w-10 shrink-0">
        {label}
      </label>
      <div className="relative flex-1 min-w-0">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          value={text}
          placeholder={placeholder}
          onFocus={(e) => {
            setOpen(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
            setText(displayValue);
          }}
          className="w-full bg-transparent text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] py-1.5 min-h-[36px] pr-6 focus:outline-none truncate"
        />
        {searching && (
          <Loader2 className="w-3.5 h-3.5 text-[var(--accent-primary)] animate-spin absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none" />
        )}

        {open && (
          <div
            role="listbox"
            className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] max-h-60 overflow-y-auto py-1"
          >
            <button
              type="button"
              role="option"
              onMouseDown={(e) => {
                e.preventDefault();
                handleChoose(currentLocationHub);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
              <span className="font-semibold text-[var(--text-primary)] truncate">
                {t.routeMyLocation(currentLocationHub.name)}
              </span>
            </button>

            <div className="my-1 border-t border-[var(--border-subtle)]" />

            {results.map((hub) => (
              <button
                key={hub.id}
                type="button"
                role="option"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleChoose(hub);
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  <span className="font-semibold text-[var(--text-primary)] truncate">
                    {hub.name}
                  </span>
                </span>
                <span className="text-[11px] text-[var(--text-muted)] truncate shrink-0 max-w-[110px]">
                  {hub.region}
                </span>
              </button>
            ))}

            {searching && results.length === 0 && (
              <div className="px-3 py-2 text-xs text-[var(--text-muted)]">
                {t.routeSearchingPlaces}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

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
  const defaultDest = FINLAND_HUBS.find((h) => h.id === 'tampere') ?? FINLAND_HUBS[1];
  const [fromHub, setFromHub] = useState<CityHub>(activeRoute?.from ?? currentLocationHub);
  const [toHub, setToHub] = useState<CityHub>(activeRoute?.to ?? defaultDest);
  const [maxDetourKm, setMaxDetourKm] = useState<number>(activeRoute?.maxDetourKm ?? 8);
  const [editingForm, setEditingForm] = useState<boolean>(!activeRoute);
  const [showCustomFilters, setShowCustomFilters] = useState<boolean>(false);

  // Sync live GPS label updates into From/To if user kept "My location"
  useEffect(() => {
    setFromHub((prev) => (prev.id === 'current-gps' ? currentLocationHub : prev));
    setToHub((prev) => (prev.id === 'current-gps' ? currentLocationHub : prev));
  }, [currentLocationHub]);

  // Collapse the A->B form automatically once a route finishes loading
  useEffect(() => {
    if (activeRoute) {
      setFromHub(activeRoute.from);
      setToHub(activeRoute.to);
      setMaxDetourKm(activeRoute.maxDetourKm);
      setEditingForm(false);
    } else {
      setEditingForm(true);
    }
  }, [activeRoute?.from.id, activeRoute?.to.id, activeRoute !== null]);

  const isSamePlace =
    fromHub.id === toHub.id ||
    (Math.abs(fromHub.lat - toHub.lat) < 0.005 && Math.abs(fromHub.lng - toHub.lng) < 0.005);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSamePlace) return;
    onBuildRoute(fromHub, toHub, maxDetourKm);
  };

  const handleSwap = () => {
    const nextFrom = toHub;
    const nextTo = fromHub;
    setFromHub(nextFrom);
    setToHub(nextTo);
    if (activeRoute && !isSamePlace) {
      onBuildRoute(nextFrom, nextTo, maxDetourKm);
    }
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
        <div className="sticky top-0 z-10 bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 py-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--text-primary)] truncate">
                <span className="truncate">{activeRoute.from.name}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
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

          {/* 3-Tab Route Sort + Customize Filters Toggle */}
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Sort route stops"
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
                  ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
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
                className={`h-7 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer truncate px-1 ${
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {t.routeMaxDetour}
                </span>
                <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                  {[3, 8, 15].map((km) => (
                    <button
                      key={km}
                      type="button"
                      onClick={() => handleDetourChange(km)}
                      aria-pressed={maxDetourKm === km}
                      className={`px-2.5 h-7 rounded-md text-[11px] font-semibold font-telemetry cursor-pointer transition-colors ${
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
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
                    <Fuel className="w-3 h-3 text-[var(--accent-primary)]" />
                    {t.routeRangeLimit}
                  </span>
                  <span className="font-telemetry font-bold text-[var(--text-primary)]">
                    {routeRangeKm === null ? t.routeRangeAny : t.routeRangeMax(routeRangeKm)}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {([null, 80, 150, 250] as const).map((km) => (
                    <button
                      key={km ?? 'all'}
                      type="button"
                      onClick={() => onChangeRouteRangeKm(km)}
                      aria-pressed={routeRangeKm === km}
                      className={`h-7 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                        routeRangeKm === km
                          ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {km === null ? t.routeRangeAny : `≤${km} km`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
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
                        className={`px-2.5 h-7 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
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
            <h2 className="text-[17px] font-bold tracking-tight">{t.routeTitle}</h2>
            {activeRoute && (
              <button
                type="button"
                onClick={() => setEditingForm(false)}
                className="text-xs font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer"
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
                    value={fromHub}
                    currentLocationHub={currentLocationHub}
                    placeholder={t.routeSearchFromPlaceholder}
                    t={t}
                    onSelect={setFromHub}
                  />
                </div>
                <div className="pt-1">
                  <PlaceSearchInput
                    id="route-to"
                    label={t.routeTo}
                    value={toHub}
                    currentLocationHub={currentLocationHub}
                    placeholder={t.routeSearchToPlaceholder}
                    t={t}
                    onSelect={setToHub}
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
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                {t.routeMaxDetour}
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 grid grid-cols-3 p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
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
                  disabled={isLoadingRoute || isSamePlace}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] transition-colors cursor-pointer disabled:opacity-45 shrink-0 whitespace-nowrap"
                >
                  {isLoadingRoute ? (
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
                      <span className="text-[11px] font-telemetry text-[var(--text-muted)] shrink-0">
                        ≤{entry.maxDetourKm} km
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveRecentRoute(entry.id)}
                      aria-label={`Remove ${entry.from.name} to ${entry.to.name}`}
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
              {t.routePopularTitle}
            </h3>
            <div className="space-y-2">
              {POPULAR_CORRIDORS.map((corridor) => {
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
                      <span className="inline-flex items-center justify-center px-2 h-6 rounded-md bg-[var(--signal-best-bg)] text-[var(--signal-best)] font-telemetry text-[11px] font-bold shrink-0">
                        {corridor.highway}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold text-[var(--text-primary)] truncate">
                          {from.name} → {to.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] font-telemetry">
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
