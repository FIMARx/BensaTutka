#!/usr/bin/env node
// Post-deploy live smoke test against https://bensatutka.fi (adapted from DigiKaveri engine).
// Read-only — changes nothing. Run via `npm run smoke` or `npm run smoke -- https://other-host`.

const base = (process.argv[2] || 'https://bensatutka.fi').replace(/\/+$/, '');
let failed = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✔' : '✖'} ${name}${ok ? '' : ` — ${extra}`}`);
  if (!ok) failed++;
};

const home = await fetch(`${base}/`, { redirect: 'follow' }).catch((e) => ({
  ok: false,
  status: String(e.message),
  headers: new Headers(),
  text: async () => '',
}));
check('Homepage loads (200)', home.ok, `status ${home.status}`);
const html = await home.text();
const headers = home.headers;

check('Homepage contains SSR price content in <noscript>', /<noscript>[\s\S]*BensaTutka[\s\S]*<\/noscript>/i.test(html), 'missing SSR noscript');
check('Homepage includes JSON-LD structured data', /application\/ld\+json/i.test(html), 'missing JSON-LD');
check('Security headers present (X-Content-Type-Options / HSTS)', Boolean(headers.get('x-content-type-options') || headers.get('strict-transport-security')), 'missing security headers');

const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
check('Built /assets/ bundles referenced', assets.length > 0, 'no /assets/ found');
for (const a of assets.slice(0, 6)) {
  const r = await fetch(`${base}${a}`).catch(() => null);
  check(`Asset ${a}`, Boolean(r?.ok), `status ${r?.status}`);
}

const pricesRes = await fetch(`${base}/api/prices.json`).catch(() => null);
const pricesJson = pricesRes?.ok ? await pricesRes.json().catch(() => null) : null;
check('/api/prices.json returns live snapshot array', Boolean(pricesRes?.ok && Array.isArray(pricesJson?.rows)), `status ${pricesRes?.status}`);

const cityRes = await fetch(`${base}/hinnat/espoo`).catch(() => null);
const cityHtml = cityRes?.ok ? await cityRes.text() : '';
check('SSR city page /hinnat/espoo renders station table', Boolean(cityRes?.ok && /<table/i.test(cityHtml) && /Espoo/i.test(cityHtml)), `status ${cityRes?.status}`);

const ogRes = await fetch(`${base}/api/og/town/espoo`).catch(() => null);
const ogType = ogRes?.headers.get('content-type') || '';
check('Dynamic OG card /api/og/town/espoo returns SVG', Boolean(ogRes?.ok && ogType.includes('image/svg+xml')), `status ${ogRes?.status} type ${ogType}`);

const healthRes = await fetch(`${base}/api/health`).catch(() => null);
const healthJson = healthRes?.ok ? await healthRes.json().catch(() => null) : null;
check('Worker /api/health answers ok:true', Boolean(healthRes?.ok && healthJson?.ok === true), `status ${healthRes?.status}`);

const weatherRes = await fetch(`${base}/api/weather?lat=60.2&lng=24.9`).catch(() => null);
const weatherJson = weatherRes?.ok ? await weatherRes.json().catch(() => null) : null;
check('Worker /api/weather returns live driving weather', Boolean(weatherRes?.ok && weatherJson?.ok === true && typeof weatherJson?.temp === 'number'), `status ${weatherRes?.status}`);

const marketRes = await fetch(`${base}/api/market`).catch(() => null);
const marketJson = marketRes?.ok ? await marketRes.json().catch(() => null) : null;
check('Worker /api/market returns Brent oil & SEK/EUR rate', Boolean(marketRes?.ok && marketJson?.ok === true && typeof marketJson?.sekPerEur === 'number'), `status ${marketRes?.status}`);

const cheapestRes = await fetch(`${base}/halvimmat`).catch(() => null);
const cheapestHtml = cheapestRes?.ok ? await cheapestRes.text() : '';
check('SSR /halvimmat renders national cheapest page', Boolean(cheapestRes?.ok && /Suomen halvin bensa/i.test(cheapestHtml)), `status ${cheapestRes?.status}`);

const chainRes = await fetch(`${base}/ketju/neste`).catch(() => null);
const chainHtml = chainRes?.ok ? await chainRes.text() : '';
check('SSR /ketju/neste renders Neste chain page', Boolean(chainRes?.ok && /Neste/i.test(chainHtml)), `status ${chainRes?.status}`);

const hwRes = await fetch(`${base}/tie/vt4`).catch(() => null);
const hwHtml = hwRes?.ok ? await hwRes.text() : '';
check('SSR /tie/vt4 renders Valtatie 4 page', Boolean(hwRes?.ok && /Valtatie 4/i.test(hwHtml)), `status ${hwRes?.status}`);

const smRes = await fetch(`${base}/sitemap.xml`).catch(() => null);
const smXml = smRes?.ok ? await smRes.text() : '';
check('Dynamic /sitemap.xml includes /halvimmat and /tie/vt4', Boolean(smRes?.ok && smXml.includes('/halvimmat') && smXml.includes('/tie/vt4')), `status ${smRes?.status}`);

console.log(failed ? `\n${failed} smoke check(s) failed.` : '\nAll live BensaTutka smoke checks passed.');
process.exit(failed ? 1 : 0);
