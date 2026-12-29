import type { FillUpLog, FuelType } from '../types/fuel';

export interface MonthlySpendPoint {
  monthKey: string; // YYYY-MM
  label: string;
  totalEur: number;
  liters: number;
  fills: number;
}

export interface LogbookAnalytics {
  totalLiters: number;
  totalEur: number;
  trackedKm: number | null;
  eurPer100Km: number | null;
  bestL100: number | null;
  worstL100: number | null;
  winterL100: number | null;
  summerL100: number | null;
  monthly: MonthlySpendPoint[];
}

const WINTER_MONTHS = new Set([0, 1, 2, 10, 11]); // Jan, Feb, Mar, Nov, Dec

function csvEscape(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[;"\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Exports fill-ups as Excel-friendly semicolon CSV with UTF-8 BOM. */
export function exportFillUpsToCsv(logs: FillUpLog[], lang: 'fi' | 'en' = 'fi'): string {
  const allEv = logs.length > 0 && logs.every((l) => l.fuelType === 'EV');
  const header =
    lang === 'en'
      ? allEv
        ? 'Date;Station;Energy;kWh;Price €/kWh;Total €;Odometer km'
        : 'Date;Station;Fuel;Liters;Price €/L;Total €;Odometer km'
      : allEv
      ? 'Päivämäärä;Asema;Käyttövoima;kWh;Hinta €/kWh;Summa €;Mittari km'
      : 'Päivämäärä;Asema;Polttoaine;Litrat;Hinta €/L;Summa €;Mittari km';
  const rows = [...logs]
    .sort((a, b) => Date.parse(b.loggedAt) - Date.parse(a.loggedAt))
    .map((l) => {
      const dateStr = (l.loggedAt || '').slice(0, 10);
      const liters = l.liters.toFixed(2).replace('.', ',');
      const price = l.pricePerLiter.toFixed(3).replace('.', ',');
      const total = l.totalEur.toFixed(2).replace('.', ',');
      const odo = l.odometerKm ? String(Math.round(l.odometerKm)) : '';
      return [
        dateStr,
        csvEscape(l.stationName),
        l.fuelType,
        liters,
        price,
        total,
        odo,
      ].join(';');
    });
  return '\uFEFF' + [header, ...rows].join('\r\n');
}

function parseFiNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const clean = raw.replace(/\s+/g, '').replace(/kwh/gi, '').replace(/[€lL]/g, '').replace(',', '.');
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

function parseFlexibleDate(raw: string | undefined): string {
  const s = (raw ?? '').trim().replace(/^"|"$/g, '');
  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const t = Date.parse(s);
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  // Finnish dd.mm.yyyy
  const fiMatch = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (fiMatch) {
    const d = Number(fiMatch[1]);
    const m = Number(fiMatch[2]);
    const y = Number(fiMatch[3]);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1995 && y <= 2100) {
      return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toISOString();
    }
  }
  return new Date().toISOString();
}

function parseFuelColumn(raw: string | undefined, fallback: FuelType): FuelType {
  const s = (raw ?? '').trim().toLowerCase();
  if (/98|e5/.test(s)) return '98E5';
  if (/hvo|biodiesel|neste\s*my|my\s*diesel|uusiutuva/.test(s)) return 'HVO';
  if (/diesel|diiseli/.test(s)) return 'diesel';
  if (/e85|re85/.test(s)) return 'RE85';
  if (/cng|cbg|kaasu|biokaasu/.test(s)) return 'CNG';
  if (/lpo|mpö|mpo|polttoöljy|polttooljy|moottoripoltto|red\s*diesel/.test(s)) return 'LPO';
  if (/\bev\b|sähkö|sahko|lataus|kwh/.test(s)) return 'EV';
  if (/95|e10/.test(s)) return '95E10';
  return fallback;
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export type ImportedFillUp = Omit<FillUpLog, 'id'>;

/**
 * Parses BensaTutka CSV, Tankkaus.com exports, or generic semicolon/comma fuel log CSVs.
 * Silently skips malformed rows and returns up to 200 valid fill-up entries.
 */
export function parseImportedFillUps(
  csvText: string,
  carId: string,
  defaultFuel: FuelType,
  lang: 'fi' | 'en' = 'fi'
): ImportedFillUp[] {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const first = lines[0];
  const delim = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
  const headers = splitCsvLine(first, delim).map((h) => h.toLowerCase());

  const findCol = (patterns: RegExp[]) =>
    headers.findIndex((h) => patterns.some((p) => p.test(h)));

  const colDate = findCol([/päiv|pvm|date|aika/]);
  const colStation = findCol([/asema|station|paikka|huolto/]);
  const colFuel = findCol([/polttoaine|fuel|laatu/]);
  const colLiters = findCol([/^litra|liter|^määrä$|qty|volume|kwh|energia|energy/]);
  const colPrice = findCol([/hinta|€\/l|€\/kwh|price|litrahinta/]);
  const colTotal = findCol([/summa|yhteensä|total|eur|maksettu|cost/]);
  const colOdo = findCol([/mittari|odo|km|kilometri/]);

  const results: ImportedFillUp[] = [];

  for (let i = 1; i < lines.length && results.length < 200; i++) {
    const cells = splitCsvLine(lines[i], delim);
    const liters = parseFiNumber(colLiters >= 0 ? cells[colLiters] : undefined);
    let price = parseFiNumber(colPrice >= 0 ? cells[colPrice] : undefined);
    let total = parseFiNumber(colTotal >= 0 ? cells[colTotal] : undefined);

    if (liters === null || liters <= 0 || liters > 250) continue;
    if ((price === null || price <= 0) && total !== null && total > 0) {
      price = Number((total / liters).toFixed(3));
    }
    if ((total === null || total <= 0) && price !== null && price > 0) {
      total = Number((liters * price).toFixed(2));
    }
    if (price === null || price < 0.05 || price > 4.5 || total === null || total <= 0) continue;

    const rawOdo = parseFiNumber(colOdo >= 0 ? cells[colOdo] : undefined);
    const odometerKm =
      rawOdo !== null && rawOdo > 0 && rawOdo < 2_000_000 ? Math.round(rawOdo) : undefined;
    const fuelType = parseFuelColumn(colFuel >= 0 ? cells[colFuel] : undefined, defaultFuel);
    const stationName =
      (colStation >= 0 ? cells[colStation] : '')?.replace(/^"|"$/g, '').trim().slice(0, 60) ||
      (fuelType === 'EV'
        ? lang === 'en'
          ? 'Imported charge'
          : 'Tuotu lataus'
        : lang === 'en'
        ? 'Imported fill-up'
        : 'Tuotu tankkaus');

    results.push({
      carId,
      stationName,
      fuelType,
      liters: Number(liters.toFixed(2)),
      pricePerLiter: Number(price.toFixed(3)),
      totalEur: Number(total.toFixed(2)),
      savedVsMedianEur: 0,
      odometerKm,
      loggedAt: parseFlexibleDate(colDate >= 0 ? cells[colDate] : undefined),
    });
  }

  return results;
}

/** Computes monthly spend chart series, €/100 km, best/worst tank, and winter vs summer averages. */
export function computeLogbookAnalytics(logs: FillUpLog[], lang: 'fi' | 'en'): LogbookAnalytics {
  const ordered = [...logs].sort((a, b) => Date.parse(a.loggedAt) - Date.parse(b.loggedAt));
  const totalLiters = Number(ordered.reduce((s, l) => s + l.liters, 0).toFixed(1));
  const totalEur = Number(ordered.reduce((s, l) => s + l.totalEur, 0).toFixed(2));

  // Tank-to-tank intervals between consecutive odometer readings
  const intervals: Array<{ l100: number; eur100: number; km: number; isWinter: boolean }> = [];
  let prevOdoIdx = -1;
  for (let i = 0; i < ordered.length; i++) {
    const odo = ordered[i].odometerKm;
    if (!odo) continue;
    if (prevOdoIdx >= 0) {
      const prevOdo = ordered[prevOdoIdx].odometerKm!;
      const km = odo - prevOdo;
      if (km >= 50 && km <= 5000) {
        let segLiters = 0;
        let segEur = 0;
        for (let j = prevOdoIdx + 1; j <= i; j++) {
          segLiters += ordered[j].liters;
          segEur += ordered[j].totalEur;
        }
        const l100 = (segLiters / km) * 100;
        if (l100 >= 2 && l100 <= 30) {
          const month = new Date(ordered[i].loggedAt).getMonth();
          intervals.push({
            l100: Number(l100.toFixed(1)),
            eur100: Number(((segEur / km) * 100).toFixed(2)),
            km,
            isWinter: WINTER_MONTHS.has(month),
          });
        }
      }
    }
    prevOdoIdx = i;
  }

  const trackedKm =
    intervals.length > 0 ? intervals.reduce((s, seg) => s + seg.km, 0) : null;
  const eurPer100Km =
    intervals.length > 0
      ? Number(
          (
            intervals.reduce((s, seg) => s + seg.eur100 * seg.km, 0) /
            intervals.reduce((s, seg) => s + seg.km, 0)
          ).toFixed(2)
        )
      : null;

  const bestL100 = intervals.length > 0 ? Math.min(...intervals.map((x) => x.l100)) : null;
  const worstL100 = intervals.length > 0 ? Math.max(...intervals.map((x) => x.l100)) : null;

  const winterSegs = intervals.filter((x) => x.isWinter);
  const summerSegs = intervals.filter((x) => !x.isWinter);
  const weightedAvg = (arr: typeof intervals) =>
    arr.length === 0
      ? null
      : Number(
          (
            arr.reduce((s, x) => s + x.l100 * x.km, 0) /
            arr.reduce((s, x) => s + x.km, 0)
          ).toFixed(1)
        );

  // Last 6 months spend breakdown
  const monthMap = new Map<string, MonthlySpendPoint>();
  const monthsFi = ['Tam', 'Hel', 'Maa', 'Huh', 'Tou', 'Kes', 'Hei', 'Elo', 'Syy', 'Lok', 'Mar', 'Jou'];
  const monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  for (const log of ordered) {
    const dt = new Date(log.loggedAt);
    if (Number.isNaN(dt.getTime())) continue;
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const existing = monthMap.get(key) ?? {
      monthKey: key,
      label: (lang === 'fi' ? monthsFi : monthsEn)[dt.getMonth()],
      totalEur: 0,
      liters: 0,
      fills: 0,
    };
    existing.totalEur = Number((existing.totalEur + log.totalEur).toFixed(2));
    existing.liters = Number((existing.liters + log.liters).toFixed(1));
    existing.fills += 1;
    monthMap.set(key, existing);
  }

  const monthly = [...monthMap.values()]
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .slice(-6);

  return {
    totalLiters,
    totalEur,
    trackedKm,
    eurPer100Km,
    bestL100,
    worstL100,
    winterL100: weightedAvg(winterSegs),
    summerL100: weightedAvg(summerSegs),
    monthly,
  };
}
