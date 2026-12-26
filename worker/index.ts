export interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

interface SnapshotRow {
  station_id: string;
  fuel_type: string;
  price: number;
  previous_price: number;
  report_id: number | null;
  confirmations: number;
  flags: number;
  photo_verified: boolean;
  gps_verified: boolean;
  source: string;
  status: string;
  updated_at: string;
  checked_at: string;
}

interface StationMetaRow {
  id: string;
  name: string;
  brand: string;
  city: string;
  address: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPriceFi(price: number): string {
  return price.toFixed(3).replace('.', ',');
}

async function fetchSnapshot(env: Env, request: Request, ctx: ExecutionContext): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(new URL('/api/prices.json', request.url).toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const upstream = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/public_prices_snapshot`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });

  if (!upstream.ok) {
    return new Response(JSON.stringify({ error: 'upstream_unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const rows = (await upstream.json()) as SnapshotRow[];
  const body = JSON.stringify({
    generatedAt: new Date().toISOString(),
    rows: Array.isArray(rows) ? rows : [],
  });

  const response = new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60, s-maxage=60',
    },
  });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function fetchStationMeta(env: Env, stationId: string): Promise<{
  station: StationMetaRow | null;
  prices: SnapshotRow[];
}> {
  const headers = {
    apikey: env.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
  };
  const [stRes, prRes] = await Promise.all([
    fetch(
      `${env.SUPABASE_URL}/rest/v1/stations?id=eq.${encodeURIComponent(stationId)}&select=id,name,brand,city,address&limit=1`,
      { headers }
    ),
    fetch(
      `${env.SUPABASE_URL}/rest/v1/station_prices?station_id=eq.${encodeURIComponent(stationId)}&select=station_id,fuel_type,price,updated_at,checked_at,status`,
      { headers }
    ),
  ]);
  const stations = stRes.ok ? ((await stRes.json()) as StationMetaRow[]) : [];
  const prices = prRes.ok ? ((await prRes.json()) as SnapshotRow[]) : [];
  return { station: stations[0] ?? null, prices };
}

function buildOgSvg(params: {
  eyebrow: string;
  title: string;
  subtitle: string;
  chips: Array<{ label: string; value: string }>;
}): Response {
  const chipsXml = params.chips
    .slice(0, 4)
    .map((chip, i) => {
      const x = 72 + i * 268;
      return `
        <rect x="${x}" y="340" width="248" height="148" rx="22" fill="#161A22" stroke="#283040" stroke-width="2" />
        <text x="${x + 24}" y="388" fill="#9CA3AF" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="600">${escapeXml(chip.label)}</text>
        <text x="${x + 24}" y="454" fill="${i === 0 ? '#FF6B1A' : '#F9FAFB'}" font-family="system-ui,-apple-system,sans-serif" font-size="44" font-weight="800">${escapeXml(chip.value)}</text>
      `;
    })
    .join('');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B0C0E"/>
      <stop offset="100%" stop-color="#141923"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1090" cy="110" r="190" fill="#FF6B1A" fill-opacity="0.14"/>
  <text x="72" y="106" fill="#FF6B1A" font-family="system-ui,-apple-system,sans-serif" font-size="26" font-weight="800" letter-spacing="1">${escapeXml(params.eyebrow)}</text>
  <text x="72" y="192" fill="#F9FAFB" font-family="system-ui,-apple-system,sans-serif" font-size="60" font-weight="800">${escapeXml(params.title)}</text>
  <text x="72" y="252" fill="#9CA3AF" font-family="system-ui,-apple-system,sans-serif" font-size="30" font-weight="500">${escapeXml(params.subtitle)}</text>
  ${chipsXml}
  <text x="72" y="572" fill="#6B7280" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="600">bensatutka.fi · Suomen polttoaineen hintatutka</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    },
  });
}

async function serveHtmlWithMeta(
  env: Env,
  request: Request,
  meta: { title: string; description: string; url: string; ogImage?: string }
): Promise<Response> {
  const indexReq = new Request(new URL('/', request.url).toString(), { method: 'GET' });
  const assetRes = await env.ASSETS.fetch(indexReq);
  if (!assetRes.ok) return assetRes;

  const html = await assetRes.text();
  const safeTitle = escapeXml(meta.title);
  const safeDesc = escapeXml(meta.description);
  const safeUrl = escapeXml(meta.url);
  const safeImg = escapeXml(meta.ogImage ?? 'https://bensatutka.fi/icons/icon-512.png');

  const updated = html
    .replace(/<title>[^<]*<\/title>/, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
      `<link rel="canonical" href="${safeUrl}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:url" content="${safeUrl}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:image" content="${safeImg}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/>/,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/,
      `<meta name="twitter:description" content="${safeDesc}" />`
    );

  const headers = new Headers(assetRes.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(updated, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'GET' && pathname === '/api/prices.json') {
      return fetchSnapshot(env, request, ctx);
    }

    const ogStationMatch = pathname.match(/^\/api\/og\/station\/([\w-]+)$/);
    if (request.method === 'GET' && ogStationMatch) {
      const stationId = ogStationMatch[1];
      const { station, prices } = await fetchStationMeta(env, stationId);
      const order = ['95E10', '98E5', 'diesel', 'RE85'];
      const labels: Record<string, string> = {
        '95E10': '95E10',
        '98E5': '98E5',
        diesel: 'Diesel',
        RE85: 'RE85',
      };
      const chips = order.map((ft) => {
        const found = prices.find((p) => p.fuel_type === ft && p.status !== 'disputed');
        return {
          label: labels[ft],
          value: found ? `${formatPriceFi(Number(found.price))} €` : '—',
        };
      });
      return buildOgSvg({
        eyebrow: station ? `${station.brand.toUpperCase()} · ${station.city.toUpperCase()}` : 'BENSATUTKA',
        title: station ? station.name : 'Huoltoasema',
        subtitle: station ? `${station.address}, ${station.city}` : 'Katso tuoreimmat polttoainehinnat',
        chips,
      });
    }

    const ogTownMatch = pathname.match(/^\/api\/og\/town\/([^/]+)$/);
    if (request.method === 'GET' && ogTownMatch) {
      const town = decodeURIComponent(ogTownMatch[1]);
      const displayTown = town.charAt(0).toUpperCase() + town.slice(1);
      return buildOgSvg({
        eyebrow: 'BENSATUTKA · PAIKKAKUNNAN HINNAT',
        title: `Halvin bensa: ${displayTown}`,
        subtitle: '95E10, 98E5, Diesel ja RE85 — kiertotie & etukortit huomioiden',
        chips: [
          { label: '95E10', value: 'Vertaa' },
          { label: '98E5', value: 'Vertaa' },
          { label: 'Diesel', value: 'Vertaa' },
          { label: 'RE85', value: 'Vertaa' },
        ],
      });
    }

    const stationMatch = pathname.match(/^\/asema\/([\w-]+)$/);
    if (request.method === 'GET' && stationMatch) {
      const stationId = stationMatch[1];
      const { station, prices } = await fetchStationMeta(env, stationId);
      if (station) {
        const p95 = prices.find((p) => p.fuel_type === '95E10' && p.status !== 'disputed');
        const pD = prices.find((p) => p.fuel_type === 'diesel' && p.status !== 'disputed');
        const parts: string[] = [];
        if (p95) parts.push(`95E10 ${formatPriceFi(Number(p95.price))} €/L`);
        if (pD) parts.push(`Diesel ${formatPriceFi(Number(pD.price))} €/L`);
        return serveHtmlWithMeta(env, request, {
          title: `${station.name} (${station.city}) — BensaTutka`,
          description:
            parts.length > 0
              ? `${station.name}, ${station.address}: ${parts.join(' · ')}. Tarkista tuoreimmat hinnat ja kiertotiekulut BensaTutkassa.`
              : `${station.name}, ${station.address}. Katso tai päivitä polttoainehinnat BensaTutkassa.`,
          url: `https://bensatutka.fi/asema/${encodeURIComponent(stationId)}`,
          ogImage: `https://bensatutka.fi/api/og/station/${encodeURIComponent(stationId)}`,
        });
      }
    }

    const driverMatch = pathname.match(/^\/kuski\/([^/]+)$/);
    if (request.method === 'GET' && driverMatch) {
      const handle = decodeURIComponent(driverMatch[1]);
      return serveHtmlWithMeta(env, request, {
        title: `${handle} — Kuskiprofiili · BensaTutka`,
        description: `Katso kuskin ${handle} liigataso, tarkkuus, asemakruunut ja saavutukset BensaTutkassa.`,
        url: `https://bensatutka.fi/kuski/${encodeURIComponent(handle)}`,
      });
    }

    const townMatch = pathname.match(/^\/hinnat\/([^/]+)$/);
    if (request.method === 'GET' && townMatch) {
      const slug = decodeURIComponent(townMatch[1]);
      const displayTown = slug.charAt(0).toUpperCase() + slug.slice(1);
      return serveHtmlWithMeta(env, request, {
        title: `Halvin bensa ja diesel: ${displayTown} — BensaTutka`,
        description: `Katso ${displayTown}n halvimmat 95E10-, 98E5-, Diesel- ja RE85-hinnat juuri nyt. Laskee kiertotiekulut ja etukortit.`,
        url: `https://bensatutka.fi/hinnat/${encodeURIComponent(slug)}`,
        ogImage: `https://bensatutka.fi/api/og/town/${encodeURIComponent(slug)}`,
      });
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
