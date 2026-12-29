import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRinging,
  BellSlash,
  CaretRight,
  CheckCircle,
  Minus,
  Plus,
  TrendUp,
} from '@phosphor-icons/react';
import {
  fuelPriceUnit,
  fuelShortLabel,
  type AlertSettings,
  type CarProfile,
  type EvaluatedStation,
  type FuelType,
  type HikeRadarAnalysis,
} from '../types/fuel';
import {
  formatDecimal,
  formatEur,
  formatKm,
  formatPriceNum,
  type Language,
} from '../i18n/translations';
import { getCleanStationTitle } from '../engine/stationDisplay';
import { getEffectiveConsumption } from '../engine/fuelMath';
import { carTitle } from '../engine/garageForms';
import { finnishWeekday } from '../engine/finnishTime';
import { targetPrice } from '../engine/priceAlerts';
import { computeWeeklyRhythm, labelledDays, type PriceHistory } from '../engine/priceHistory';
import { fetchMarketSnapshot, type MarketSnapshot } from '../services/marketDb';
import {
  getActivePushSubscription,
  isIosNeedsHomeScreen,
  isWebPushSupported,
  subscribeToBackgroundPush,
  syncBackgroundAlertRules,
  unsubscribeFromBackgroundPush,
} from '../services/pushAlertsDb';
import { ChainBadge } from './BrandIcons';
import { ToggleSwitch } from './ToggleSwitch';

interface RadarViewProps {
  fuelType: FuelType;
  car: CarProfile;
  radar: HikeRadarAnalysis;
  history: PriceHistory;
  nearbyEvaluated: EvaluatedStation[];
  alertSettings: AlertSettings;
  isSignedIn?: boolean;
  favoriteStationIds?: string[];
  lang: Language;
  onUpdateAlertSettings: (next: AlertSettings) => void;
  onSelectStation: (stationId: string) => void;
  onToggleNotifications: (on: boolean) => void;
  onSignIn?: () => void;
}

const WEEKDAY_SHORT: Record<Language, string[]> = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  fi: ['Su', 'Ma', 'Ti', 'Ke', 'To', 'Pe', 'La'],
};

const RADIUS_PRESETS = [5, 15, 30, 50] as const;

export const RadarView: React.FC<RadarViewProps> = ({
  fuelType,
  car,
  radar,
  history,
  nearbyEvaluated,
  alertSettings,
  isSignedIn = false,
  favoriteStationIds = [],
  lang,
  onUpdateAlertSettings,
  onSelectStation,
  onToggleNotifications,
  onSignIn,
}) => {
  const isFi = lang === 'fi';
  const isEv = fuelType === 'EV';
  const priceUnit = fuelPriceUnit(fuelType);
  const fuelLabel = fuelShortLabel(fuelType, lang);
  const minTarget = isEv ? 0.05 : 0.8;
  const maxTarget = isEv ? 1.5 : 3.5;
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pushActive, setPushActive] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [leaguePushOn, setLeaguePushOn] = useState(false);
  const [tripKm, setTripKm] = useState<number>(180);
  const [tripRoundTrip, setTripRoundTrip] = useState<boolean>(false);
  const [tripPeople, setTripPeople] = useState<number>(1);
  const [market, setMarket] = useState<MarketSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    void fetchMarketSnapshot().then((m) => {
      if (active) setMarket(m);
    });
    return () => {
      active = false;
    };
  }, []);
  const pushSupported = isWebPushSupported();
  const iosNeedsInstall = isIosNeedsHomeScreen();
  const nearestTown = nearbyEvaluated[0]?.station.city ?? '';

  useEffect(() => {
    if (!pushSupported) return;
    let active = true;
    void getActivePushSubscription()
      .then((sub) => {
        if (active) setPushActive(Boolean(sub));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pushSupported]);

  const handleToggleBackgroundPush = async () => {
    if (pushBusy) return;
    if (!isSignedIn) {
      onSignIn?.();
      return;
    }
    setPushBusy(true);
    setPushMsg(null);
    try {
      if (pushActive) {
        await unsubscribeFromBackgroundPush();
        setPushActive(false);
        setPushMsg(isFi ? 'Taustailmoitukset pois päältä.' : 'Background alerts turned off.');
      } else {
        const res = await subscribeToBackgroundPush();
        if (!res.ok) {
          setPushMsg(
            res.error === 'denied'
              ? isFi
                ? 'Selain esti ilmoitukset — salli ne sivuston asetuksista.'
                : 'Notifications blocked in browser settings.'
              : isFi
              ? 'Push-ilmoitusten käyttöönotto epäonnistui.'
              : 'Could not enable push alerts.'
          );
          return;
        }
        setPushActive(true);
        await syncBackgroundAlertRules({
          favoriteStationIds,
          targetFuel: fuelType,
          targetPrice: alertSettings.targetPriceEnabled ? currentFuelTarget : null,
          hikeTown: nearestTown,
          hikeEnabled: alertSettings.hikeContagionEnabled,
          leagueResultEnabled: leaguePushOn,
        });
        setPushMsg(
          isFi
            ? 'Taustailmoitukset käytössä — toimii myös sovelluksen ollessa suljettuna.'
            : 'Background push active — works even when the app is closed.'
        );
      }
    } finally {
      setPushBusy(false);
    }
  };

  const currentFuelTarget = targetPrice(alertSettings, fuelType);

  const [targetDraft, setTargetDraft] = useState<string>(() =>
    formatPriceNum(currentFuelTarget, lang)
  );
  const [isEditingTarget, setIsEditingTarget] = useState(false);

  useEffect(() => {
    if (!isEditingTarget) {
      setTargetDraft(formatPriceNum(currentFuelTarget, lang));
    }
  }, [currentFuelTarget, lang, isEditingTarget]);

  const setFuelTarget = (nextPrice: number) => {
    const clamped = Number(Math.max(minTarget, Math.min(maxTarget, nextPrice)).toFixed(3));
    onUpdateAlertSettings({
      ...alertSettings,
      targetEffectivePriceByFuel: {
        ...alertSettings.targetEffectivePriceByFuel,
        [fuelType]: clamped,
      },
    });
  };

  // Live Target Price matches within user's chosen radius
  const targetStatus = useMemo(() => {
    const trustedInRadius = nearbyEvaluated
      .filter(
        (e) =>
          e.hasPrice &&
          e.antiTroll.status !== 'suspected_troll' &&
          e.distanceKm <= alertSettings.targetRadiusKm
      )
      .sort((a, b) => a.effectivePrice - b.effectivePrice);

    const matching = trustedInRadius.filter((e) => e.effectivePrice <= currentFuelTarget + 0.0005);
    return {
      matching,
      cheapestInRadius: trustedInRadius[0] ?? null,
    };
  }, [nearbyEvaluated, alertSettings.targetRadiusKm, currentFuelTarget]);

  const { days, isLocal } = history;
  const hasChartData = days.length >= 2;
  const lowest = hasChartData ? Math.min(...days.map((d) => d.minPrice)) : null;
  const highest = hasChartData ? Math.max(...days.map((d) => d.maxPrice)) : null;
  // SVG 14-Day Cycle Chart geometry
  const width = 360;
  const height = 158;
  const padX = 36;
  const padRight = 14;
  const padY = 14;
  const plotW = width - padX - padRight;
  const plotH = height - padY - 26;

  const baseVals = hasChartData
    ? days
        .flatMap((d) => [d.minPrice, d.maxPrice])
        .concat(radar.localMedianNow > 0 ? [radar.localMedianNow] : [])
    : [1.6, 1.9];
  const rawMin = Math.min(...baseVals);
  const rawMax = Math.max(...baseVals);
  const includeTargetInScale =
    alertSettings.targetPriceEnabled &&
    currentFuelTarget >= rawMin - 0.12 &&
    currentFuelTarget <= rawMax + 0.12;

  const minVal =
    Math.min(rawMin, includeTargetInScale ? currentFuelTarget : rawMin) - 0.015;
  const maxVal =
    Math.max(rawMax, includeTargetInScale ? currentFuelTarget : rawMax) + 0.015;
  const span = Math.max(0.05, maxVal - minVal);

  const xAt = (idx: number) =>
    padX + (days.length > 1 ? (idx / (days.length - 1)) * plotW : plotW / 2);
  const yAt = (val: number) => padY + plotH - ((val - minVal) / span) * plotH;

  const avgPath = days
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(pt.avgPrice).toFixed(1)}`)
    .join(' ');

  const bandPolygon = [
    ...days.map((pt, i) => `${xAt(i).toFixed(1)},${yAt(pt.maxPrice).toFixed(1)}`),
    ...[...days]
      .reverse()
      .map((pt, ri) => `${xAt(days.length - 1 - ri).toFixed(1)},${yAt(pt.minPrice).toFixed(1)}`),
  ].join(' ');

  const medianY = yAt(radar.localMedianNow);
  const showTargetLine =
    alertSettings.targetPriceEnabled &&
    currentFuelTarget >= minVal &&
    currentFuelTarget <= maxVal;
  const targetY = yAt(currentFuelTarget);

  const activeIdx = Math.min(hoveredIdx ?? days.length - 1, days.length - 1);
  const activePoint = hasChartData ? days[activeIdx] : undefined;
  const prevPoint = activeIdx > 0 ? days[activeIdx - 1] : null;
  const dayDeltaCents =
    activePoint && prevPoint ? (activePoint.avgPrice - prevPoint.avgPrice) * 100 : null;

  const labelled = new Set(labelledDays(days.length));

  const verdictColor =
    radar.verdict === 'fill_now'
      ? 'text-[var(--signal-danger)]'
      : radar.verdict === 'watch'
      ? 'text-[var(--signal-warn)]'
      : 'text-[var(--signal-best)]';

  const verdictDotBg =
    radar.verdict === 'fill_now'
      ? 'bg-[var(--signal-danger)]'
      : radar.verdict === 'watch'
      ? 'bg-[var(--signal-warn)]'
      : 'bg-[var(--signal-best)]';

  const verdictLabel =
    radar.verdict === 'fill_now'
      ? isEv
        ? isFi
          ? 'Lataa nyt'
          : 'Charge now'
        : isFi
        ? 'Tankkaa nyt'
        : 'Fill up now'
      : radar.verdict === 'watch'
      ? isFi
        ? 'Seuraa tilannetta'
        : 'Watch closely'
      : isFi
      ? 'Odota laskua'
      : 'Wait for drift';

  const centsUnit = isFi ? 'snt' : 'c';
  /** What the rise seen nearby costs on a typical fill-up; 0 when none has been seen */
  const riseCostEur = (radar.avgSpikeCents / 100) * car.typicalFillLiters;

  const topSpiking = radar.spikingStations.slice(0, 3);
  const topHoldouts = (
    radar.holdoutStations.length > 0
      ? radar.holdoutStations
      : radar.holdoutBestStation
      ? [radar.holdoutBestStation]
      : []
  ).slice(0, topSpiking.length > 0 ? 3 : 2);

  const todayDow = finnishWeekday();

  const browserPerm: NotificationPermission | 'unsupported' =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';
  const notifies = alertSettings.browserNotificationsEnabled && browserPerm === 'granted';

  const electricitySection = market?.electricity ? (
    <section className="px-4 py-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-[var(--text-primary)]">
            {isFi ? 'Pörssisähkö nyt (Suomi)' : 'Spot electricity now (Finland)'}
          </h3>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {isFi
              ? 'Sisältää ALV 25,5 % · vertailu sähköauton kotilataukseen'
              : 'Incl. 25.5% VAT · EV home charging cost benchmark'}
          </p>
        </div>
        <span
          className={`shrink-0 px-2 py-0.5 rounded-full font-telemetry text-xs font-bold ${
            market.electricity.nowCentsKwh <= 6
              ? 'bg-[var(--signal-best-faint)] text-[var(--signal-best)]'
              : market.electricity.nowCentsKwh >= 15
              ? 'bg-[var(--signal-danger-bg)] text-[var(--signal-danger)]'
              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
          }`}
        >
          {formatDecimal(market.electricity.nowCentsKwh, 2, lang)}{' '}
          {isFi ? 'snt/kWh' : 'c/kWh'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-center">
        <div>
          <div className="text-xs text-[var(--text-muted)]">{isFi ? 'Nyt' : 'Now'}</div>
          <div className="font-telemetry text-sm font-bold text-[var(--accent-text)]">
            {formatDecimal(market.electricity.nowCentsKwh, 2, lang)} {isFi ? 'snt' : 'c'}
          </div>
        </div>
        <div>
          <div className="text-xs text-[var(--text-muted)]">
            {isFi ? 'Tänään ka.' : 'Today avg'}
          </div>
          <div className="font-telemetry text-sm font-bold text-[var(--text-primary)]">
            {formatDecimal(market.electricity.todayAvgCentsKwh, 2, lang)} {isFi ? 'snt' : 'c'}
          </div>
        </div>
        <div>
          <div className="text-xs text-[var(--text-muted)]">
            {isFi ? 'Sähkö 100 km*' : 'EV 100 km*'}
          </div>
          <div className="font-telemetry text-sm font-bold text-[var(--signal-best)]">
            {formatDecimal(
              Math.max(0, (market.electricity.nowCentsKwh / 100) * (isEv ? getEffectiveConsumption(car) : 18)),
              2,
              lang
            )}{' '}
            €
          </div>
        </div>
      </div>

      {market.electricity.hourly.length >= 6 &&
        (() => {
          const hrs = market.electricity.hourly;
          const maxSpot = Math.max(4, ...hrs.map((h) => h.centsKwh));
          const minSpot = Math.min(0, ...hrs.map((h) => h.centsKwh));
          const spotSpan = Math.max(1, maxSpot - minSpot);
          const w = 280;
          const h = 54;
          const barW = w / hrs.length;
          return (
            <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1.5">
              <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14 overflow-visible" aria-hidden="true">
                {hrs.map((pt, i) => {
                  const normalized = Math.max(0.06, (pt.centsKwh - minSpot) / spotSpan);
                  const bh = Math.max(3, normalized * (h - 6));
                  const x = i * barW + 1;
                  const y = h - bh;
                  const fill = pt.isNow
                    ? '#FF6B1A'
                    : pt.centsKwh <= 5
                    ? '#10B981'
                    : pt.centsKwh >= 15
                    ? '#EF4444'
                    : '#38BDF8';
                  return (
                    <rect
                      key={pt.hour}
                      x={x.toFixed(1)}
                      y={y.toFixed(1)}
                      width={Math.max(2, barW - 2).toFixed(1)}
                      height={bh.toFixed(1)}
                      rx="1.5"
                      fill={fill}
                      opacity={pt.isNow ? 1 : 0.78}
                    />
                  );
                })}
              </svg>
              <div className="flex items-center justify-between gap-2 font-telemetry text-xs text-[var(--text-muted)]">
                <span>00:00</span>
                <span>
                  {formatDecimal(market.electricity.todayMinCentsKwh, 1, lang)}–
                  {formatDecimal(market.electricity.todayMaxCentsKwh, 1, lang)}{' '}
                  {isFi ? 'snt' : 'c'}
                </span>
                <span>23:00</span>
              </div>
              {market.electricity.cheapestUpcoming && (
                <p className="text-xs text-[var(--text-secondary)]">
                  {isFi
                    ? `Edullisin lataustunti: klo ${market.electricity.cheapestUpcoming.hour} (${formatDecimal(market.electricity.cheapestUpcoming.centsKwh, 2, lang)} snt/kWh) · *pelkkä energia (${formatDecimal(isEv ? getEffectiveConsumption(car) : 18, 0, lang)} kWh/100 km)`
                    : `Cheapest charging hour: ${market.electricity.cheapestUpcoming.hour} (${formatDecimal(market.electricity.cheapestUpcoming.centsKwh, 2, lang)} c/kWh) · *energy only (${formatDecimal(isEv ? getEffectiveConsumption(car) : 18, 0, lang)} kWh/100 km)`}
                </p>
              )}
            </div>
          );
        })()}
    </section>
  ) : null;

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* In EV mode, show live Finnish spot electricity right at the top and skip petrol oil clutter */}
      {isEv && electricitySection}

      {/* Section 1: Verdict, Live Risk & Tank Impact */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold">
              <span
                className={`w-2 h-2 rounded-full ${
                  radar.hasLiveData ? verdictDotBg : 'bg-[var(--text-muted)]'
                }`}
              />
              <span className={radar.hasLiveData ? verdictColor : 'text-[var(--text-secondary)]'}>
                {radar.hasLiveData
                  ? verdictLabel
                  : isFi
                  ? 'Live-tutka valmiina'
                  : 'Live radar ready'}
              </span>
            </div>
            <h2 className="text-[18px] font-bold tracking-tight leading-snug">
              {radar.headline}
            </h2>
          </div>

          {radar.hasLiveData && (
            <div className="text-right shrink-0">
              <div className={`font-telemetry text-[28px] font-bold leading-none ${verdictColor}`}>
                {radar.riskScore}
                <span className="text-xs font-medium text-[var(--text-muted)]">/100</span>
              </div>
              <div className="text-[12px] text-[var(--text-muted)] mt-1">
                {isFi ? 'Nousuriski' : 'Hike risk'}
              </div>
            </div>
          )}
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{radar.summary}</p>

        {/* Tank Savings Impact + Next Spike Metadata */}
        <div className="space-y-1.5 pt-0.5">
          {riseCostEur > 0 && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">
                {isEv
                  ? isFi
                    ? `Säästät ennen nousua (${car.typicalFillLiters} kWh)`
                    : `Saved by charging first (${car.typicalFillLiters} kWh)`
                  : isFi
                  ? `Säästät ennen nousua (${car.typicalFillLiters} L)`
                  : `Saved by filling up first (${car.typicalFillLiters} L)`}
              </span>
              <span className="font-telemetry font-bold text-[var(--signal-best)] whitespace-nowrap">
                ~{formatEur(riseCostEur, lang)}
              </span>
            </div>
          )}

          {!isEv && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">
                {isFi ? 'Seuraava todennäköinen nousu' : 'Next likely spike'}
              </span>
              <span className="font-medium text-[var(--text-primary)] text-right">
                {radar.nextPredictedHikeLabel}
              </span>
            </div>
          )}
        </div>

        {/* Spiking Stations (shown when local wave is detected) */}
        {topSpiking.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--signal-danger)]">
                <TrendUp size={13} weight="bold" />
                <span>
                  {isFi
                    ? `Juuri nousseet (${radar.spikingStations.length})`
                    : `Just jumped nearby (${radar.spikingStations.length})`}
                </span>
              </span>
              <span className="text-[var(--text-muted)]">
                {isEv ? (isFi ? 'Lataushinta' : 'Tariff') : isFi ? 'Tolppahinta' : 'Pump sign'}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--signal-danger)]/25 bg-[var(--signal-danger-faint)] overflow-hidden">
              {topSpiking.map((item) => {
                const jumpCents =
                  (item.pumpPrice - (item.priceEntry?.previousPrice ?? item.pumpPrice)) * 100;
                return (
                  <button
                    key={item.station.id}
                    type="button"
                    onClick={() => onSelectStation(item.station.id)}
                    className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ChainBadge brand={item.station.brand} stationName={item.station.name} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {getCleanStationTitle(item.station)}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)]">
                          {formatKm(item.distanceKm, lang)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-telemetry text-xs font-bold text-[var(--signal-danger)] whitespace-nowrap">
                          +{formatDecimal(jumpCents, 1, lang)} {centsUnit}
                        </div>
                        <div className="font-telemetry text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                          {formatPriceNum(item.pumpPrice, lang)} {isEv ? '€/kWh' : '€'}
                        </div>
                      </div>
                      <CaretRight size={14} className="text-[var(--text-muted)]" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Cheapest Holdouts / Best Local Picks */}
        {topHoldouts.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-semibold text-[var(--text-secondary)]">
                {topSpiking.length > 0
                  ? isFi
                    ? 'Halvimmat ennen nousua'
                    : 'Cheapest holdouts nearby'
                  : isFi
                  ? 'Edullisimmat lähiasemat'
                  : 'Best local stations right now'}
              </span>
              <span className="text-[var(--text-muted)]">
                {isFi ? 'Oma hintasi' : 'Effective'}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
              {topHoldouts.map((item) => (
                <button
                  key={item.station.id}
                  type="button"
                  onClick={() => onSelectStation(item.station.id)}
                  className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ChainBadge brand={item.station.brand} stationName={item.station.name} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {getCleanStationTitle(item.station)}
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)]">
                        {formatKm(item.distanceKm, lang)}
                        {item.loyalty.totalDiscountEurPerLiter > 0 && (
                          <span className="text-[var(--signal-best)]">
                            {' '}
                            · -{formatDecimal(item.loyalty.totalDiscountEurPerLiter * 100, 1, lang)}{' '}
                            {centsUnit}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-telemetry text-sm font-bold text-[var(--signal-best)] whitespace-nowrap">
                      {formatPriceNum(item.effectivePrice, lang)} {isEv ? '€/kWh' : '€'}
                    </span>
                    <CaretRight size={14} className="text-[var(--text-muted)]" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 2: 14-Day Cycle Telemetry Chart + 7-Day Finnish Rhythm */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold">
              {isFi ? `${fuelLabel}, 14 vrk` : `${fuelLabel}, last 14 days`}
            </h3>
            {hasChartData && (
              <p className="text-[12px] text-[var(--text-muted)]">
                {isLocal
                  ? isFi
                    ? 'Lähiasemat (35 km)'
                    : 'Stations nearby (35 km)'
                  : isFi
                  ? 'Koko Suomi: läheltä on vielä liian vähän hintoja'
                  : 'All of Finland: too few prices nearby yet'}
              </p>
            )}
            <p className="text-[12px] text-[var(--text-muted)]">
              {activePoint
                ? `${formatPriceNum(activePoint.minPrice, lang)}–${formatPriceNum(
                    activePoint.maxPrice,
                    lang
                  )} €`
                : isFi
                ? 'Viikkopiikit merkitty punaisella'
                : 'Mid-week spikes marked in red'}
            </p>
          </div>

          {activePoint && (
            <div className="text-right shrink-0">
              <div className="flex items-center justify-end gap-1.5 text-[12px]">
                <span className="text-[var(--text-muted)]">
                  {WEEKDAY_SHORT[lang][activePoint.dayOfWeek]} {activePoint.dayLabel}
                </span>
                {dayDeltaCents !== null && Math.abs(dayDeltaCents) >= 0.3 && (
                  <span
                    className={`font-telemetry font-bold ${
                      dayDeltaCents > 0 ? 'text-[var(--signal-danger)]' : 'text-[var(--signal-best)]'
                    }`}
                  >
                    {dayDeltaCents > 0 ? '+' : ''}
                    {formatDecimal(dayDeltaCents, 1, lang)} {centsUnit}
                  </span>
                )}
              </div>
              <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] whitespace-nowrap">
                {formatPriceNum(activePoint.avgPrice, lang)} {priceUnit}
              </div>
            </div>
          )}
        </div>

        {hasChartData ? (
          <>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto overflow-visible select-none touch-pan-y"
              role="img"
              aria-label={
                isFi
                  ? `${fuelLabel}: hinnat 14 vuorokauden ajalta`
                  : `${fuelLabel} prices of the last 14 days`
              }
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {[0, 0.5, 1].map((frac) => {
                const val = minVal + frac * span;
                const y = yAt(val);
                return (
                  <g key={frac}>
                    <line
                      x1={padX}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeWidth="1"
                    />
                    <text
                      x={padX - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize="10"
                      fill="var(--text-muted)"
                      className="font-telemetry"
                    >
                      {formatDecimal(val, 2, lang)}
                    </text>
                  </g>
                );
              })}

              {/* Min–Max spread band */}
              <polygon points={bandPolygon} fill="var(--text-primary)" fillOpacity="0.06" />

              {/* Live local median dashed line */}
              {radar.localMedianNow > 0 && (
                <line
                  x1={padX}
                  x2={width - padRight}
                  y1={medianY}
                  y2={medianY}
                  stroke="var(--signal-best)"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
              )}

              {/* User's Target Alert dashed line */}
              {showTargetLine && (
                <line
                  x1={padX}
                  x2={width - padRight}
                  y1={targetY}
                  y2={targetY}
                  stroke="var(--signal-sky)"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
              )}

              {/* Active vertical crosshair */}
              {activePoint && (
                <line
                  x1={xAt(activeIdx)}
                  x2={xAt(activeIdx)}
                  y1={padY}
                  y2={padY + plotH}
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              )}

              {/* Primary curve */}
              <path
                d={avgPath}
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              {days.map((pt, idx) => {
                const cx = xAt(idx);
                const cy = yAt(pt.avgPrice);
                const isActive = activeIdx === idx;
                const sliceW = plotW / (days.length - 1);
                return (
                  <g
                    key={pt.dateIso}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - sliceW / 2}
                      y={padY - 4}
                      width={sliceW}
                      height={plotH + 14}
                      fill="transparent"
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 4.8 : pt.isHikeDay ? 3.8 : 2.3}
                      fill={pt.isHikeDay ? 'var(--signal-danger)' : 'var(--accent-primary)'}
                      stroke="var(--bg-surface)"
                      strokeWidth="1.5"
                    />
                    {labelled.has(idx) && (
                      <text
                        x={cx}
                        y={height - 4}
                        textAnchor={
                          idx === 0 ? 'start' : idx === days.length - 1 ? 'end' : 'middle'
                        }
                        fontSize="10"
                        fill={isActive ? 'var(--text-primary)' : 'var(--text-muted)'}
                        fontWeight={isActive ? '700' : '500'}
                      >
                        {WEEKDAY_SHORT[lang][pt.dayOfWeek]} {pt.dayLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Crisp inline chart legend */}
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 rounded-full bg-[var(--accent-primary)]" />
                <span>{isFi ? 'Keskihinta' : 'Average'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--signal-danger)]" />
                <span>{isFi ? 'Nousupiikki' : 'Hike peak'}</span>
              </span>
              {radar.localMedianNow > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 border-t border-dashed border-[var(--signal-best)]" />
                  <span>{isFi ? 'Mediaani' : 'Median'}</span>
                </span>
              )}
              {showTargetLine && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 border-t border-dashed border-[var(--signal-sky)]" />
                  <span>{isFi ? 'Tavoite' : 'Target'}</span>
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="px-3.5 py-5 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] text-center space-y-1">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              {isFi ? 'Kerätään 14 vrk:n hintahistoriaa' : 'Collecting 14-day price history'}
            </div>
            <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
              {isFi
                ? 'Hintakäyrä piirtyy automaattisesti, kun käyttäjät ilmoittavat live-hintoja eri päivinä.'
                : 'The trend chart builds automatically as drivers submit live price reports across days.'}
            </p>
          </div>
        )}

        {/* Flat 3-column inline telemetry strip */}
        <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-1">
          <div className="pr-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {isFi ? '14 vrk alin' : '14d low'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5 whitespace-nowrap">
              {lowest !== null ? `${formatPriceNum(lowest, lang)} ${isEv ? '€/kWh' : '€'}` : '—'}
            </div>
          </div>
          <div className="px-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {isFi ? 'Lähimediaani' : 'Local median'}
            </div>
            <div className="font-telemetry text-sm font-bold mt-0.5 whitespace-nowrap">
              {radar.localMedianNow > 0
                ? `${formatPriceNum(radar.localMedianNow, lang)} ${isEv ? '€/kWh' : '€'}`
                : '—'}
            </div>
          </div>
          <div className="pl-3">
            <div className="text-[12px] text-[var(--text-muted)]">
              {isFi ? '14 vrk ylin' : '14d peak'}
            </div>
            <div className="font-telemetry text-sm font-bold text-[var(--signal-danger)] mt-0.5 whitespace-nowrap">
              {highest !== null ? `${formatPriceNum(highest, lang)} ${isEv ? '€/kWh' : '€'}` : '—'}
            </div>
          </div>
        </div>

        {/* 7-Day Pump Rhythm (petrol/diesel weekly pricing cycle; hidden in EV mode) */}
        {!isEv && (() => {
          const rhythm = computeWeeklyRhythm(days);
          const dayName = (dow: number) =>
            (isFi ? WEEKDAY_SHORT.fi[dow] : WEEKDAY_SHORT.en[dow]).toLowerCase();
          const subtitle = !rhythm.isLive
            ? isFi
              ? 'Tyypillinen rytmi · ma–ti halvin'
              : 'Typical pattern · Mon–Tue low'
            : rhythm.cheapestDow !== null && rhythm.peakDow !== null
            ? isFi
              ? `Halvin ${dayName(rhythm.cheapestDow)} · Piikki ${dayName(rhythm.peakDow)}`
              : `Low ${WEEKDAY_SHORT.en[rhythm.cheapestDow]} · Peak ${WEEKDAY_SHORT.en[rhythm.peakDow]}`
            : isFi
            ? 'Tasainen hintataso'
            : 'Steady prices';

          return (
            <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {isFi ? 'Suomen viikkorytmi' : 'Finland weekly rhythm'}
                </span>
                <span className="text-[var(--text-muted)] text-right">{subtitle}</span>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {rhythm.bars.map((day) => {
                  const isToday = day.dow === todayDow;
                  const barColor =
                    day.tone === 'empty'
                      ? 'bg-[var(--border-subtle)]'
                      : day.tone === 'peak'
                      ? 'bg-[var(--signal-danger)]'
                      : day.tone === 'high'
                      ? 'bg-[var(--accent-primary)]/75'
                      : day.tone === 'mid'
                      ? 'bg-[var(--text-muted)]/45'
                      : 'bg-[var(--signal-best)]';
                  const barTitle =
                    day.avgPrice !== null
                      ? `${isFi ? day.fi : day.en}: ${formatPriceNum(day.avgPrice, lang)} €/L`
                      : undefined;
                  return (
                    <div
                      key={day.dow}
                      title={barTitle}
                      className={`flex flex-col items-center gap-1 py-1.5 rounded-lg border transition-colors ${
                        isToday
                          ? 'bg-[var(--bg-elevated)] border-[var(--accent-primary)]/60'
                          : 'border-transparent'
                      }`}
                    >
                      <div className="w-full h-7 flex items-end justify-center px-2">
                        <div
                          className={`w-full max-w-[14px] rounded-t-sm ${barColor}`}
                          style={{ height: `${Math.max(16, day.level)}%` }}
                        />
                      </div>
                      <span
                        className={`text-[12px] leading-none ${
                          isToday
                            ? 'font-bold text-[var(--text-primary)]'
                            : 'font-medium text-[var(--text-muted)]'
                        }`}
                      >
                        {isFi ? day.fi : day.en}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </section>

      {/* Section 3: Live Smart Alerts */}
      <section className="px-4 py-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold">{isFi ? 'Älyhälytykset' : 'Smart alerts'}</h3>
            <p className="text-[12px] text-[var(--text-muted)]">
              {isFi ? 'Toimivat, kun BensaTutka on auki.' : 'They work while BensaTutka is open.'}
            </p>
          </div>

          {browserPerm === 'denied' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[12px] font-medium bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)] shrink-0">
              <BellSlash size={14} weight="regular" />
              <span>{isFi ? 'Estetty selaimessa' : 'Blocked in the browser'}</span>
            </span>
          ) : (
            <button
              type="button"
              aria-pressed={notifies}
              onClick={() => onToggleNotifications(!notifies)}
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                notifies
                  ? 'bg-[var(--signal-best-bg)] text-[var(--signal-best)] border-[var(--signal-best)]/25'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-subtle)]'
              }`}
            >
              {notifies ? <BellRinging size={14} weight="duotone" /> : <Bell size={14} weight="regular" />}
              <span>
                {notifies
                  ? isFi
                    ? 'Ilmoitukset päällä'
                    : 'Notifications on'
                  : isFi
                  ? 'Ota ilmoitukset'
                  : 'Turn on notifications'}
              </span>
            </button>
          )}
        </div>

        <form onSubmit={(e) => e.preventDefault()} className="space-y-3.5">
          {!isEv && (
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {isFi ? 'Hintanousun ennakkovaroitus' : 'Hike wave early warning'}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {isFi
                    ? 'Hälytä, kun 2+ lähiasemaa nousee +7 snt/L'
                    : 'Alert when 2+ nearby stations jump +7 c/L'}
                </div>
              </div>
              <ToggleSwitch
                name="hikeContagionEnabled"
                checked={alertSettings.hikeContagionEnabled}
                onChange={(checked) =>
                  onUpdateAlertSettings({ ...alertSettings, hikeContagionEnabled: checked })
                }
              />
            </label>
          )}

          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {isFi ? '14 vrk:n pohjahintahälytys' : '14-day local low alerts'}
              </div>
              <div className="text-[12px] text-[var(--text-muted)]">
                {isFi
                  ? 'Hälytä, kun hinta alittaa kahden viikon alimman'
                  : 'Alert when a price goes below the two-week low'}
              </div>
            </div>
            <ToggleSwitch
              name="localLowAlertEnabled"
              checked={alertSettings.localLowAlertEnabled}
              onChange={(checked) =>
                onUpdateAlertSettings({ ...alertSettings, localLowAlertEnabled: checked })
              }
            />
          </label>

          <div className="space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {isFi ? `Tavoitehinta · ${fuelLabel}` : `Target ${fuelLabel} net price`}
                </div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {isEv
                    ? isFi
                      ? 'Ilmoita, kun hinta alittaa tavoiterajan'
                      : 'Notify when price drops below target'
                    : isFi
                    ? 'Ilmoita, kun oma hinta alittaa rajan'
                    : 'Notify when net price drops below target'}
                </div>
              </div>
              <ToggleSwitch
                name="targetPriceEnabled"
                checked={alertSettings.targetPriceEnabled}
                onChange={(checked) =>
                  onUpdateAlertSettings({ ...alertSettings, targetPriceEnabled: checked })
                }
              />
            </label>

            {alertSettings.targetPriceEnabled && (
              <div className="space-y-2.5 pt-0.5">
                {/* Target price stepper + 14d low preset */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <label htmlFor="target-price" className="text-[var(--text-muted)]">
                      {isFi
                        ? `Tavoite ${fuelLabel} (${priceUnit})`
                        : `Target ${fuelLabel} (${priceUnit})`}
                    </label>
                    {isLocal && lowest !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingTarget(false);
                          setFuelTarget(lowest);
                        }}
                        className="text-[12px] font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                      >
                        {isFi
                          ? `Aseta 14 vrk alin (${formatPriceNum(lowest, lang)} ${isEv ? '€/kWh' : '€'})`
                          : `Use 14d low (${formatPriceNum(lowest, lang)} ${isEv ? '€/kWh' : '€'})`}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={isFi ? 'Laske tavoitetta 1 sentillä' : 'Decrease target by 1 cent'}
                      onClick={() => {
                        setIsEditingTarget(false);
                        setFuelTarget(currentFuelTarget - 0.01);
                      }}
                      className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer shrink-0"
                    >
                      <Minus size={14} weight="bold" />
                    </button>

                    <input
                      id="target-price"
                      name="targetEffectivePrice"
                      type="text"
                      inputMode="decimal"
                      value={targetDraft}
                      onFocus={() => setIsEditingTarget(true)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setTargetDraft(raw);
                        const parsed = Number.parseFloat(raw.replace(',', '.'));
                        if (!Number.isNaN(parsed) && parsed >= minTarget && parsed <= maxTarget) {
                          setFuelTarget(parsed);
                        }
                      }}
                      onBlur={() => {
                        setIsEditingTarget(false);
                        setTargetDraft(formatPriceNum(currentFuelTarget, lang));
                      }}
                      className="flex-1 min-w-0 text-center px-3 h-10 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 font-telemetry text-sm font-bold"
                    />

                    <button
                      type="button"
                      aria-label={isFi ? 'Nosta tavoitetta 1 sentillä' : 'Increase target by 1 cent'}
                      onClick={() => {
                        setIsEditingTarget(false);
                        setFuelTarget(currentFuelTarget + 0.01);
                      }}
                      className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer shrink-0"
                    >
                      <Plus size={14} weight="bold" />
                    </button>
                  </div>
                </div>

                {/* Radius preset chips */}
                <div className="space-y-1.5">
                  <div className="text-[12px] text-[var(--text-muted)]">
                    {isFi ? 'Hälytyssäde' : 'Alert radius'}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {RADIUS_PRESETS.map((km) => {
                      const active = alertSettings.targetRadiusKm === km;
                      return (
                        <button
                          key={km}
                          type="button"
                          onClick={() =>
                            onUpdateAlertSettings({ ...alertSettings, targetRadiusKm: km })
                          }
                          className={`h-8 rounded-lg text-xs font-telemetry font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--bg-elevated)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                              : 'bg-transparent border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {km} km
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Target Match Feedback */}
                {targetStatus.matching.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onSelectStation(targetStatus.matching[0].station.id)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--signal-best-bg)] border border-[var(--signal-best)]/25 hover:brightness-110 transition cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle
                        size={16}
                        weight="duotone"
                        className="text-[var(--signal-best)] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--signal-best)]">
                          {isFi
                            ? `${targetStatus.matching.length} ${
                                targetStatus.matching.length === 1 ? 'asema' : 'asemaa'
                              } alle ${formatPriceNum(currentFuelTarget, lang)} ${isEv ? '€/kWh' : '€'} (${
                                alertSettings.targetRadiusKm
                              } km)`
                            : `${targetStatus.matching.length} ${
                                targetStatus.matching.length === 1 ? 'station' : 'stations'
                              } under ${formatPriceNum(currentFuelTarget, lang)} ${isEv ? '€/kWh' : '€'} right now`}
                        </div>
                        <div className="text-[12px] text-[var(--text-secondary)] truncate">
                          {getCleanStationTitle(targetStatus.matching[0].station)} ·{' '}
                          {formatPriceNum(targetStatus.matching[0].effectivePrice, lang)}{' '}
                          {isEv ? '€/kWh' : '€'} ·{' '}
                          {formatKm(targetStatus.matching[0].distanceKm, lang)}
                        </div>
                      </div>
                    </div>
                    <CaretRight size={14} className="text-[var(--signal-best)] shrink-0" />
                  </button>
                ) : targetStatus.cheapestInRadius ? (
                  <button
                    type="button"
                    onClick={() => onSelectStation(targetStatus.cheapestInRadius!.station.id)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer text-left"
                  >
                    <div className="min-w-0">
                      <div className="text-[12px] text-[var(--text-secondary)]">
                        {isFi
                          ? `Ei vielä alle ${formatPriceNum(currentFuelTarget, lang)} ${isEv ? '€/kWh' : '€'} (${
                              alertSettings.targetRadiusKm
                            } km)`
                          : `None under ${formatPriceNum(currentFuelTarget, lang)} ${isEv ? '€/kWh' : '€'} within ${
                              alertSettings.targetRadiusKm
                            } km yet`}
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)] truncate mt-0.5">
                        {isFi ? 'Lähin nyt' : 'Closest now'}:{' '}
                        <span className="font-telemetry font-semibold text-[var(--text-primary)]">
                          {formatPriceNum(targetStatus.cheapestInRadius.effectivePrice, lang)}{' '}
                          {isEv ? '€/kWh' : '€'}
                        </span>{' '}
                        (+
                        {formatDecimal(
                          (targetStatus.cheapestInRadius.effectivePrice - currentFuelTarget) * 100,
                          1,
                          lang
                        )}{' '}
                        {centsUnit})
                      </div>
                    </div>
                    <CaretRight size={14} className="text-[var(--text-muted)] shrink-0" />
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {/* Background Push Alerts (works even when app is closed) */}
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  {isFi ? 'Push-ilmoitukset puhelimeen' : 'Background push alerts'}
                </div>
                <div className="text-[12px] text-[var(--text-secondary)] leading-snug mt-0.5">
                  {isFi
                    ? `Hälyttää myös sovelluksen ollessa kiinni${
                        nearestTown ? ` (${nearestTown})` : ''
                      }. Hiljaisuus 22–07, enint. 2 / pv.`
                    : `Reaches your phone even when closed${
                        nearestTown ? ` (${nearestTown})` : ''
                      }. Quiet hours 22–07, max 2/day.`}
                </div>
              </div>
              {pushSupported && !iosNeedsInstall && (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleToggleBackgroundPush()}
                  className={`px-3 min-h-[44px] rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${
                    pushActive
                      ? 'bg-[var(--signal-best-bg)] text-[var(--signal-best)] border border-[var(--signal-best)]/30'
                      : 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  }`}
                >
                  {pushBusy
                    ? isFi
                      ? 'Hetki…'
                      : 'Wait…'
                    : pushActive
                    ? isFi
                      ? 'Päällä ✓'
                      : 'Active ✓'
                    : isFi
                    ? 'Ota käyttöön'
                    : 'Enable'}
                </button>
              )}
            </div>

            {iosNeedsInstall && (
              <div className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)]">
                {isFi
                  ? 'iPhone (iOS 16.4+): lisää BensaTutka ensin Koti-valikkoon (Jaa → Lisää Koti-valikkoon) ottaaksesi taustailmoitukset käyttöön.'
                  : 'iPhone (iOS 16.4+): add BensaTutka to your Home Screen first (Share → Add to Home Screen) to enable background push.'}
              </div>
            )}

            {pushActive && isSignedIn && (
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-xs text-[var(--text-secondary)]">
                  {isFi ? 'Viikkoliigan tulos maanantaisin' : 'Weekly league result on Mondays'}
                </span>
                <ToggleSwitch
                  checked={leaguePushOn}
                  onChange={(checked) => {
                    setLeaguePushOn(checked);
                    void syncBackgroundAlertRules({
                      favoriteStationIds,
                      targetFuel: fuelType,
                      targetPrice: alertSettings.targetPriceEnabled ? currentFuelTarget : null,
                      hikeTown: nearestTown,
                      hikeEnabled: alertSettings.hikeContagionEnabled,
                      leagueResultEnabled: checked,
                    });
                  }}
                />
              </label>
            )}

            {pushMsg && (
              <p className="text-[12px] font-medium text-[var(--text-secondary)]">{pushMsg}</p>
            )}
          </div>
        </form>
      </section>

      {/* Standalone Trip Fuel Cost & Passenger Split Calculator */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-[var(--text-primary)]">
              {isFi ? 'Matkalaskuri' : 'Trip cost calculator'}
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              {isFi
                ? `${carTitle(car, lang)} · ${formatDecimal(getEffectiveConsumption(car), 1, lang)} ${car.fuelType === 'EV' ? 'kWh' : 'L'}/100 km${
                    car.winterMode ? ' (talvikulutus)' : ''
                  }`
                : `${carTitle(car, lang)} · ${formatDecimal(getEffectiveConsumption(car), 1, lang)} ${car.fuelType === 'EV' ? 'kWh' : 'L'}/100 km${
                    car.winterMode ? ' (winter)' : ''
                  }`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTripRoundTrip((v) => !v)}
            aria-pressed={tripRoundTrip}
            className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors shrink-0 ${
              tripRoundTrip
                ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--accent-text)]'
                : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            {isFi ? 'Edestakaisin ×2' : 'Round trip ×2'}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[50, 100, 180, 300, 600].map((km) => (
            <button
              key={km}
              type="button"
              onClick={() => setTripKm(km)}
              aria-pressed={tripKm === km}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-telemetry font-bold border cursor-pointer transition-colors ${
                tripKm === km
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/40 text-[var(--accent-text)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {km} km
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="bt-trip-km"
              className="block text-[12px] text-[var(--text-muted)] mb-1"
            >
              {isFi ? 'Matka (km)' : 'Distance (km)'}
            </label>
            <input
              id="bt-trip-km"
              type="number"
              min={1}
              max={5000}
              inputMode="numeric"
              value={tripKm}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n >= 0 && n <= 5000) setTripKm(n);
              }}
              className="w-full h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] font-telemetry text-base font-bold text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label
              htmlFor="bt-trip-people"
              className="block text-[12px] text-[var(--text-muted)] mb-1"
            >
              {isFi ? 'Kulujen jako (hlö)' : 'Split (people)'}
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  id={n === 1 ? 'bt-trip-people' : undefined}
                  type="button"
                  onClick={() => setTripPeople(n)}
                  aria-pressed={tripPeople === n}
                  className={`min-h-[44px] min-w-[44px] rounded-xl font-telemetry text-xs font-bold border cursor-pointer transition-colors ${
                    tripPeople === n
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--on-accent)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        {(() => {
          const totalKm = Math.max(0, tripKm) * (tripRoundTrip ? 2 : 1);
          const effPer100 = getEffectiveConsumption(car);
          const usedUnits = (totalKm / 100) * effPer100;
          const unitPrice =
            nearbyEvaluated.find((e) => e.hasPrice)?.effectivePrice ??
            currentFuelTarget ??
            (isEv ? 0.35 : 1.899);
          const totalCost = usedUnits * unitPrice;
          const perPerson = totalCost / Math.max(1, tripPeople);
          return (
            <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {isFi ? 'Kulutus' : isEv ? 'Energy' : 'Fuel'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--text-primary)]">
                  {formatDecimal(usedUnits, 1, lang)} {isEv ? 'kWh' : 'L'}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {isFi ? 'Yhteensä' : 'Total'}
                </div>
                <div className="font-telemetry text-sm font-extrabold text-[var(--accent-text)]">
                  {formatEur(totalCost, lang)}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  {tripPeople > 1
                    ? isFi
                      ? 'Per hlö'
                      : 'Per person'
                    : isEv
                    ? isFi
                      ? 'Hinta / kWh'
                      : 'Price / kWh'
                    : isFi
                    ? 'Hinta / L'
                    : 'Price / L'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--text-primary)]">
                  {tripPeople > 1
                    ? formatEur(perPerson, lang)
                    : `${formatPriceNum(unitPrice, lang)} €`}
                </div>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Section 5: Brent Crude Oil Benchmark vs. Local Pump Price (30d) — hidden in EV mode */}
      {!isEv && market && market.brentUsdPerBbl !== null && market.brentEurPerLiter !== null && (
        <section className="px-4 py-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                {isFi ? 'Raakaöljy (Brent) vs. pumppuhinta' : 'Brent Crude vs. pump price'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isFi
                  ? '30 pv markkinahinta — kuinka suuri osa litrahinnasta on öljyä'
                  : '30-day market trend — how much of each liter is raw crude'}
              </p>
            </div>
            {market.brentChangePct30d !== null && (
              <span
                className={`shrink-0 px-2 py-0.5 rounded-full font-telemetry text-xs font-bold ${
                  market.brentChangePct30d <= 0
                    ? 'bg-[var(--signal-best-faint)] text-[var(--signal-best)]'
                    : 'bg-[var(--signal-danger-bg)] text-[var(--signal-danger)]'
                }`}
              >
                {market.brentChangePct30d > 0 ? '+' : ''}
                {formatDecimal(market.brentChangePct30d, 1, lang)}
                {isFi ? ' %' : '%'} / 30 {isFi ? 'pv' : 'd'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-center">
            <div>
              <div className="text-xs text-[var(--text-muted)]">Brent / bbl</div>
              <div className="font-telemetry text-sm font-bold text-[var(--text-primary)]">
                ${formatDecimal(market.brentUsdPerBbl, 2, lang)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--text-muted)]">
                {isFi ? 'Raakaöljy / L' : 'Raw oil / L'}
              </div>
              <div className="font-telemetry text-sm font-bold text-[var(--accent-text)]">
                {formatPriceNum(market.brentEurPerLiter, lang)} €
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--text-muted)]">
                {isFi ? 'Öljyn osuus' : 'Oil share'}
              </div>
              <div className="font-telemetry text-sm font-bold text-[var(--text-primary)]">
                {radar.localMedianNow > 0
                  ? `${Math.round((market.brentEurPerLiter / radar.localMedianNow) * 100)}${isFi ? ' %' : '%'}`
                  : `${Math.round((market.brentEurPerLiter / 1.9) * 100)}${isFi ? ' %' : '%'}`}
              </div>
            </div>
          </div>

          {market.brentSeries.length >= 2 && (() => {
            const pts = market.brentSeries;
            const min = Math.min(...pts.map((p) => p.usdBbl));
            const max = Math.max(...pts.map((p) => p.usdBbl));
            const span = Math.max(0.5, max - min);
            const w = 280;
            const h = 58;
            const d = pts
              .map((p, i) => {
                const x = (i / (pts.length - 1)) * w;
                const y = h - 6 - ((p.usdBbl - min) / span) * (h - 12);
                return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1">
                <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14 overflow-visible" aria-hidden="true">
                  <path
                    d={d}
                    fill="none"
                    stroke="#0EA5E9"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <div className="flex items-center justify-between font-telemetry text-xs text-[var(--text-muted)]">
                  <span>{pts[0].date.slice(5)}</span>
                  <span>
                    ${formatDecimal(min, 1, lang)} – ${formatDecimal(max, 1, lang)}
                  </span>
                  <span>{pts[pts.length - 1].date.slice(5)}</span>
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* Section 6: Live Finnish Spot Electricity (shown at bottom for petrol/diesel drivers as benchmark) */}
      {!isEv && electricitySection}
    </div>
  );
};
