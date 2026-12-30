import { createRateLimit } from './rateLimit';

export interface Env {
  ASSETS: Fetcher;
  AI?: Ai;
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

interface SeoStationRow {
  id: string;
  name: string;
  brand: string;
  address: string;
  city: string;
  p95: number | null;
  p98: number | null;
  pDiesel: number | null;
  pRe85: number | null;
  checkedAt: string | null;
}

interface SeoCitySnapshot {
  ok: boolean;
  city?: string;
  slug?: string;
  totalStations?: number;
  checked24h?: number;
  avg95?: number | null;
  avgDiesel?: number | null;
  stations?: SeoStationRow[];
  cities?: Array<{ city: string; slug: string; count: number }>;
}

const UPSTREAM_TIMEOUT_MS = 2500;
const allowApiRequest = createRateLimit(120, 60_000);
const allowOgRequest = createRateLimit(60, 60_000);
const allowPylonScanRequest = createRateLimit(12, 60_000);

const SCAN_FUEL_MIN: Record<string, number> = {
  '95E10': 1.5,
  '98E5': 1.5,
  diesel: 1.5,
  RE85: 1.05,
  HVO: 1.5,
  CNG: 0.8,
  LPO: 0.8,
  EV: 0.05,
};
const SCAN_FUEL_MAX = 2.95;
const ALLOWED_SCAN_BRANDS = new Set([
  'Neste',
  'Neste Express',
  'St1',
  'ABC',
  'SEO',
  'Shell',
  'Teboil',
  'Gasum',
  'Ingo',
  'OKQ8',
  'Preem',
]);
const DATA_IMAGE_URI_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_SCAN_IMAGE_CHARS = 1_500_000;

export interface VisionPylonParsed {
  prices: Record<string, number>;
  detectedBrand?: string;
  rawText: string;
}

function normalizeVisionFuelKey(rawKey: string): string | null {
  const k = rawKey.trim().toLowerCase().replace(/[^a-z0-9äö]/g, '');
  if (!k) return null;
  if (k === '95e10' || k === '95' || k === 'e10' || k === 'futura95' || k === 'smart95') return '95E10';
  if (k === '98e5' || k === '98' || k === 'e5' || k === 'futura98' || k === 'smart98' || k === 'vpower') return '98E5';
  if (k === 're85' || k === 'e85' || k === 'ekoe85' || k === 'flexfuel') return 'RE85';
  if (k === 'hvo' || k === 'hvo100' || k === 'nestemy' || k === 'mydiesel' || k === 'biodiesel') return 'HVO';
  if (k === 'cng' || k === 'cbg' || k === 'biokaasu' || k === 'kaasu') return 'CNG';
  if (k === 'lpo' || k === 'mpö' || k === 'mpo' || k === 'polttoöljy' || k === 'polttooljy' || k === 'pö') return 'LPO';
  if (k === 'ev' || k === 'kwh' || k === 'dc' || k === 'ac' || k === 'lataus' || k === 'sähkö' || k === 'sahko') return 'EV';
  if (k === 'diesel' || k === 'd' || k === 'futurad' || k === 'prodiesel' || k === 'smartd') return 'diesel';
  return null;
}

function parsePriceNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(',', '.').replace(/[^0-9.]/g, '');
    if (!cleaned) return null;
    const n = Number.parseFloat(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** Parses and strictly validates the JSON string returned by the vision model. */
export function parseVisionPylonResponse(text: string): VisionPylonParsed {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : trimmed).trim();
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const jsonStr =
    firstBrace >= 0 && lastBrace > firstBrace ? candidate.slice(firstBrace, lastBrace + 1) : candidate;

  let parsed: Record<string, unknown> | null = null;
  try {
    const obj = JSON.parse(jsonStr);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      parsed = obj as Record<string, unknown>;
    }
  } catch {
    return { prices: {}, rawText: trimmed.slice(0, 400) };
  }

  if (!parsed) return { prices: {}, rawText: trimmed.slice(0, 400) };

  const rawPrices =
    parsed.prices && typeof parsed.prices === 'object' && !Array.isArray(parsed.prices)
      ? (parsed.prices as Record<string, unknown>)
      : parsed;

  const prices: Record<string, number> = {};
  for (const [key, value] of Object.entries(rawPrices)) {
    const fuel = normalizeVisionFuelKey(key);
    if (!fuel) continue;
    const min = SCAN_FUEL_MIN[fuel];
    if (min === undefined) continue;
    const num = parsePriceNumber(value);
    if (num === null) continue;
    // Handle occasional 4-digit integer output like 2044 -> 2.044
    const normalized = num >= 800 && num <= 2950 ? num / 1000 : num;
    if (normalized >= min && normalized <= SCAN_FUEL_MAX) {
      prices[fuel] = Number(normalized.toFixed(3));
    }
  }

  let detectedBrand: string | undefined;
  if (typeof parsed.brand === 'string') {
    const b = parsed.brand.trim();
    if (ALLOWED_SCAN_BRANDS.has(b)) {
      detectedBrand = b;
    }
  }

  const rawField = typeof parsed.raw === 'string' ? parsed.raw.trim() : '';
  const fallbackRaw = Object.entries(prices)
    .map(([k, v]) => `${k} ${v.toFixed(3)}`)
    .join('\n');

  return {
    prices,
    detectedBrand,
    rawText: (rawField || fallbackRaw || trimmed).slice(0, 400),
  };
}

function isAllowedScanOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol === 'https:' && (host === 'bensatutka.fi' || host === 'www.bensatutka.fi')) {
      return true;
    }
    if (host === 'localhost' || host === '127.0.0.1') return true;
    return false;
  } catch {
    return false;
  }
}

const PYLON_VISION_SYSTEM_PROMPT =
  'You read Finnish fuel station price signs and EV charger price displays from photos. ' +
  'Return ONLY a compact JSON object with keys "prices", "brand", and "raw". ' +
  'Allowed keys inside "prices": "95E10", "98E5", "diesel", "RE85", "HVO", "CNG", "LPO", "EV". ' +
  'Label mapping: Futura 95 / Smart 95 / 95 / E10 -> "95E10"; Futura 98 / Smart 98 / 98 / E5 / V-Power -> "98E5"; ' +
  'Futura D / Pro Diesel / Smart D / D / Diesel -> "diesel"; Eko E85 / E85 / RE85 -> "RE85"; ' +
  'Neste MY / MY Diesel / HVO / HVO100 -> "HVO"; Biokaasu / CNG / CBG / Gasum -> "CNG"; ' +
  'MPÖ / Polttoöljy / LPO -> "LPO"; EV / €/kWh / kWh -> "EV". ' +
  'Finnish fuel prices are in EUR with 3 decimals (e.g. 2.044, 1.899, 2.374); read every LED digit carefully and never round to 2 decimals if 3 decimals are shown. ' +
  'Ignore car wash ads (e.g. Yöpesut, -50%, klo 21-06), percentages, times, phone numbers, and years. ' +
  'Never guess unreadable digits; omit any row you cannot read clearly. ' +
  'If no fuel or charging prices are visible, return {"prices":{},"brand":"","raw":""}.';

async function runVisionModel(
  ai: Ai,
  model: '@cf/google/gemma-4-26b-a4b-it' | '@cf/meta/llama-4-scout-17b-16e-instruct',
  imageDataUri: string
): Promise<string> {
  const messages = [
    { role: 'system' as const, content: PYLON_VISION_SYSTEM_PROMPT },
    {
      role: 'user' as const,
      content: [
        { type: 'text' as const, text: 'Read all fuel or EV prices shown on the sign and reply with JSON only.' },
        { type: 'image_url' as const, image_url: { url: imageDataUri } },
      ],
    },
  ];

  if (model === '@cf/google/gemma-4-26b-a4b-it') {
    const output = await ai.run('@cf/google/gemma-4-26b-a4b-it', {
      messages,
      temperature: 0,
      max_tokens: 256,
      store: false,
      chat_template_kwargs: { enable_thinking: false },
    });
    return output?.choices?.[0]?.message?.content ?? '';
  }

  const output = await ai.run('@cf/meta/llama-4-scout-17b-16e-instruct', {
    messages,
    temperature: 0,
    max_tokens: 256,
  });
  return typeof output?.response === 'string' ? output.response : '';
}

async function handleScanPylon(env: Env, request: Request, clientIp: string): Promise<Response> {
  const jsonHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };

  if (!isAllowedScanOrigin(request)) {
    return new Response(JSON.stringify({ ok: false, error: 'forbidden_origin' }), {
      status: 403,
      headers: jsonHeaders,
    });
  }

  if (!allowPylonScanRequest(clientIp)) {
    return new Response(JSON.stringify({ ok: false, error: 'rate_limited' }), {
      status: 429,
      headers: { ...jsonHeaders, 'Retry-After': '60' },
    });
  }

  if (!env.AI) {
    return new Response(JSON.stringify({ ok: false, error: 'ai_unavailable' }), {
      status: 503,
      headers: jsonHeaders,
    });
  }

  const contentLength = Number(request.headers.get('Content-Length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_SCAN_IMAGE_CHARS + 16_384) {
    return new Response(JSON.stringify({ ok: false, error: 'image_too_large' }), {
      status: 413,
      headers: jsonHeaders,
    });
  }

  let body: { image?: unknown };
  try {
    body = (await request.json()) as { image?: unknown };
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'invalid_json' }), {
      status: 400,
      headers: jsonHeaders,
    });
  }

  const image = typeof body?.image === 'string' ? body.image.trim() : '';
  if (!image || image.length > MAX_SCAN_IMAGE_CHARS || !DATA_IMAGE_URI_RE.test(image)) {
    return new Response(JSON.stringify({ ok: false, error: 'invalid_image' }), {
      status: 400,
      headers: jsonHeaders,
    });
  }

  let text = '';
  let modelUsed = 'gemma4';
  try {
    text = await runVisionModel(env.AI, '@cf/google/gemma-4-26b-a4b-it', image);
  } catch {
    text = '';
  }

  let parsed = text ? parseVisionPylonResponse(text) : { prices: {}, rawText: '' };

  if (Object.keys(parsed.prices).length === 0) {
    try {
      const fallbackText = await runVisionModel(
        env.AI,
        '@cf/meta/llama-4-scout-17b-16e-instruct',
        image
      );
      const fallbackParsed = fallbackText ? parseVisionPylonResponse(fallbackText) : null;
      if (fallbackParsed && Object.keys(fallbackParsed.prices).length > 0) {
        parsed = fallbackParsed;
        modelUsed = 'llama4';
      }
    } catch {
      // Fall through cleanly; client will run upgraded local OCR fallback
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      prices: parsed.prices,
      detectedBrand: parsed.detectedBrand,
      rawText: parsed.rawText,
      confidence: Object.keys(parsed.prices).length > 0 ? 96 : 0,
      model: modelUsed,
    }),
    { status: 200, headers: jsonHeaders }
  );
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPriceFi(price: number | null | undefined): string {
  if (typeof price !== 'number' || !Number.isFinite(price)) return '—';
  return `${price.toFixed(3).replace('.', ',')} €`;
}

function formatPriceNumFi(price: number): string {
  return price.toFixed(3).replace('.', ',');
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs = UPSTREAM_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function safeDecode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

async function serveSpaAsset(env: Env, request: Request): Promise<Response> {
  const res = await env.ASSETS.fetch(request);
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('text/html')) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-cache, must-revalidate');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function fetchSnapshot(env: Env, request: Request, ctx: ExecutionContext): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(new URL('/api/prices.json', request.url).toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  let rows: SnapshotRow[];
  try {
    const upstream = await fetchWithTimeout(
      `${env.SUPABASE_URL}/rest/v1/rpc/public_prices_snapshot`,
      {
        method: 'POST',
        headers: {
          apikey: env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      },
      8000
    );
    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: 'upstream_unavailable' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    rows = (await upstream.json()) as SnapshotRow[];
  } catch {
    return new Response(JSON.stringify({ error: 'upstream_unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const body = JSON.stringify({
    generatedAt: new Date().toISOString(),
    rows: Array.isArray(rows) ? rows : [],
  });

  const response = new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=15, s-maxage=30',
    },
  });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function fetchEvChargers(env: Env, request: Request, ctx: ExecutionContext): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(new URL('/api/ev-chargers.json', request.url).toString(), {
    method: 'GET',
  });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  let body: string;
  try {
    const upstream = await fetchWithTimeout(
      `${env.SUPABASE_URL}/rest/v1/rpc/public_ev_chargers_snapshot`,
      {
        method: 'POST',
        headers: {
          apikey: env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      },
      10000
    );
    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: 'upstream_unavailable' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    body = await upstream.text();
  } catch {
    return new Response(JSON.stringify({ error: 'upstream_unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const response = new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
    },
  });
  ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function fetchSeoSnapshot(env: Env, citySlug: string | null): Promise<SeoCitySnapshot | null> {
  try {
    const res = await fetchWithTimeout(`${env.SUPABASE_URL}/rest/v1/rpc/seo_city_snapshot`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_city_slug: citySlug }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as SeoCitySnapshot;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

interface EvChargerMetaRow {
  id: string;
  name: string;
  operator: string;
  brand: string;
  city: string;
  address: string;
  max_kw: number;
  ac_max_kw: number;
  dc_price_eur: number | null;
  ac_price_eur: number | null;
}

async function fetchStationMeta(env: Env, stationId: string): Promise<{
  station: StationMetaRow | null;
  prices: SnapshotRow[];
  evCharger: EvChargerMetaRow | null;
}> {
  const headers = {
    apikey: env.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
  };
  try {
    const reqs: Array<Promise<Response>> = [
      fetchWithTimeout(
        `${env.SUPABASE_URL}/rest/v1/stations?id=eq.${encodeURIComponent(stationId)}&select=id,name,brand,city,address&limit=1`,
        { headers }
      ),
      fetchWithTimeout(
        `${env.SUPABASE_URL}/rest/v1/station_prices?station_id=eq.${encodeURIComponent(stationId)}&select=station_id,fuel_type,price,updated_at,checked_at,status`,
        { headers }
      ),
    ];
    if (stationId.startsWith('ev-')) {
      reqs.push(
        fetchWithTimeout(
          `${env.SUPABASE_URL}/rest/v1/ev_chargers?id=eq.${encodeURIComponent(stationId)}&select=id,name,operator,brand,city,address,max_kw,ac_max_kw,dc_price_eur,ac_price_eur&limit=1`,
          { headers }
        )
      );
    }
    const [stRes, prRes, evRes] = await Promise.all(reqs);
    const stations = stRes.ok ? ((await stRes.json()) as StationMetaRow[]) : [];
    const prices = prRes.ok ? ((await prRes.json()) as SnapshotRow[]) : [];
    const evRows = evRes && evRes.ok ? ((await evRes.json()) as EvChargerMetaRow[]) : [];
    return { station: stations[0] ?? null, prices, evCharger: evRows[0] ?? null };
  } catch {
    return { station: null, prices: [], evCharger: null };
  }
}

function buildStationTableHtml(rows: SeoStationRow[]): string {
  if (rows.length === 0) return '';
  const body = rows
    .map(
      (r) =>
        `<tr>` +
        `<td style="padding:8px 6px;border-bottom:1px solid #e5e7eb"><a href="/asema/${encodeURIComponent(r.id)}">${escapeXml(r.name)}</a><br><small>${escapeXml(r.address)}${r.city ? `, ${escapeXml(r.city)}` : ''}</small></td>` +
        `<td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;text-align:right;font-variant-numeric:tabular-nums"><strong>${escapeXml(formatPriceFi(r.p95))}</strong></td>` +
        `<td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;text-align:right;font-variant-numeric:tabular-nums">${escapeXml(formatPriceFi(r.p98))}</td>` +
        `<td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;text-align:right;font-variant-numeric:tabular-nums">${escapeXml(formatPriceFi(r.pDiesel))}</td>` +
        `<td style="padding:8px 6px;border-bottom:1px solid #e5e7eb;text-align:right;font-variant-numeric:tabular-nums">${escapeXml(formatPriceFi(r.pRe85))}</td>` +
        `</tr>`
    )
    .join('');

  return (
    `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:16px 0">` +
    `<thead><tr>` +
    `<th style="text-align:left;padding:8px 6px;border-bottom:2px solid #d1d5db">Huoltoasema</th>` +
    `<th style="text-align:right;padding:8px 6px;border-bottom:2px solid #d1d5db">95E10</th>` +
    `<th style="text-align:right;padding:8px 6px;border-bottom:2px solid #d1d5db">98E5</th>` +
    `<th style="text-align:right;padding:8px 6px;border-bottom:2px solid #d1d5db">Diesel</th>` +
    `<th style="text-align:right;padding:8px 6px;border-bottom:2px solid #d1d5db">RE85</th>` +
    `</tr></thead>` +
    `<tbody>${body}</tbody></table>`
  );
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

export async function serveHtmlWithMeta(
  env: Env,
  request: Request,
  meta: {
    title: string;
    description: string;
    url: string;
    ogImage?: string;
    noscriptHtml?: string;
    extraJsonLd?: Record<string, unknown>;
    cacheControl?: string;
  }
): Promise<Response> {
  const indexReq = new Request(new URL('/', request.url).toString(), { method: 'GET' });
  const assetRes = await env.ASSETS.fetch(indexReq);
  if (!assetRes.ok) return assetRes;

  const html = await assetRes.text();
  const safeTitle = escapeXml(meta.title);
  const safeDesc = escapeXml(meta.description);
  const safeUrl = escapeXml(meta.url);
  const safeImg = escapeXml(meta.ogImage ?? 'https://bensatutka.fi/icons/icon-512.png');

  let updated = html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      () => `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/,
      () => `<link rel="canonical" href="${safeUrl}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/,
      () => `<meta property="og:url" content="${safeUrl}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
      () => `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      () => `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/,
      () => `<meta property="og:image" content="${safeImg}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/>/,
      () => `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/,
      () => `<meta name="twitter:description" content="${safeDesc}" />`
    );

  if (meta.extraJsonLd) {
    const safeLd = JSON.stringify(meta.extraJsonLd).replace(/</g, '\\u003c');
    updated = updated.replace(
      '</head>',
      () => `<script type="application/ld+json">${safeLd}</script>\n  </head>`
    );
  }

  if (meta.noscriptHtml) {
    const noscript = meta.noscriptHtml;
    updated = updated.replace(
      /<noscript>[\s\S]*?<\/noscript>/,
      () =>
        `<noscript><main style="max-width:720px;margin:32px auto;padding:0 16px;font-family:system-ui,sans-serif;line-height:1.55">${noscript}</main></noscript>`
    );
  }

  const headers = new Headers(assetRes.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  // Never let browsers hold stale HTML across deploys (JS asset hashes change on every deploy)
  headers.set('Cache-Control', 'no-cache, must-revalidate');
  return new Response(updated, { status: 200, headers });
}

let cachedBuildTag: string | null = null;
async function getCurrentBuildTag(env: Env, request: Request): Promise<string> {
  if (cachedBuildTag) return cachedBuildTag;
  try {
    const res = await env.ASSETS.fetch(
      new Request(new URL('/', request.url).toString(), { method: 'GET' })
    );
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/\/assets\/index-[\w-]+\.js/);
      if (m) {
        cachedBuildTag = m[0];
        return cachedBuildTag;
      }
    }
  } catch {
    // fall back to uncached tag
  }
  return 'live';
}

async function cachedSsrHtml(
  env: Env,
  request: Request,
  ctx: ExecutionContext,
  build: () => Promise<Response>
): Promise<Response> {
  const cache = caches.default;
  const buildTag = await getCurrentBuildTag(env, request);
  const keyUrl = new URL(request.url);
  keyUrl.searchParams.set('__b', buildTag);
  const cacheKey = new Request(keyUrl.toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) {
    const outHeaders = new Headers(hit.headers);
    outHeaders.set('Cache-Control', 'no-cache, must-revalidate');
    return new Response(hit.body, { status: hit.status, headers: outHeaders });
  }

  const response = await build();
  if (response.ok) {
    const cacheHeaders = new Headers(response.headers);
    cacheHeaders.set('Cache-Control', 'public, s-maxage=300');
    const toStore = new Response(response.clone().body, { status: response.status, headers: cacheHeaders });
    ctx.waitUntil(cache.put(cacheKey, toStore));
  }
  return response;
}

async function fetchDrivingWeather(request: Request, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const rawLat = Number(url.searchParams.get('lat'));
  const rawLng = Number(url.searchParams.get('lng'));
  const lat = Number.isFinite(rawLat) && rawLat >= 59 && rawLat <= 71 ? Math.round(rawLat * 10) / 10 : 60.2;
  const lng = Number.isFinite(rawLng) && rawLng >= 19 && rawLng <= 32 ? Math.round(rawLng * 10) / 10 : 24.9;

  const cache = caches.default;
  const cacheKey = new Request(
    new URL(`/api/weather?lat=${lat.toFixed(1)}&lng=${lng.toFixed(1)}`, request.url).toString(),
    { method: 'GET' }
  );
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  try {
    const upstream = await fetchWithTimeout(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lng.toFixed(1)}&current=temperature_2m,weather_code,wind_speed_10m,is_day&timezone=Europe%2FHelsinki`,
      { method: 'GET' }
    );
    if (!upstream.ok) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    const json = (await upstream.json()) as {
      current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number; is_day?: number };
    };
    const cur = json.current;
    if (!cur || typeof cur.temperature_2m !== 'number') {
      return new Response(JSON.stringify({ ok: false }), {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    const response = new Response(
      JSON.stringify({
        ok: true,
        temp: cur.temperature_2m,
        code: Number(cur.weather_code ?? 3),
        wind: Number(cur.wind_speed_10m ?? 0),
        isDay: cur.is_day !== 0,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=900, s-maxage=1800',
        },
      }
    );
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch {
    return new Response(JSON.stringify({ ok: false }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}

const LITERS_PER_BARREL = 158.987;

interface ElectricityHour {
  hour: number;
  centsKwh: number;
  isNow: boolean;
}

interface ElectricitySnapshot {
  nowCentsKwh: number;
  todayAvgCentsKwh: number;
  todayMinCentsKwh: number;
  todayMaxCentsKwh: number;
  cheapestUpcoming: { hour: string; centsKwh: number } | null;
  hourly: ElectricityHour[];
}

function helsinkiParts(ms: number): { dateKey: string; hour: number } {
  const d = new Date(ms);
  const dateKey = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Helsinki' });
  const hour = Number(
    d.toLocaleString('en-GB', { timeZone: 'Europe/Helsinki', hour: '2-digit', hour12: false })
  );
  return { dateKey, hour: Number.isFinite(hour) ? hour % 24 : 0 };
}

async function fetchMarketSnapshot(request: Request, ctx: ExecutionContext): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(new URL('/api/market', request.url).toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  let sekPerEur = 11.35;
  let usdPerEur = 1.07;
  let brentSeries: Array<{ date: string; usdBbl: number; eurLiter: number }> = [];
  let electricity: ElectricitySnapshot | null = null;

  try {
    const [fxRes, oilRes, elecRes] = await Promise.all([
      fetchWithTimeout('https://api.frankfurter.app/latest?from=EUR&to=SEK,USD', {
        headers: { 'User-Agent': 'BensaTutka/1.0 (+https://bensatutka.fi)' },
      }).catch(() => null),
      fetchWithTimeout('https://query1.finance.yahoo.com/v8/finance/chart/BZ=F?range=1mo&interval=1d', {
        headers: { 'User-Agent': 'Mozilla/5.0 BensaTutka/1.0' },
      }).catch(() => null),
      fetchWithTimeout('https://api.porssisahko.net/v2/latest-prices.json', {
        headers: { 'User-Agent': 'BensaTutka/1.0 (+https://bensatutka.fi)' },
      }).catch(() => null),
    ]);

    if (fxRes?.ok) {
      const fx = (await fxRes.json()) as { rates?: { SEK?: number; USD?: number } };
      if (typeof fx.rates?.SEK === 'number' && fx.rates.SEK > 5 && fx.rates.SEK < 25) {
        sekPerEur = Number(fx.rates.SEK.toFixed(4));
      }
      if (typeof fx.rates?.USD === 'number' && fx.rates.USD > 0.5 && fx.rates.USD < 2.5) {
        usdPerEur = Number(fx.rates.USD.toFixed(4));
      }
    }

    if (oilRes?.ok) {
      const oil = (await oilRes.json()) as {
        chart?: {
          result?: Array<{
            timestamp?: number[];
            indicators?: { quote?: Array<{ close?: Array<number | null> }> };
          }>;
        };
      };
      const r0 = oil.chart?.result?.[0];
      const ts = r0?.timestamp ?? [];
      const closes = r0?.indicators?.quote?.[0]?.close ?? [];
      const seenDates = new Set<string>();
      for (let i = 0; i < ts.length; i++) {
        const c = closes[i];
        if (typeof c !== 'number' || !Number.isFinite(c) || c <= 10 || c > 300) continue;
        const date = new Date(ts[i] * 1000).toISOString().slice(0, 10);
        if (seenDates.has(date)) continue;
        seenDates.add(date);
        brentSeries.push({
          date,
          usdBbl: Number(c.toFixed(2)),
          eurLiter: Number((c / usdPerEur / LITERS_PER_BARREL).toFixed(3)),
        });
      }
    }

    if (elecRes?.ok) {
      const elecData = (await elecRes.json()) as {
        prices?: Array<{ price?: number; startDate?: string; endDate?: string }>;
      };
      const slots = (elecData.prices ?? [])
        .map((p) => ({
          price: Number(p.price),
          startMs: Date.parse(String(p.startDate ?? '')),
          endMs: Date.parse(String(p.endDate ?? '')),
        }))
        .filter((s) => Number.isFinite(s.price) && Number.isFinite(s.startMs) && Number.isFinite(s.endMs));

      if (slots.length > 0) {
        const nowMs = Date.now();
        const nowFi = helsinkiParts(nowMs);
        const nowSlot =
          slots.find((s) => s.startMs <= nowMs && nowMs < s.endMs) ??
          slots.reduce((best, s) =>
            Math.abs(s.startMs - nowMs) < Math.abs(best.startMs - nowMs) ? s : best
          );

        const hourBuckets = new Map<number, number[]>();
        const upcomingBuckets = new Map<string, { label: string; vals: number[] }>();

        for (const s of slots) {
          const hp = helsinkiParts(s.startMs);
          if (hp.dateKey === nowFi.dateKey) {
            const arr = hourBuckets.get(hp.hour) ?? [];
            arr.push(s.price);
            hourBuckets.set(hp.hour, arr);
          }
          if (s.startMs >= nowMs && s.startMs <= nowMs + 20 * 3_600_000) {
            const key = `${hp.dateKey}-${hp.hour}`;
            const b = upcomingBuckets.get(key) ?? {
              label: `${String(hp.hour).padStart(2, '0')}:00`,
              vals: [],
            };
            b.vals.push(s.price);
            upcomingBuckets.set(key, b);
          }
        }

        const hourly: ElectricityHour[] = Array.from(hourBuckets.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([hour, vals]) => ({
            hour,
            centsKwh: Number((vals.reduce((acc, v) => acc + v, 0) / vals.length).toFixed(2)),
            isNow: hour === nowFi.hour,
          }));

        let cheapestUpcoming: { hour: string; centsKwh: number } | null = null;
        for (const b of upcomingBuckets.values()) {
          const avg = Number((b.vals.reduce((acc, v) => acc + v, 0) / b.vals.length).toFixed(2));
          if (!cheapestUpcoming || avg < cheapestUpcoming.centsKwh) {
            cheapestUpcoming = { hour: b.label, centsKwh: avg };
          }
        }

        const todayVals = hourly.length > 0 ? hourly.map((h) => h.centsKwh) : [nowSlot.price];
        electricity = {
          nowCentsKwh: Number(nowSlot.price.toFixed(2)),
          todayAvgCentsKwh: Number(
            (todayVals.reduce((acc, v) => acc + v, 0) / todayVals.length).toFixed(2)
          ),
          todayMinCentsKwh: Number(Math.min(...todayVals).toFixed(2)),
          todayMaxCentsKwh: Number(Math.max(...todayVals).toFixed(2)),
          cheapestUpcoming,
          hourly,
        };
      }
    }
  } catch {
    // Graceful fallback handled below
  }

  const first = brentSeries[0] ?? null;
  const last = brentSeries.length > 0 ? brentSeries[brentSeries.length - 1] : null;
  const brentChangePct30d =
    first && last && first.usdBbl > 0
      ? Number((((last.usdBbl - first.usdBbl) / first.usdBbl) * 100).toFixed(1))
      : null;

  const response = new Response(
    JSON.stringify({
      ok: true,
      fetchedAt: new Date().toISOString(),
      sekPerEur,
      usdPerEur,
      brentUsdPerBbl: last?.usdBbl ?? null,
      brentEurPerLiter: last?.eurLiter ?? null,
      brentChangePct30d,
      brentSeries,
      electricity,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=900',
      },
    }
  );
  if (brentSeries.length > 0 || electricity !== null) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const clientIp = request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For') ?? 'unknown';

    if (request.method === 'GET' && pathname === '/api/health') {
      return new Response(
        JSON.stringify({ ok: true, service: 'bensatutka-worker', ts: new Date().toISOString() }),
        { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } }
      );
    }

    if (request.method === 'GET' && pathname === '/api/weather') {
      if (!allowApiRequest(clientIp)) {
        return new Response(JSON.stringify({ ok: false, error: 'rate_limited' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '60' },
        });
      }
      return fetchDrivingWeather(request, ctx);
    }

    if (request.method === 'GET' && pathname === '/api/market') {
      if (!allowApiRequest(clientIp)) {
        return new Response(JSON.stringify({ ok: false, error: 'rate_limited' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '60' },
        });
      }
      return fetchMarketSnapshot(request, ctx);
    }

    if (request.method === 'POST' && pathname === '/api/scan-pylon') {
      return handleScanPylon(env, request, clientIp);
    }

    if (request.method === 'GET' && pathname === '/api/prices.json') {
      if (!allowApiRequest(clientIp)) {
        return new Response(JSON.stringify({ error: 'rate_limited' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '60' },
        });
      }
      return fetchSnapshot(env, request, ctx);
    }

    if (request.method === 'GET' && pathname === '/api/ev-chargers.json') {
      if (!allowApiRequest(clientIp)) {
        return new Response(JSON.stringify({ error: 'rate_limited' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '60' },
        });
      }
      return fetchEvChargers(env, request, ctx);
    }

    if (request.method === 'GET' && pathname.startsWith('/api/og/') && !allowOgRequest(clientIp)) {
      return new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '60' } });
    }

    const ogStationMatch = pathname.match(/^\/api\/og\/station\/([\w-]+)$/);
    if (request.method === 'GET' && ogStationMatch) {
      const stationId = ogStationMatch[1];
      const { station, prices, evCharger } = await fetchStationMeta(env, stationId);
      const validPrices = prices.filter((p) => p.status !== 'disputed');
      if (evCharger) {
        const chips: Array<{ label: string; value: string }> = [];
        if (evCharger.max_kw > 0 || evCharger.dc_price_eur !== null) {
          chips.push({
            label: evCharger.max_kw > 0 ? `DC ${evCharger.max_kw} kW` : 'DC-lataus',
            value:
              evCharger.dc_price_eur !== null
                ? `${formatPriceNumFi(Number(evCharger.dc_price_eur))} €`
                : '—',
          });
        }
        if (evCharger.ac_max_kw > 0 || evCharger.ac_price_eur !== null) {
          chips.push({
            label: evCharger.ac_max_kw > 0 ? `AC ${evCharger.ac_max_kw} kW` : 'AC-lataus',
            value:
              evCharger.ac_price_eur !== null
                ? `${formatPriceNumFi(Number(evCharger.ac_price_eur))} €`
                : '—',
          });
        }
        if (chips.length === 0) {
          const evP = validPrices.find((p) => p.fuel_type === 'EV');
          chips.push({
            label: 'Sähkö (€/kWh)',
            value: evP ? `${formatPriceNumFi(Number(evP.price))} €` : '—',
          });
        }
        return buildOgSvg({
          eyebrow: `${evCharger.operator.toUpperCase()} · ${evCharger.city.toUpperCase()}`,
          title: evCharger.name,
          subtitle: `${evCharger.address} · €/kWh`,
          chips,
        });
      }

      const labels: Record<string, string> = {
        '95E10': '95E10',
        '98E5': '98E5',
        diesel: 'Diesel',
        RE85: 'RE85',
        HVO: 'HVO',
        CNG: 'Kaasu',
        LPO: 'MPÖ',
        EV: 'Sähkö €/kWh',
      };
      const hasStandardFuel = validPrices.some((p) =>
        ['95E10', '98E5', 'diesel', 'RE85'].includes(p.fuel_type)
      );
      const order = hasStandardFuel || validPrices.length === 0
        ? ['95E10', '98E5', 'diesel', validPrices.some((p) => p.fuel_type === 'LPO') ? 'LPO' : 'RE85']
        : validPrices.map((p) => p.fuel_type).slice(0, 4);
      const chips = order.map((ft) => {
        const found = validPrices.find((p) => p.fuel_type === ft);
        return {
          label: labels[ft] ?? ft,
          value: found ? `${formatPriceNumFi(Number(found.price))} €` : '—',
        };
      });
      return buildOgSvg({
        eyebrow: station ? `${station.brand.toUpperCase()} · ${station.city.toUpperCase()}` : 'BENSATUTKA',
        title: station ? station.name : 'Asema',
        subtitle: station ? `${station.address}, ${station.city}` : 'Katso tuoreimmat hinnat',
        chips,
      });
    }

    const ogTownMatch = pathname.match(/^\/api\/og\/town\/([^/]+)$/);
    if (request.method === 'GET' && ogTownMatch) {
      const town = safeDecode(ogTownMatch[1]);
      if (!town) return new Response('Bad Request', { status: 400 });
      const snap = await fetchSeoSnapshot(env, town);
      const displayTown = snap?.city ?? town.charAt(0).toUpperCase() + town.slice(1);
      const rows = snap?.stations ?? [];
      const minOf = (getter: (r: SeoStationRow) => number | null) => {
        const vals = rows.map(getter).filter((v): v is number => typeof v === 'number');
        return vals.length > 0 ? `${formatPriceNumFi(Math.min(...vals))} €` : 'Vertaa';
      };
      return buildOgSvg({
        eyebrow: 'BENSATUTKA · PAIKKAKUNNAN HINNAT',
        title: `Halvin bensa: ${displayTown}`,
        subtitle: snap?.totalStations
          ? `${snap.totalStations} asemaa · 95E10, 98E5, diesel ja RE85`
          : '95E10, 98E5, diesel ja RE85 – kiertotie ja etukortit huomioiden',
        chips: [
          { label: '95E10', value: minOf((r) => r.p95) },
          { label: '98E5', value: minOf((r) => r.p98) },
          { label: 'Diesel', value: minOf((r) => r.pDiesel) },
          { label: 'RE85', value: minOf((r) => r.pRe85) },
        ],
      });
    }

    // Homepage (/) with edge-cached live national summary & city directory inside <noscript> + JSON-LD
    if (request.method === 'GET' && pathname === '/' && !url.search) {
      return cachedSsrHtml(env, request, ctx, async () => {
        const snap = await fetchSeoSnapshot(env, null);
        if (!snap) return serveSpaAsset(env, request);
        const rows = snap.stations ?? [];
        const cities = snap.cities ?? [];
        const avgLine =
          snap.avg95 || snap.avgDiesel
            ? `<p><strong>Keskiarvot Suomessa nyt:</strong> ${
                snap.avg95 ? `95E10 ${escapeXml(formatPriceFi(snap.avg95))}/L` : ''
              }${snap.avg95 && snap.avgDiesel ? ' · ' : ''}${
                snap.avgDiesel ? `Diesel ${escapeXml(formatPriceFi(snap.avgDiesel))}/L` : ''
              }</p>`
            : '';
        const cityLinks = cities
          .map(
            (c) =>
              `<a href="/hinnat/${encodeURIComponent(c.slug)}" style="margin-right:12px;display:inline-block">${escapeXml(c.city)} (${c.count})</a>`
          )
          .join(' ');
        const noscriptHtml =
          `<h1>BensaTutka – Halvin bensa, diesel ja sähköauton lataus Suomessa</h1>` +
          `<p>Vertaa yli 1 800 huoltoaseman ja 5 100 DC- ja AC-latauspisteen 95E10-, 98E5-, diesel-, RE85-, biokaasu-, MPÖ- ja lataushintoja kiertotiekulut ja kanta-asiakasedut huomioiden.</p>` +
          avgLine +
          (rows.length > 0 ? `<h2>Halvimmat ilmoitetut asemat juuri nyt</h2>${buildStationTableHtml(rows)}` : '') +
          `<p><a href="/halvimmat">Katso Suomen 20 halvinta asemaa →</a></p>` +
          (cityLinks ? `<h2>Polttoainehinnat paikkakunnittain</h2><nav>${cityLinks}</nav>` : '');

        const extraJsonLd =
          rows.length > 0
            ? {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: 'Halvimmat huoltoasemat Suomessa – BensaTutka',
                itemListElement: rows.map((r, i) => ({
                  '@type': 'ListItem',
                  position: i + 1,
                  url: `https://bensatutka.fi/asema/${encodeURIComponent(r.id)}`,
                  name: `${r.name} (${r.city})${r.p95 ? ` – 95E10 ${formatPriceNumFi(r.p95)} €/L` : ''}`,
                })),
              }
            : undefined;

        return serveHtmlWithMeta(env, request, {
          title: 'BensaTutka – Halvin bensa, diesel ja lataus Suomessa',
          description:
            'Löydä Suomen halvin bensa, diesel ja sähköauton lataus (95E10, 98E5, diesel, RE85, CNG, MPÖ, DC/AC). Laskee kiertotiekulut ja kanta-asiakasedut yli 1 800 huoltoasemalta ja 5 100 latauspisteeltä.',
          url: 'https://bensatutka.fi/',
          noscriptHtml,
          extraJsonLd,
          cacheControl: 'public, max-age=60, s-maxage=300',
        });
      });
    }

    // Dynamic XML sitemap covering homepage, /halvimmat, chains, highways, and top Finnish towns
    if (request.method === 'GET' && pathname === '/sitemap.xml') {
      const cache = caches.default;
      const cacheKey = new Request(url.toString(), { method: 'GET' });
      const hit = await cache.match(cacheKey);
      if (hit) return hit;

      const snap = await fetchSeoSnapshot(env, null);
      const cities = snap?.cities ?? [];
      const staticPaths = [
        '/',
        '/halvimmat',
        '/reitti',
        '/tutka',
        '/edut',
        '/ketju/neste',
        '/ketju/abc',
        '/ketju/st1',
        '/ketju/seo',
        '/tie/vt1',
        '/tie/vt3',
        '/tie/vt4',
        '/tie/vt5',
        '/tie/vt6',
        '/tie/vt7',
        '/tie/vt8',
        '/tie/vt9',
        '/tie/keha3',
      ];
      const urls = [
        ...staticPaths.map((p) => `<url><loc>https://bensatutka.fi${p}</loc><changefreq>hourly</changefreq></url>`),
        ...cities.map(
          (c) =>
            `<url><loc>https://bensatutka.fi/hinnat/${encodeURIComponent(c.slug)}</loc><changefreq>daily</changefreq></url>`
        ),
      ];
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
      const res = new Response(xml, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600, s-maxage=21600',
        },
      });
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    }

    // National cheapest stations & best day to refuel SEO page (/halvimmat)
    if (request.method === 'GET' && (pathname === '/halvimmat' || pathname === '/halvimmat/')) {
      return cachedSsrHtml(env, request, ctx, async () => {
        const snap = await fetchSeoSnapshot(env, null);
        const rows = snap?.stations ?? [];
        const avgLine =
          snap?.avg95 || snap?.avgDiesel
            ? `<p><strong>Keskiarvot Suomessa:</strong> ${
                snap.avg95 ? `95E10 ${escapeXml(formatPriceFi(snap.avg95))}/L` : ''
              }${snap.avg95 && snap.avgDiesel ? ' · ' : ''}${
                snap.avgDiesel ? `Diesel ${escapeXml(formatPriceFi(snap.avgDiesel))}/L` : ''
              }</p>`
            : '';
        const noscriptHtml =
          `<h1>Suomen halvin bensa ja diesel tänään</h1>` +
          `<p>Ajantasainen listaus Suomen edullisimmista ilmoitetuista huoltoasemista. BensaTutka laskee myös kiertotien polttoainekulut ja etukorttialennukset.</p>` +
          avgLine +
          buildStationTableHtml(rows) +
          `<h2>Milloin polttoaine on yleensä halvinta Suomessa?</h2>` +
          `<p>Suomessa pumppuhinnat nousevat tyypillisesti tiistai-iltaisin tai keskiviikkoaamuisin ja laskevat vähitellen loppuviikkoa kohti — halvimmat hinnat löytyvät usein maanantaisin ja tiistaiaamuisin. BensaTutkan Tutka-näkymä laskee tarkan viikkorytmin tuoreista ilmoituksista.</p>` +
          `<p><a href="/">Avaa livekartta →</a></p>`;

        const extraJsonLd =
          rows.length > 0
            ? {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: 'Suomen halvimmat huoltoasemat tänään — BensaTutka',
                itemListElement: rows.map((r, i) => ({
                  '@type': 'ListItem',
                  position: i + 1,
                  url: `https://bensatutka.fi/asema/${encodeURIComponent(r.id)}`,
                  name: `${r.name} (${r.city})${r.p95 ? ` — 95E10 ${formatPriceNumFi(r.p95)} €/L` : ''}`,
                })),
              }
            : undefined;

        return serveHtmlWithMeta(env, request, {
          title: 'Halvin bensa ja diesel Suomessa tänään — BensaTutka',
          description:
            'Katso Suomen halvimmat bensa- ja dieselasemat tänään sekä paras päivä tankata. Laskee kiertotien ja kanta-asiakasedut.',
          url: 'https://bensatutka.fi/halvimmat',
          noscriptHtml,
          extraJsonLd,
          cacheControl: 'public, max-age=60, s-maxage=300',
        });
      });
    }

    // Chain landing pages (/ketju/<brand>)
    const chainMatch = pathname.match(/^\/ketju\/([a-z0-9-]+)$/);
    if (request.method === 'GET' && chainMatch) {
      const slug = chainMatch[1].toLowerCase();
      const CHAIN_MAP: Record<
        string,
        { label: string; genitive: string; match: (b: string) => boolean }
      > = {
        neste: {
          label: 'Neste ja Neste Express',
          genitive: 'Neste- ja Neste Express -asemien',
          match: (b) => b.toLowerCase().includes('neste'),
        },
        abc: { label: 'ABC-asemat', genitive: 'ABC-asemien', match: (b) => b.toLowerCase() === 'abc' },
        st1: { label: 'St1-asemat', genitive: 'St1-asemien', match: (b) => b.toLowerCase() === 'st1' },
        seo: { label: 'SEO-asemat', genitive: 'SEO-asemien', match: (b) => b.toLowerCase() === 'seo' },
      };
      const chain = CHAIN_MAP[slug];
      if (chain) {
        return cachedSsrHtml(env, request, ctx, async () => {
          const snap = await fetchSeoSnapshot(env, null);
          const rows = (snap?.stations ?? []).filter((r) => chain.match(r.brand));
          const noscriptHtml =
            `<h1>${escapeXml(chain.label)} – polttoaineiden hinnat Suomessa</h1>` +
            `<p>Vertaa ${escapeXml(chain.genitive)} 95E10-, 98E5-, diesel- ja RE85-hintoja BensaTutkassa etukortit huomioiden.</p>` +
            buildStationTableHtml(rows) +
            `<p><a href="/">Avaa kartta ja laske oma etuhintasi →</a></p>`;

          return serveHtmlWithMeta(env, request, {
            title: `${chain.label} – polttoaineen hinnat · BensaTutka`,
            description: `Katso ${chain.genitive} ajantasaiset 95E10-, 98E5- ja dieselhinnat Suomessa kanta-asiakasedut huomioiden.`,
            url: `https://bensatutka.fi/ketju/${slug}`,
            noscriptHtml,
            cacheControl: 'public, max-age=60, s-maxage=300',
          });
        });
      }
    }

    // Finnish highway landing pages (/tie/<slug>)
    const highwayMatch = pathname.match(/^\/tie\/([a-z0-9-]+)$/);
    if (request.method === 'GET' && highwayMatch) {
      const slug = highwayMatch[1].toLowerCase();
      const HIGHWAY_MAP: Record<string, { title: string; cities: string[] }> = {
        vt1: { title: 'Valtatie 1 (Helsinki–Turku)', cities: ['Helsinki', 'Espoo', 'Lohja', 'Salo', 'Turku'] },
        vt3: { title: 'Valtatie 3 (Helsinki–Tampere–Vaasa)', cities: ['Helsinki', 'Vantaa', 'Hyvinkää', 'Hämeenlinna', 'Tampere', 'Vaasa'] },
        vt4: { title: 'Valtatie 4 (Helsinki–Lahti–Jyväskylä–Oulu–Rovaniemi)', cities: ['Helsinki', 'Lahti', 'Jyväskylä', 'Oulu', 'Rovaniemi'] },
        vt5: { title: 'Valtatie 5 (Lahti–Mikkeli–Kuopio)', cities: ['Lahti', 'Mikkeli', 'Kuopio'] },
        vt6: { title: 'Valtatie 6 (Kouvola–Lappeenranta–Joensuu)', cities: ['Kouvola', 'Lappeenranta', 'Imatra', 'Joensuu'] },
        vt7: { title: 'Valtatie 7 (Helsinki–Porvoo–Kotka)', cities: ['Helsinki', 'Porvoo', 'Kotka'] },
        vt8: { title: 'Valtatie 8 (Turku–Pori–Vaasa)', cities: ['Turku', 'Rauma', 'Pori', 'Vaasa'] },
        vt9: { title: 'Valtatie 9 (Turku–Tampere–Jyväskylä)', cities: ['Turku', 'Loimaa', 'Tampere', 'Jyväskylä'] },
        keha1: { title: 'Kehä I (Espoo–Helsinki)', cities: ['Espoo', 'Helsinki'] },
        keha3: { title: 'Kehä III (Espoo–Vantaa–Helsinki)', cities: ['Espoo', 'Vantaa', 'Helsinki'] },
      };
      const hw = HIGHWAY_MAP[slug];
      if (hw) {
        return cachedSsrHtml(env, request, ctx, async () => {
          const snap = await fetchSeoSnapshot(env, null);
          const citySet = new Set(hw.cities.map((c) => c.toLowerCase()));
          const rows = (snap?.stations ?? []).filter((r) => citySet.has(r.city.toLowerCase()));
          const noscriptHtml =
            `<h1>Halvin bensa ja diesel: ${escapeXml(hw.title)}</h1>` +
            `<p>Vertaa reitin ${escapeXml(hw.title)} varrella olevien asemien 95E10-, 98E5- ja dieselhintoja kiertotiekulut huomioiden.</p>` +
            buildStationTableHtml(rows) +
            `<p><a href="/reitti">Avaa reittihaku ja etsi halvin pysähdys matkan varrelta →</a></p>`;

          return serveHtmlWithMeta(env, request, {
            title: `Halvin bensa: ${hw.title} — BensaTutka`,
            description: `Löydä halvin bensa ja diesel reitiltä ${hw.title}. Kiertotien kulut ja kanta-asiakasedut lasketaan automaattisesti.`,
            url: `https://bensatutka.fi/tie/${slug}`,
            noscriptHtml,
            cacheControl: 'public, max-age=60, s-maxage=300',
          });
        });
      }
    }

    // Station page (/asema/<id>) with edge-cached live prices + structured JSON-LD
    const stationMatch = pathname.match(/^\/asema\/([\w-]+)$/);
    if (request.method === 'GET' && stationMatch) {
      const stationId = stationMatch[1];
      return cachedSsrHtml(env, request, ctx, async () => {
        const { station, prices, evCharger } = await fetchStationMeta(env, stationId);
        if (!station && !evCharger) return serveSpaAsset(env, request);

        if (evCharger) {
          const evParts: string[] = [];
          if (evCharger.dc_price_eur !== null) {
            evParts.push(
              `DC${evCharger.max_kw > 0 ? ` ${evCharger.max_kw} kW` : ''}: ${formatPriceNumFi(
                Number(evCharger.dc_price_eur)
              )} €/kWh`
            );
          }
          if (evCharger.ac_price_eur !== null) {
            evParts.push(
              `AC${evCharger.ac_max_kw > 0 ? ` ${evCharger.ac_max_kw} kW` : ''}: ${formatPriceNumFi(
                Number(evCharger.ac_price_eur)
              )} €/kWh`
            );
          }
          const noscriptHtml =
            `<h1>${escapeXml(evCharger.name)} – ${escapeXml(evCharger.city)}</h1>` +
            `<p>${escapeXml(evCharger.address)} · Operaattori: ${escapeXml(evCharger.operator)}</p>` +
            (evParts.length > 0 ? `<p><strong>Lataushinnat:</strong> ${escapeXml(evParts.join(' · '))}</p>` : '') +
            `<p><a href="/?fuel=EV">Avaa latauskartta →</a></p>`;

          const extraJsonLd = {
            '@context': 'https://schema.org',
            '@type': 'LocalBusiness',
            name: evCharger.name,
            address: {
              '@type': 'PostalAddress',
              streetAddress: evCharger.address,
              addressLocality: evCharger.city,
              addressCountry: 'FI',
            },
            url: `https://bensatutka.fi/asema/${encodeURIComponent(stationId)}`,
          };

          return serveHtmlWithMeta(env, request, {
            title: `${evCharger.name} (${evCharger.city}) – BensaTutka`,
            description:
              evParts.length > 0
                ? `${evCharger.name}, ${evCharger.address}: ${evParts.join(' · ')}. Vertaa lataushintoja ja ajokuluja BensaTutkassa.`
                : `${evCharger.name}, ${evCharger.address}. Katso tai päivitä sähköauton lataushinta BensaTutkassa.`,
            url: `https://bensatutka.fi/asema/${encodeURIComponent(stationId)}`,
            ogImage: `https://bensatutka.fi/api/og/station/${encodeURIComponent(stationId)}`,
            noscriptHtml,
            extraJsonLd,
            cacheControl: 'public, max-age=60, s-maxage=300',
          });
        }

        if (!station) return serveSpaAsset(env, request);
        const valid = prices.filter((p) => p.status !== 'disputed');
        const p95 = valid.find((p) => p.fuel_type === '95E10');
        const p98 = valid.find((p) => p.fuel_type === '98E5');
        const pD = valid.find((p) => p.fuel_type === 'diesel');
        const pR = valid.find((p) => p.fuel_type === 'RE85');
        const pLpo = valid.find((p) => p.fuel_type === 'LPO');
        const parts: string[] = [];
        if (p95) parts.push(`95E10 ${formatPriceNumFi(Number(p95.price))} €/L`);
        if (pD) parts.push(`Diesel ${formatPriceNumFi(Number(pD.price))} €/L`);
        if (pLpo) parts.push(`MPÖ ${formatPriceNumFi(Number(pLpo.price))} €/L`);

        const citySlug = station.city
          .trim()
          .toLowerCase()
          .replace(/ä/g, 'a')
          .replace(/ö/g, 'o')
          .replace(/å/g, 'a')
          .replace(/[^a-z0-9]+/g, '-');

        const noscriptHtml =
          `<h1>${escapeXml(station.name)} – ${escapeXml(station.city)}</h1>` +
          `<p>${escapeXml(station.address)}, ${escapeXml(station.city)} · Ketju: ${escapeXml(station.brand)}</p>` +
          buildStationTableHtml([
            {
              id: station.id,
              name: station.name,
              brand: station.brand,
              address: station.address,
              city: station.city,
              p95: p95 ? Number(p95.price) : null,
              p98: p98 ? Number(p98.price) : null,
              pDiesel: pD ? Number(pD.price) : null,
              pRe85: pR ? Number(pR.price) : null,
              checkedAt: p95?.checked_at ?? pD?.checked_at ?? null,
            },
          ]) +
          `<p><a href="/hinnat/${encodeURIComponent(citySlug)}">Kaikki paikkakunnan ${escapeXml(station.city)} huoltoasemat →</a></p>`;

        const extraJsonLd = {
          '@context': 'https://schema.org',
          '@type': 'GasStation',
          name: station.name,
          brand: { '@type': 'Brand', name: station.brand },
          address: {
            '@type': 'PostalAddress',
            streetAddress: station.address,
            addressLocality: station.city,
            addressCountry: 'FI',
          },
          url: `https://bensatutka.fi/asema/${encodeURIComponent(stationId)}`,
        };

        return serveHtmlWithMeta(env, request, {
          title: `${station.name} (${station.city}) – BensaTutka`,
          description:
            parts.length > 0
              ? `${station.name}, ${station.address}: ${parts.join(' · ')}. Tarkista tuoreimmat hinnat ja kiertotiekulut BensaTutkassa.`
              : `${station.name}, ${station.address}. Katso tai päivitä polttoainehinnat BensaTutkassa.`,
          url: `https://bensatutka.fi/asema/${encodeURIComponent(stationId)}`,
          ogImage: `https://bensatutka.fi/api/og/station/${encodeURIComponent(stationId)}`,
          noscriptHtml,
          extraJsonLd,
          cacheControl: 'public, max-age=60, s-maxage=300',
        });
      });
    }

    // Driver profile page (/kuski/<handle>)
    const driverMatch = pathname.match(/^\/kuski\/([^/]+)$/);
    if (request.method === 'GET' && driverMatch) {
      const handle = safeDecode(driverMatch[1]);
      if (!handle || !/^[a-zA-Z0-9_.-]{2,24}$/.test(handle)) {
        return serveSpaAsset(env, request);
      }
      return serveHtmlWithMeta(env, request, {
        title: `${handle} – Kuskiprofiili · BensaTutka`,
        description: `Katso kuskin ${handle} liigataso, tarkkuus, asemakruunut ja saavutukset BensaTutkassa.`,
        url: `https://bensatutka.fi/kuski/${encodeURIComponent(handle)}`,
      });
    }

    // City landing pages (/hinnat/<town>) with pre-rendered HTML table of top cheapest real stations + JSON-LD
    const townMatch = pathname.match(/^\/hinnat\/([^/]+)$/);
    if (request.method === 'GET' && townMatch) {
      const slug = safeDecode(townMatch[1]);
      if (!slug || slug.length > 80) return serveSpaAsset(env, request);
      return cachedSsrHtml(env, request, ctx, async () => {
        const snap = await fetchSeoSnapshot(env, slug);
        const displayTown = snap?.city ?? slug.charAt(0).toUpperCase() + slug.slice(1);
        const rows = snap?.stations ?? [];
        const cheapest95 = rows.find((r) => typeof r.p95 === 'number');
        const desc = cheapest95 && cheapest95.p95 !== null
          ? `Halvin 95E10 paikkakunnalla ${displayTown}: ${formatPriceNumFi(cheapest95.p95)} €/L (${cheapest95.name}). Vertaa ${snap?.totalStations ?? rows.length} aseman 95E10-, 98E5-, diesel- ja RE85-hintoja BensaTutkassa.`
          : `Katso paikkakunnan ${displayTown} ${snap?.totalStations ? `${snap.totalStations} huoltoaseman ` : ''}95E10-, 98E5-, diesel- ja RE85-hinnat BensaTutkassa.`;

        const noscriptHtml =
          `<h1>Halvin bensa ja diesel: ${escapeXml(displayTown)}</h1>` +
          `<p>${escapeXml(desc)}</p>` +
          (snap?.totalStations
            ? `<p>${snap.checked24h ?? 0} / ${snap.totalStations} asemaa tarkistettu viimeisen 24 tunnin aikana.</p>`
            : '') +
          buildStationTableHtml(rows) +
          `<p><a href="/">Avaa interaktiivinen kartta ja laske kiertotiekulut →</a></p>`;

        const extraJsonLd =
          rows.length > 0
            ? {
                '@context': 'https://schema.org',
                '@type': 'ItemList',
                name: `Halvimmat huoltoasemat: ${displayTown}`,
                itemListElement: rows.map((r, i) => ({
                  '@type': 'ListItem',
                  position: i + 1,
                  url: `https://bensatutka.fi/asema/${encodeURIComponent(r.id)}`,
                  name: `${r.name}${r.p95 ? ` – 95E10 ${formatPriceNumFi(r.p95)} €/L` : ''}`,
                })),
              }
            : undefined;

        return serveHtmlWithMeta(env, request, {
          title: `Halvin bensa ja diesel: ${displayTown} – BensaTutka`,
          description: desc,
          url: `https://bensatutka.fi/hinnat/${encodeURIComponent(slug)}`,
          ogImage: `https://bensatutka.fi/api/og/town/${encodeURIComponent(slug)}`,
          noscriptHtml,
          extraJsonLd,
          cacheControl: 'public, max-age=60, s-maxage=300',
        });
      });
    }

    return serveSpaAsset(env, request);
  },
} satisfies ExportedHandler<Env>;
