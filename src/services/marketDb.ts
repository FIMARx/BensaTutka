export interface BrentPoint {
  date: string; // YYYY-MM-DD
  usdBbl: number;
  eurLiter: number;
}

export interface ElectricityHour {
  hour: number;
  centsKwh: number;
  isNow: boolean;
}

export interface ElectricitySnapshot {
  nowCentsKwh: number;
  todayAvgCentsKwh: number;
  todayMinCentsKwh: number;
  todayMaxCentsKwh: number;
  cheapestUpcoming: { hour: string; centsKwh: number } | null;
  hourly: ElectricityHour[];
}

export interface MarketSnapshot {
  fetchedAt: string;
  sekPerEur: number;
  usdPerEur: number;
  brentUsdPerBbl: number | null;
  brentEurPerLiter: number | null;
  brentChangePct30d: number | null;
  brentSeries: BrentPoint[];
  electricity: ElectricitySnapshot | null;
}

const FALLBACK_SEK_PER_EUR = 11.35;
let cached: MarketSnapshot | null = null;
let inflight: Promise<MarketSnapshot | null> | null = null;

/** Fetches edge-cached Brent crude oil (30d), live ECB EUR/SEK rate, and Finnish spot electricity from /api/market. */
export async function fetchMarketSnapshot(): Promise<MarketSnapshot | null> {
  if (cached) return cached;
  if (inflight) return inflight;
  inflight = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;
    try {
      const res = await fetch('/api/market', controller ? { signal: controller.signal } : undefined);
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<MarketSnapshot> & { ok?: boolean };
      if (!data?.ok) return null;
      const rawElec = data.electricity;
      const electricity: ElectricitySnapshot | null =
        rawElec && typeof rawElec.nowCentsKwh === 'number' && Number.isFinite(rawElec.nowCentsKwh)
          ? {
              nowCentsKwh: rawElec.nowCentsKwh,
              todayAvgCentsKwh:
                typeof rawElec.todayAvgCentsKwh === 'number'
                  ? rawElec.todayAvgCentsKwh
                  : rawElec.nowCentsKwh,
              todayMinCentsKwh:
                typeof rawElec.todayMinCentsKwh === 'number'
                  ? rawElec.todayMinCentsKwh
                  : rawElec.nowCentsKwh,
              todayMaxCentsKwh:
                typeof rawElec.todayMaxCentsKwh === 'number'
                  ? rawElec.todayMaxCentsKwh
                  : rawElec.nowCentsKwh,
              cheapestUpcoming: rawElec.cheapestUpcoming ?? null,
              hourly: Array.isArray(rawElec.hourly) ? rawElec.hourly : [],
            }
          : null;
      const snap: MarketSnapshot = {
        fetchedAt: typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString(),
        sekPerEur:
          typeof data.sekPerEur === 'number' && Number.isFinite(data.sekPerEur) && data.sekPerEur > 5
            ? data.sekPerEur
            : FALLBACK_SEK_PER_EUR,
        usdPerEur:
          typeof data.usdPerEur === 'number' && Number.isFinite(data.usdPerEur) && data.usdPerEur > 0.5
            ? data.usdPerEur
            : 1.07,
        brentUsdPerBbl: typeof data.brentUsdPerBbl === 'number' ? data.brentUsdPerBbl : null,
        brentEurPerLiter: typeof data.brentEurPerLiter === 'number' ? data.brentEurPerLiter : null,
        brentChangePct30d:
          typeof data.brentChangePct30d === 'number' ? data.brentChangePct30d : null,
        brentSeries: Array.isArray(data.brentSeries) ? data.brentSeries : [],
        electricity,
      };
      cached = snap;
      return snap;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
      inflight = null;
    }
  })();
  return inflight;
}

export function convertSekToEurPerLiter(sekPerLiter: number, sekPerEur = FALLBACK_SEK_PER_EUR): number {
  if (!Number.isFinite(sekPerLiter) || sekPerLiter <= 0 || !Number.isFinite(sekPerEur) || sekPerEur <= 0) {
    return 0;
  }
  return Number((sekPerLiter / sekPerEur).toFixed(3));
}
