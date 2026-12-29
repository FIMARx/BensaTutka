import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Mic,
  Navigation,
  Sun,
  Zap,
} from 'lucide-react';
import {
  fuelPriceUnit,
  fuelShortLabel,
  PRIMARY_FUELS,
  type EvaluatedStation,
  type EvChargeType,
  type FuelType,
} from '../types/fuel';
import {
  formatEur,
  formatKm,
  formatPriceNum,
  getPriceFreshness,
  type Language,
} from '../i18n/translations';
import { pickAheadStations, relativeTurnDirection } from '../engine/driveAhead';
import { estimateOneWayMinutes, getCleanStationTitle } from '../engine/stationDisplay';
import {
  getNativeMapsNavigationUrl,
  getNavLinkProps,
  getWazeNavigationUrl,
  isAppleDevice,
} from '../services/externalGeo';
import { AppleMapsIcon, ChainBadge, GoogleMapsIcon, WazeIcon } from './BrandIcons';
import { EvChargeModeBar } from './PhoneTopBar';

interface DriveModeViewProps {
  stations: EvaluatedStation[];
  origin: { lat: number; lng: number };
  fuelType: FuelType;
  evChargeMode: EvChargeType;
  navApp: 'waze' | 'google';
  lang: Language;
  onSelectFuelType: (fuel: FuelType) => void;
  onSelectEvChargeMode: (mode: EvChargeType) => void;
  onSelectStation: (stationId: string) => void;
  onOpenReport: (stationId: string | null) => void;
  onExit: () => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const DRIVE_FUELS: FuelType[] = [...PRIMARY_FUELS, 'EV'];

/**
 * Full-screen high-contrast Car / Drive Mode HUD for dash mounts and built-in car browsers.
 * Shows the 3 best-value stations ahead along live GPS heading with 1-tap navigation & voice reporting.
 */
export const DriveModeView: React.FC<DriveModeViewProps> = ({
  stations,
  origin,
  fuelType,
  evChargeMode,
  navApp,
  lang,
  onSelectFuelType,
  onSelectEvChargeMode,
  onSelectStation,
  onOpenReport,
  onExit,
}) => {
  const fi = lang === 'fi';
  const [livePos, setLivePos] = useState<{ lat: number; lng: number } | null>(null);
  const [headingDeg, setHeadingDeg] = useState<number | null>(null);
  const [speedKmh, setSpeedKmh] = useState<number | null>(null);
  const [wakeLocked, setWakeLocked] = useState(false);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);

  // Keep display awake while Drive Mode is open
  useEffect(() => {
    let active = true;
    const requestLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (kind: 'screen') => Promise<WakeLockSentinelLike> };
        };
        if (!nav.wakeLock) return;
        const sentinel = await nav.wakeLock.request('screen');
        if (!active) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeRef.current = sentinel;
        setWakeLocked(true);
      } catch {
        if (active) setWakeLocked(false);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') void requestLock();
    };
    void requestLock();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      const s = wakeRef.current;
      wakeRef.current = null;
      if (s) void s.release().catch(() => {});
    };
  }, []);

  // Watch live GPS coordinates, speed, and travel heading
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, heading, speed } = pos.coords;
        setLivePos({ lat: latitude, lng: longitude });
        const kmh = typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? Math.round(speed * 3.6) : null;
        setSpeedKmh(kmh);
        if (typeof heading === 'number' && Number.isFinite(heading) && (kmh === null || kmh >= 8)) {
          setHeadingDeg(heading);
        }
      },
      () => {
        // Keep last known origin gracefully
      },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  const activeOrigin = livePos ?? origin;
  const picks = useMemo(
    () => pickAheadStations(stations, activeOrigin, headingDeg, 3, 35),
    [stations, activeOrigin, headingDeg]
  );

  const apple = isAppleDevice();
  const navLinkProps = getNavLinkProps();
  const navLabel = navApp === 'waze' ? 'Waze' : apple ? 'Apple Maps' : 'Google Maps';
  const nearestId = picks[0]?.item.station.id ?? stations[0]?.station.id ?? null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#07090D] text-[#F5F7FA] select-none overflow-hidden">
      {/* High-contrast Driving Header */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#0D1118]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 h-12 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-bold text-white cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>{fi ? 'Sulje ajotila' : 'Exit drive'}</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 px-3 h-10 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-white/80">
            <Compass className="w-4 h-4 text-[#FF6B1A]" />
            <span>
              {speedKmh !== null && speedKmh >= 8
                ? `${speedKmh} km/h · ${fi ? 'Edessäsi' : 'Ahead'}`
                : fi
                ? '3 parasta lähellä'
                : 'Top 3 nearby'}
            </span>
          </div>

          {wakeLocked && (
            <div className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-emerald-500/15 text-emerald-300 text-xs font-semibold">
              <Sun className="w-3.5 h-3.5" />
              <span>{fi ? 'Näyttö päällä' : 'Screen awake'}</span>
            </div>
          )}
        </div>

        {/* Big Glove-Friendly Fuel Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" data-scroll-x="">
          {DRIVE_FUELS.map((f) => {
            const active = fuelType === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => onSelectFuelType(f)}
                aria-pressed={active}
                className={`h-11 px-3.5 rounded-xl text-sm font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#FF6B1A] text-[#07090D]'
                    : 'bg-white/10 text-white/80 hover:bg-white/15'
                }`}
              >
                {fuelShortLabel(f, lang)}
              </button>
            );
          })}
          {fuelType === 'EV' && (
            <EvChargeModeBar
              mode={evChargeMode}
              lang={lang}
              onChange={onSelectEvChargeMode}
              compact
            />
          )}
        </div>
      </header>

      {/* Main 3-Card Car Dashboard Grid */}
      <main className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
        {picks.length > 0 ? (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4 h-full">
            {picks.map((pick, idx) => {
              const { item, liveDistanceKm, bearingDeg: b } = pick;
              const { station, priceEntry } = item;
              const title = getCleanStationTitle(station);
              const mins = estimateOneWayMinutes(liveDistanceKm);
              const direction = relativeTurnDirection(headingDeg, b, lang);
              const freshness = priceEntry
                ? getPriceFreshness(priceEntry.checkedAt ?? priceEntry.updatedAt, lang)
                : null;
              const isLiveFeed = Boolean(station.isEvFeed && priceEntry?.source === 'station_feed');
              const navUrl =
                navApp === 'waze'
                  ? getWazeNavigationUrl(station.lat, station.lng)
                  : getNativeMapsNavigationUrl(station.lat, station.lng, station.name);

              return (
                <article
                  key={station.id}
                  className={`flex flex-col justify-between gap-4 p-5 rounded-2xl border ${
                    idx === 0
                      ? 'bg-[#121926] border-[#FF6B1A]/70 shadow-[0_0_0_1px_rgba(255,107,26,0.25)]'
                      : 'bg-[#0F141E] border-white/12'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                          idx === 0
                            ? 'bg-[#FF6B1A] text-[#07090D]'
                            : 'bg-white/10 text-white/80'
                        }`}
                      >
                        #{idx + 1} · {direction}
                      </span>
                      <span className="font-telemetry text-sm font-bold text-white/80 whitespace-nowrap">
                        {mins} min · {formatKm(liveDistanceKm, lang)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onExit();
                        onSelectStation(station.id);
                      }}
                      className="w-full flex items-center gap-3 text-left cursor-pointer group"
                    >
                      <ChainBadge brand={station.brand} stationName={station.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-extrabold leading-tight text-white group-hover:text-[#FF6B1A] transition-colors truncate">
                          {title}
                        </h2>
                        <p className="text-xs text-white/60 truncate mt-0.5">
                          {station.city}
                          {freshness
                            ? ` · ${isLiveFeed ? 'Fintraffic Live' : freshness.relative}`
                            : ''}
                          {!isLiveFeed && priceEntry?.reporterHandle
                            ? ` · @${priceEntry.reporterHandle}`
                            : !isLiveFeed && priceEntry?.isGuest
                            ? fi
                              ? ' · Vieras'
                              : ' · Guest'
                            : ''}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-baseline justify-between gap-2 pt-1">
                      <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                        <span className="font-telemetry text-[40px] font-black leading-none text-white">
                          {formatPriceNum(item.effectivePrice, lang)}
                        </span>
                        <span className="text-base font-bold text-white/65">
                          {fuelPriceUnit(item.fuelType)}
                        </span>
                      </div>

                      {item.netSavingsVsLocalMedianEur > 0.05 && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-extrabold whitespace-nowrap">
                          {fi
                            ? `Säästät ${formatEur(item.netSavingsVsLocalMedianEur, lang)}`
                            : `Save ${formatEur(item.netSavingsVsLocalMedianEur, lang)}`}
                        </span>
                      )}
                    </div>
                  </div>

                  <a
                    href={navUrl}
                    {...navLinkProps}
                    className={`w-full inline-flex items-center justify-center gap-2.5 h-14 px-4 rounded-xl text-base font-extrabold transition-colors ${
                      idx === 0
                        ? 'bg-[#FF6B1A] hover:bg-[#ff7d36] text-[#07090D]'
                        : 'bg-white hover:bg-white/90 text-[#07090D]'
                    }`}
                  >
                    {navApp === 'waze' ? (
                      <WazeIcon className="w-5 h-5 shrink-0" />
                    ) : apple ? (
                      <AppleMapsIcon className="w-5 h-5 shrink-0" />
                    ) : (
                      <GoogleMapsIcon className="w-5 h-5 shrink-0" />
                    )}
                    <Navigation className="w-4 h-4 shrink-0" />
                    <span>{fi ? `Aja (${navLabel})` : `Drive (${navLabel})`}</span>
                  </a>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="max-w-lg mx-auto my-10 p-6 rounded-2xl bg-[#0F141E] border border-white/12 text-center space-y-3">
            <Zap className="w-9 h-9 text-[#FF6B1A] mx-auto" />
            <h2 className="text-xl font-extrabold text-white">
              {fi ? 'Ei tuoreita hintoja 35 km säteellä' : 'No live prices within 35 km'}
            </h2>
            <p className="text-sm text-white/70 leading-relaxed">
              {fi
                ? 'Ilmoita ohiajamasi aseman hinta puheella — muut autoilijat näkevät sen heti.'
                : 'Report a station price by voice as you pass by so nearby drivers see it right away.'}
            </p>
          </div>
        )}
      </main>

      {/* Giant Safe Bottom Action: One-Tap Voice Reporting */}
      <footer className="shrink-0 px-4 py-3 border-t border-white/10 bg-[#0D1118]">
        <div className="max-w-5xl mx-auto">
          <button
            type="button"
            onClick={() => {
              onExit();
              onOpenReport(nearestId);
            }}
            className="w-full inline-flex items-center justify-center gap-3 h-14 px-5 rounded-2xl bg-white/12 hover:bg-white/18 border border-white/15 text-base font-extrabold text-white cursor-pointer transition-colors"
          >
            <Mic className="w-5 h-5 text-[#FF6B1A]" />
            <span>
              {fi ? 'Ilmoita hinta (puhe tai käsin)' : 'Report price (voice or manual)'}
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
};
