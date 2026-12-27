export interface BrentPoint {
  date: string; // YYYY-MM-DD
  usdBbl: number;
  eurLiter: number;
}

export interface MarketSnapshot {
  fetchedAt: string;
  sekPerEur: number;
  usdPerEur: number;
  brentUsdPerBbl: number | null;
  brentEurPerLiter: number | null;
  brentChangePct30d: number | null;
  brentSeries: BrentPoint[];
}

const FALLBACK_SEK_PER_EUR = 11.35;
let cached: MarketSnapshot | null = null;
let inflight: Promise<MarketSnapshot | null> | null = null;

/** Fetches edge-cached Brent crude oil (30d) + live ECB EUR/SEK rate from /api/market. */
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
