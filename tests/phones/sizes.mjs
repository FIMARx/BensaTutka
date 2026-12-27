// Opens every page of the app on six phone sizes and lists what does not fit a phone.
//
//   PLAYWRIGHT_DIR=/tmp/pw npm run check:phones [-- --page=me --size=320x568 --dist=dist-phones]
//
// ENGINE is the browser, chromium unless something else is given. Several browsers share the screens.
// PORT has to be the one in the build's VITE_SUPABASE_URL, or the app gets no prices.
import { loadPlaywright, openApp } from './open-app.mjs';
import { startStandIn } from './stand-in.mjs';

const { ENGINE = 'chromium', PORT = '4180' } = process.env;
const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

/** The app chooses its layout while it starts, so upright and sideways each start on their own. */
const UPRIGHT = [
  [320, 568],
  [360, 640],
  [390, 844],
  [414, 896],
];
const SIDEWAYS = [
  [740, 360],
  [844, 390],
];
const STATION = '/asema/fi-n-404475753';
const LOWEST_CONTRAST = 4.5;
// Opening the app is the slow part, and more windows at once only make each of them slower
const BROWSERS = 2;
const AT_ONCE = 3;
/** One stuck screen must not hold up the others. */
const SCREEN_LIMIT_MS = 20_000;

/** `opens`: the button that opens the dialog, by its Finnish and English words */
const PAGES = [
  { name: 'start-low', path: '/', saved: { bensatutka_v1_sheet: '"low"' } },
  { name: 'start-half', path: '/', saved: { bensatutka_v1_sheet: '"half"' } },
  { name: 'start-full', path: '/', saved: { bensatutka_v1_sheet: '"full"' } },
  { name: 'start-extrafuels', path: '/', saved: { 'bt:extraFuels': '1' } },
  { name: 'station', path: STATION },
  { name: 'route', path: '/reitti' },
  { name: 'league', path: '/liiga' },
  { name: 'lounge', path: '/baari', saved: { 'bensatutka:lounge-rules-v1': 'accepted' } },
  { name: 'lounge-rules', path: '/baari' },
  { name: 'driver', path: '/kuski/Test_driver_one' },
  { name: 'town', path: '/hinnat/helsinki' },
  { name: 'privacy', path: '/tietosuoja' },
  { name: 'me', path: '/mina' },
  { name: 'me-out', path: '/mina', signedOut: true },
  { name: 'points', path: '/pisteet' },
  { name: 'garage', path: '/auto' },
  { name: 'discounts', path: '/edut' },
  { name: 'radar', path: '/tutka' },
  { name: 'settings', path: '/asetukset' },
  { name: 'report', path: STATION, opens: /^(Tarkista hinnat|Check prices|Päivitä hinta|Update price)/ },
  {
    name: 'report-change',
    path: STATION,
    opens: /^(Tarkista hinnat|Check prices|Päivitä hinta|Update price)/,
    thenFocus: 'input[inputmode="decimal"]',
  },
  { name: 'sign-in', path: STATION, signedOut: true, opens: /^(Tarkista hinnat|Check prices|Päivitä hinta|Update price)/ },
];

const wanted = option('page');
const wantedSize = option('size');
const pages = PAGES.filter((p) => !wanted || p.name.startsWith(wanted));

/** Finnish in dark and English in light; the narrowest phone also with large text. */
const runs = pages
  .flatMap((page) => [
    ...[UPRIGHT, SIDEWAYS].flatMap((sizes) => [
      { page, sizes, lang: 'fi', theme: 'dark' },
      { page, sizes, lang: 'en', theme: 'light' },
    ]),
    { page, sizes: [UPRIGHT[0]], lang: 'fi', theme: 'light', easy: true },
  ])
  .map((run) => ({ ...run, sizes: run.sizes.filter((s) => !wantedSize || s.join('x') === wantedSize) }))
  .filter((run) => run.sizes.length > 0);
const screens = runs.reduce((sum, run) => sum + run.sizes.length, 0);

const nameOf = ({ page, lang, easy }, [width, height]) =>
  `${width}x${height} ${lang}${easy ? ' large text' : ''} ${page.name}`;

/** What has to be in view without scrolling. Runs in the page. */
function inView(pageName) {
  const problems = [];
  const seen = (element) => {
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.top < -1 || box.left < -1 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1) return false;
    // Near both edges, or a button that is cut off below would pass
    return [box.top + 3, box.bottom - 3].every((y) =>
      element.contains(document.elementFromPoint(box.left + box.width / 2, y))
    );
  };
  const dialog = document.querySelector('dialog[open]');
  if (dialog) {
    const send = dialog.querySelector('button[type="submit"]');
    if ((pageName === 'report' || pageName === 'report-change') && !(send && seen(send))) {
      problems.push('the button that sends the price is not in view');
    }
    return problems;
  }
  // The size before this one may have left the page scrolled
  for (const area of document.querySelectorAll('.overflow-y-auto')) area.scrollTop = 0;

  const bar = [...document.querySelectorAll('nav')].find(
    (nav) => !nav.closest('main') && nav.querySelectorAll('button').length === 5
  );
  if (!bar || ![...bar.querySelectorAll('button')].every(seen)) problems.push('the five buttons are not all in view');
  if (bar && innerWidth > innerHeight) {
    const main = document.querySelector('main').firstElementChild.getBoundingClientRect();
    if (main.height < innerHeight * 0.8) problems.push(`the page gets only ${Math.round(main.height)} of ${innerHeight} px`);
  }
  if (pageName === 'station') {
    for (const words of [/^(Tarkista hinnat|Check prices)$/, /^(Aja|Drive)$/]) {
      const button = [...document.querySelectorAll('button, a')].find((b) => words.test(b.innerText.trim()));
      if (!button || !seen(button)) problems.push(`${words} is not in view`);
    }
    const header = [...document.querySelectorAll('h2')].find((h) => h.innerText.includes('ABC Helsinki') && seen(h));
    const price = [...document.querySelectorAll('span, div, p')].find(
      (e) => e.children.length === 0 && /^1[.,]689$/.test(e.innerText?.trim() ?? '') && seen(e) && parseFloat(getComputedStyle(e).fontSize) > 24
    );
    if (!header || !price) problems.push('the name or the price is not in view');
    else if (price.getBoundingClientRect().bottom - header.getBoundingClientRect().top > 200) problems.push('the price is too far down');
  }
  return problems;
}

/** Opens one page once and checks it on every size of the run. */
async function check(browser, url, run) {
  const { page: wantedPage, sizes, lang, theme, easy = false } = run;
  const first = nameOf(run, sizes[0]);
  const app = await openApp(browser, {
    url,
    path: wantedPage.path,
    width: sizes[0][0],
    height: sizes[0][1],
    phoneTheme: theme,
    signedIn: !wantedPage.signedOut,
    saved: {
      bensatutka_v1_lang: JSON.stringify(lang),
      bensatutka_v1_easy_read: JSON.stringify(easy),
      ...wantedPage.saved,
    },
    scripts: ['./contrast.js', './layout-check.js'],
  });
  try {
    const { page, appears, errors } = app;
    if (!(await appears(() => document.querySelector('nav button')))) return [`${first}: the app does not start`];
    const gotPrices = await appears(
      (start) => performance.getEntriesByType('resource').some((e) => e.name.startsWith(start)),
      `${url}/rest/v1/station_prices`
    );
    if (!gotPrices) return [`${first}: no prices asked from ${url}. Is PORT the one in the build?`];
    const hasStyles = await appears(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-surface'));
    if (!hasStyles) {
      const files = await page.evaluate(() =>
        performance.getEntriesByType('resource').filter((e) => /\.css/.test(e.name)).map((e) => `${e.name} ${e.responseStatus}`)
      );
      return [`${first}: the page has no styles (${files.join(', ') || 'no style file asked for'})`];
    }
    // The prices, the driver and the map's stand-in are drawn within this time
    await page.waitForTimeout(1200);

    if (wantedPage.opens) {
      const isOpen = await page.evaluate(`(() => {
        const button = [...document.querySelectorAll('button')].find((b) => ${wantedPage.opens}.test(b.innerText.trim()));
        button?.click();
        return Boolean(button);
      })()`);
      if (!isOpen) return [`${first}: the button for it is missing`];
      if (!(await appears(() => document.querySelector('dialog[open]')))) return [`${first}: it does not open`];
      await page.waitForTimeout(400);
      if (wantedPage.thenOpens) {
        const nextOpen = await page.evaluate(`(() => {
          const dialog = document.querySelector('dialog[open]');
          const button = [...(dialog?.querySelectorAll('button') ?? [])].find((b) => ${wantedPage.thenOpens}.test(b.innerText.trim()));
          button?.click();
          return Boolean(button);
        })()`);
        if (!nextOpen) return [`${first}: the second button for it is missing`];
        await page.waitForTimeout(300);
      }
      if (wantedPage.thenFocus) {
        const focused = await page.evaluate((selector) => {
          const el = document.querySelector(`dialog[open] ${selector}`);
          if (!el) return false;
          el.focus();
          return true;
        }, wantedPage.thenFocus);
        if (!focused) return [`${first}: the input to focus is missing`];
        await page.waitForTimeout(300);
      }
    }

    if (!(await appears(() => !document.querySelector('[data-part]')))) return [`${first}: a part of the page does not load`];

    const found = [];
    for (const size of sizes) {
      if (size !== sizes[0]) {
        await page.setViewportSize({ width: size[0], height: size[1] });
        await page.waitForTimeout(400);
      }
      // First, because the layout check scrolls through the page
      const hidden = await page.evaluate(inView, wantedPage.name);
      const lines = await page.evaluate(`[
        ...window.checkLayout(),
        ...window.lowContrast(${LOWEST_CONTRAST}).map((line) => 'pale: ' + line),
      ]`);
      found.push(...[...hidden, ...lines].map((line) => `${nameOf(run, size)}: ${line}`));
    }
    return [...found, ...errors.map((e) => `${first}: script error: ${e.slice(0, 120)}`)];
  } finally {
    await app.close();
  }
}

async function checkInTime(browser, url, run) {
  const label = nameOf(run, run.sizes[0]);
  const started = Date.now();
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve([`${label}: not done in ${SCREEN_LIMIT_MS / 1000} s`]), SCREEN_LIMIT_MS);
  });
  const found = await Promise.race([
    check(browser, url, run).catch((error) => [`${label}: the check failed: ${error.message}`]),
    late,
  ]);
  clearTimeout(timer);
  if (process.env.TIMES) console.error(`${((Date.now() - started) / 1000).toFixed(1)} s ${label}`);
  return found;
}

const server = await startStandIn({ dist: option('dist') ?? 'dist-phones', port: Number(PORT) });
const engine = loadPlaywright()[ENGINE];
const findings = [];
const waiting = [...runs];
try {
  await Promise.all(
    Array.from({ length: Math.min(BROWSERS, Math.ceil(runs.length / AT_ONCE)) }, async () => {
      const browser = await engine.launch();
      try {
        await Promise.all(
          Array.from({ length: AT_ONCE }, async () => {
            for (let run = waiting.shift(); run; run = waiting.shift()) {
              findings.push(...(await checkInTime(browser, server.url, run)));
            }
          })
        );
      } finally {
        await browser.close();
      }
    })
  );
} finally {
  server.close();
}
findings.sort();
for (const line of findings) console.log(line);
console.log(findings.length ? `\n${findings.length} finding(s) on ${screens} screens.` : `All ${screens} screens fit.`);
// A stuck screen would keep the program alive
process.exit(findings.length ? 1 : 0);
