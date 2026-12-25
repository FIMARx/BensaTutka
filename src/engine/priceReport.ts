import { formatPriceNum, type Language } from '../i18n/translations';
import { FUEL_LABELS, type AntiTrollAssessment, type FuelType, type Station } from '../types/fuel';
import { HIGHEST_PRICE, LOWEST_PRICE, evaluateAntiTroll, haversineKm } from './fuelMath';

export interface PriceGradeUpdate {
  fuelType: FuelType;
  price: number;
}

export interface PriceReport {
  stationId: string;
  primaryFuelType: FuelType;
  updates: PriceGradeUpdate[];
  photoVerified: boolean;
  gpsVerified: boolean;
}

export const ALL_FUELS = Object.keys(LOWEST_PRICE) as FuelType[];

/** Euros per litre. Also understands prices without the decimal sign (2049) and in cents (204,9). */
export function parsePriceInput(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$/.test(normalized)) return null;
  const value = Number(normalized);
  const euros = value >= 1000 ? value / 1000 : value >= 100 ? value / 100 : value;
  return euros > 0 ? Number(euros.toFixed(3)) : null;
}

export interface PriceProblem {
  fuelType: FuelType;
  kind: 'unreadable' | 'too-low' | 'too-high';
}

/**
 * What a report contains: the prices the driver changed or, when nothing was changed, the one on
 * the screen, which is then being confirmed. `problem` is the first price that cannot be sent.
 */
export function readReport(
  texts: Record<FuelType, string>,
  changed: FuelType[],
  shown: FuelType
): { updates: PriceGradeUpdate[]; problem: PriceProblem | null } {
  const updates: PriceGradeUpdate[] = [];
  let problem: PriceProblem | null = null;
  for (const fuelType of ALL_FUELS) {
    if (!(changed.length > 0 ? changed : [shown]).includes(fuelType) || !texts[fuelType].trim()) continue;
    const price = parsePriceInput(texts[fuelType]);
    const kind =
      price === null
        ? 'unreadable'
        : price < LOWEST_PRICE[fuelType]
        ? 'too-low'
        : price > HIGHEST_PRICE
        ? 'too-high'
        : null;
    if (kind) problem ??= { fuelType, kind };
    else updates.push({ fuelType, price: price! });
  }
  return { updates, problem };
}

export function describePriceProblem({ fuelType, kind }: PriceProblem, lang: Language): string {
  const fi = lang === 'fi';
  const fuel = FUEL_LABELS[fuelType].short;
  const price = (value: number) => `${formatPriceNum(value, lang)} €/L`;
  switch (kind) {
    case 'unreadable':
      return fi
        ? `${fuel}: kirjoita hinta muodossa ${formatPriceNum(1.899, lang)}.`
        : `${fuel}: write the price like ${formatPriceNum(1.899, lang)}.`;
    case 'too-low':
      return fi
        ? `${fuel}: hinta on liian matala. Alin hyväksytty on ${price(LOWEST_PRICE[fuelType])}.`
        : `${fuel}: the price is too low. The lowest accepted is ${price(LOWEST_PRICE[fuelType])}.`;
    case 'too-high':
      return fi
        ? `${fuel}: hinta on liian korkea. Ylin hyväksytty on ${price(HIGHEST_PRICE)}.`
        : `${fuel}: the price is too high. The highest accepted is ${price(HIGHEST_PRICE)}.`;
  }
}

/** How a report will look to other drivers: the assessment of its most suspicious price. */
export function assessReport(
  station: Station,
  updates: PriceGradeUpdate[],
  checks: { photoVerified: boolean; gpsVerified: boolean },
  stations: Station[],
  lang: Language
): AntiTrollAssessment | null {
  const severity = { verified: 0, caution: 1, suspected_troll: 2 };
  let worst: AntiTrollAssessment | null = null;
  for (const { fuelType, price } of updates) {
    const withReport: Station = {
      ...station,
      prices: {
        ...station.prices,
        [fuelType]: {
          price,
          previousPrice: station.prices[fuelType]?.price ?? price,
          updatedAt: new Date().toISOString(),
          reporter: '',
          reporterTrust: 78,
          confirmations: 0,
          flags: 0,
          ...checks,
          source: checks.photoVerified ? 'photo_ocr' : 'community',
        },
      },
    };
    const assessment = evaluateAntiTroll(withReport, fuelType, stations, lang);
    if (!worst || severity[assessment.status] > severity[worst.status]) worst = assessment;
  }
  return worst;
}

/** A measured position and when it was measured. */
export interface GpsFix {
  lat: number;
  lng: number;
  at: number;
}

export function isAtStation(fix: GpsFix | null, station: { lat: number; lng: number }, now: number): boolean {
  return (
    fix !== null &&
    now - fix.at <= 15 * 60_000 &&
    haversineKm(fix.lat, fix.lng, station.lat, station.lng) <= 1
  );
}

/** A driver may correct a digit that was misread, so one price that is sent as it was read is enough. */
export function isReadFromPhoto(
  updates: PriceGradeUpdate[],
  scanned: Partial<Record<FuelType, number>>
): boolean {
  return updates.some(({ fuelType, price }) => scanned[fuelType] === price);
}

/** The amounts are the server's (submit_price_report). */
export function explainReportXp(
  report: { grades: number; photoVerified: boolean; gpsVerified: boolean; wasStale: boolean },
  lang: Language
): string[] {
  const fi = lang === 'fi';
  const more = report.grades - 1;
  const reasons: string[] = [];
  if (report.wasStale) reasons.push(fi ? 'Vanha hinta päivitetty (+35 XP)' : 'Old price updated (+35 XP)');
  if (report.photoVerified) reasons.push(fi ? 'Kuva hintataulusta (+30 XP)' : 'Photo of the sign (+30 XP)');
  if (more > 0) {
    reasons.push(
      fi
        ? `${more} muuta polttoainetta (+${more * 10} XP)`
        : `${more} more fuel ${more === 1 ? 'grade' : 'grades'} (+${more * 10} XP)`
    );
  }
  if (report.gpsVerified) reasons.push(fi ? 'Olit asemalla (+5 XP)' : 'At the station (+5 XP)');
  return reasons.length > 0 ? reasons : [fi ? 'Hintapäivitys (+18 XP)' : 'Price update (+18 XP)'];
}

/** How many drivers must call a price wrong before the server rejects it. */
export const flagsUntilRejected = (confirmations: number) => Math.max(3, confirmations + 1);
