import { DEFAULT_ALERT_SETTINGS } from '../data/finlandStations';
import { formatDecimal, formatKm, formatPriceNum, type Language } from '../i18n/translations';
import {
  fuelShortLabel,
  type AlertSettings,
  type CycleDayPoint,
  type EvaluatedStation,
  type FuelType,
  type HikeRadarAnalysis,
} from '../types/fuel';
import { finnishDateKey } from './finnishTime';
import { LOCAL_RADIUS_KM, isNews } from './fuelMath';
import { getCleanStationTitle } from './stationDisplay';

export interface PriceAlert {
  /** The same for the same news, so that nobody is told twice */
  id: string;
  isGoodNews: boolean;
  title: string;
  message: string;
  stationId?: string;
}

/** A lowest price means something only when there are earlier days to compare with. */
const FEWEST_EARLIER_DAYS = 3;
/** Prices have three decimals; this keeps rounding from deciding. */
const ROUNDING = 0.0005;

/** The driver's target for a fuel. Garages saved by older versions can lack it. */
export function targetPrice(settings: AlertSettings, fuelType: FuelType): number {
  return (
    settings.targetEffectivePriceByFuel?.[fuelType] ??
    DEFAULT_ALERT_SETTINGS.targetEffectivePriceByFuel[fuelType]
  );
}

/** What the driver has asked to be told about in the prices as they are now. */
export function findPriceAlerts({
  evaluated,
  radar,
  localHistory,
  settings,
  fuelType,
  lang,
  now = new Date(),
}: {
  evaluated: EvaluatedStation[];
  radar: Pick<HikeRadarAnalysis, 'spikingStations' | 'avgSpikeCents' | 'holdoutBestStation'>;
  /** Daily prices of the stations nearby; empty when there are too few of them */
  localHistory: CycleDayPoint[];
  settings: AlertSettings;
  fuelType: FuelType;
  lang: Language;
  now?: Date;
}): PriceAlert[] {
  const fi = lang === 'fi';
  const fuel = fuelShortLabel(fuelType, lang);
  const today = finnishDateKey(now);
  const alerts: PriceAlert[] = [];

  const fresh = evaluated.filter(
    (e) => e.priceEntry && isNews(e.priceEntry, now) && e.antiTroll.status !== 'suspected_troll'
  );
  const cheapest = (radiusKm: number, price: (e: EvaluatedStation) => number) =>
    fresh
      .filter((e) => e.distanceKm <= radiusKm)
      .sort((a, b) => price(a) - price(b) || a.distanceKm - b.distanceKm)
      .at(0);
  const unit = fuelType === 'EV' ? '€/kWh' : '€/L';
  const centUnit = fuelType === 'EV' ? (fi ? 'snt/kWh' : 'c/kWh') : fi ? 'snt/L' : 'c/L';
  const describe = (e: EvaluatedStation, price: number) =>
    `${getCleanStationTitle(e.station)} · ${formatPriceNum(price, lang)} ${unit} · ${formatKm(e.distanceKm, lang)}`;

  const rising = radar.spikingStations.length;
  if (settings.hikeContagionEnabled && rising >= 2) {
    const cents = formatDecimal(radar.avgSpikeCents, 1, lang);
    const steady = radar.holdoutBestStation;
    const place = steady ? describe(steady, steady.effectivePrice) : '';
    alerts.push({
      id: ['hike', fuelType, today].join('|'),
      isGoodNews: false,
      title: fi ? `${fuel}: hinnat nousevat lähelläsi` : `${fuel} prices are rising near you`,
      message: fi
        ? `${rising} asemaa nosti hintaa, keskimäärin ${cents} ${centUnit}.${place && ` Vielä ennallaan: ${place}`}`
        : `${rising} stations went up, ${cents} ${centUnit} on average.${place && ` Not yet risen: ${place}`}`,
      stationId: steady?.station.id,
    });
  }

  const underTarget = cheapest(settings.targetRadiusKm, (e) => e.effectivePrice);
  const target = targetPrice(settings, fuelType);
  if (settings.targetPriceEnabled && underTarget && underTarget.effectivePrice <= target + ROUNDING) {
    alerts.push({
      id: ['target', fuelType, underTarget.station.id, underTarget.effectivePrice].join('|'),
      isGoodNews: true,
      title: fi
        ? `${fuel} alle tavoitteesi (${formatPriceNum(target, lang)} ${unit})`
        : `${fuel} is under your target (${formatPriceNum(target, lang)} ${unit})`,
      message: describe(underTarget, underTarget.effectivePrice),
      stationId: underTarget.station.id,
    });
  }

  const lowestNow = cheapest(LOCAL_RADIUS_KM, (e) => e.pumpPrice);
  const earlier = localHistory.filter((day) => day.dateIso < today);
  if (
    settings.localLowAlertEnabled &&
    lowestNow &&
    earlier.length >= FEWEST_EARLIER_DAYS &&
    lowestNow.pumpPrice < Math.min(...earlier.map((day) => day.minPrice)) - ROUNDING &&
    !alerts.some((a) => a.isGoodNews && a.stationId === lowestNow.station.id)
  ) {
    alerts.push({
      id: ['low', fuelType, lowestNow.station.id, lowestNow.pumpPrice].join('|'),
      isGoodNews: true,
      title: fi ? `${fuel}: alueen halvin hinta kahteen viikkoon` : `${fuel}: lowest price nearby in two weeks`,
      message: describe(lowestNow, lowestNow.pumpPrice),
      stationId: lowestNow.station.id,
    });
  }

  return alerts;
}

export function unseenAlerts(alerts: PriceAlert[], seenIds: string[]): PriceAlert[] {
  return alerts.filter((alert) => !seenIds.includes(alert.id));
}
