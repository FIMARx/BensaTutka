// Opens the app in the engines of old phones and looks at what a driver would see.
//
//   ENGINES="webkit@15.4"            which engines, with the version they must have
//   PLAYWRIGHT_DIR=/tmp/pw           folder where playwright-core is installed
//   node tests/phones/old-engines.mjs [dist-phones]
//
// Plain Node 16: it runs inside the old Playwright images. These are the real engines on Linux,
// not real phones.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startStandIn } from './stand-in.mjs';

const { ENGINES, PLAYWRIGHT_DIR, PORT = '4180' } = process.env;
if (!ENGINES || !PLAYWRIGHT_DIR) {
  console.error('Set ENGINES (for example "webkit@15.4") and PLAYWRIGHT_DIR.');
  process.exit(1);
}
const playwright = createRequire(`${PLAYWRIGHT_DIR}/`)('playwright-core');

const WINDOW = { width: 360, height: 740 };
/** Task 10 of the phone plan raises this to 4.5. */
const LOWEST_CONTRAST = 2.5;
const NAMES_CONTRAST = 4.5;
/** Two of the stations that the stand-in has prices for. */
const STATIONS = ['ABC Helsinki', 'Neste Express Helsinki'];

/** Not in the app's own list of places, so the app has to ask the online search. */
const STREET = 'Testikatu 12';
const SEARCH_ANSWER = [
  {
    place_id: 1,
    lat: '62.2426',
    lon: '25.7473',
    name: STREET,
    display_name: `${STREET}, Jyväskylä, Suomi`,
    address: { road: 'Testikatu', house_number: '12', city: 'Jyväskylä', state: 'Keski-Suomi' },
  },
];

/**
 * Answers for other servers; everything else is blocked. The rough location gets a "not found",
 * because Safari 15.4 reports a blocked fetch as a script error even when the app handles it.
 */
const ANSWERS = [
  ['https://nominatim.openstreetmap.org/search', SEARCH_ANSWER],
  ['https://ipwho.is/', { success: false }],
];

const THEMES = [
  { name: 'phone dark', phone: 'dark', chosen: null },
  { name: 'phone light', phone: 'light', chosen: null },
  { name: 'dark chosen on a light phone', phone: 'light', chosen: 'dark' },
  { name: 'light chosen on a dark phone', phone: 'dark', chosen: 'light' },
];

let failures = 0;

async function check(browser, engine, theme, url) {
  const lines = [];
  const report = (name, problems) => {
    if (problems.length) failures++;
    lines.push(`${problems.length ? 'FAIL' : 'ok  '} ${engine}, ${theme.name}: ${name}`);
    lines.push(...problems.slice(0, 12).map((problem) => `       ${problem}`));
  };

  const context = await browser.newContext({
    viewport: WINDOW,
    colorScheme: theme.phone,
    locale: 'fi-FI',
  });
  try {
    await context.route(
      (address) => address.origin !== url,
      (route) => {
        const address = route.request().url();
        const known = ANSWERS.find(([start]) => address.startsWith(start));
        if (!known) return route.abort();
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: JSON.stringify(known[1]),
        });
      }
    );
    await context.addInitScript({ path: fileURLToPath(new URL('./contrast.js', import.meta.url)) });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error.message ?? error)));
    if (theme.chosen) {
      // Like a driver who chose it on an earlier visit. Not in the app itself: opening it twice cuts
      // off its first requests, and Safari reports those as script errors.
      await page.goto(`${url}/blank`);
      await page.evaluate((chosen) => localStorage.setItem('color-scheme', chosen), theme.chosen);
    }
    await page.goto(url);

    /** Waits for something in the page; false when it does not come. */
    const appears = (condition, argument) =>
      page.waitForFunction(condition, argument, { timeout: 15_000 }).then(
        () => true,
        () => false
      );

    if (!(await appears((stations) => window.countTexts(stations) > 0, STATIONS))) {
      report('the app starts', ['no station with a price after 15 seconds', ...errors]);
      return lines;
    }

    const names = await page.evaluate(([limit, stations]) => window.lowContrast(limit, stations), [
      NAMES_CONTRAST,
      STATIONS,
    ]);
    report('station names are easy to read', names);

    const wantsDark = (theme.chosen ?? theme.phone) === 'dark';
    const { brightness, applied } = await page.evaluate(() => ({
      brightness: window.pageBrightness(),
      applied: `saved: ${localStorage.getItem('color-scheme')}, on the page: ${document.documentElement.dataset.theme}`,
    }));
    report(
      wantsDark ? 'the page is dark' : 'the page is light',
      brightness < 0.2 === wantsDark ? [] : [`brightness ${brightness.toFixed(2)} of 1 (${applied})`]
    );

    // Every page of the bottom bar. The buttons are found by their place, not by their words.
    const bar = () =>
      [...document.querySelectorAll('nav')].find((nav) => {
        const box = nav.getBoundingClientRect();
        return box.height > 0 && box.top > window.innerHeight / 2;
      });
    const layout = await page.evaluate(`(() => {
      const bar = (${bar})();
      return bar && { bottom: bar.getBoundingClientRect().bottom, height: innerHeight, pages: bar.querySelectorAll('button').length };
    })()`);
    if (!layout) {
      report('the bottom bar is on the screen', ['no bottom bar found']);
      return lines;
    }
    report(
      "the bottom bar ends at the window's lower edge",
      Math.abs(layout.bottom - layout.height) < 1
        ? []
        : [`it ends at ${layout.bottom}, the window at ${layout.height}`]
    );

    const low = [];
    for (let i = 0; i < layout.pages; i++) {
      await page.evaluate(`(${bar})().querySelectorAll('button')[${i}].click()`);
      await page.waitForTimeout(500);
      const label = await page.evaluate(`(${bar})().querySelectorAll('button')[${i}].innerText.trim()`);
      const found = await page.evaluate((limit) => window.lowContrast(limit), LOWEST_CONTRAST);
      low.push(...found.map((line) => `${label}: ${line}`));
    }
    report(`no text under ${LOWEST_CONTRAST}:1 on ${layout.pages} pages`, low);

    // Place search
    await page.evaluate(`(${bar})().querySelectorAll('button')[1].click()`);
    if (await appears(() => document.querySelector('#route-to'))) {
      await page.fill('#route-to', STREET);
      const offered = await appears(
        (street) => [...document.querySelectorAll('[role="option"]')].some((o) => o.textContent.includes(street)),
        STREET
      );
      const shown = await page.evaluate(() => {
        const texts = [...document.querySelectorAll('[role="option"], #route-to-problem')].map((e) => e.textContent.trim());
        return `field: "${document.querySelector('#route-to').value}", offered: ${texts.join(' | ') || 'nothing'}`;
      });
      report('place search finds a street', offered ? [] : [`"${STREET}" is not offered (${shown})`]);
    } else {
      report('place search finds a street', ['no route form found']);
    }

    // Without the map's own server the app must still show a map
    const hasMap = await appears(() => document.querySelector('canvas.maplibregl-canvas, .bt-raster'));
    report('a map is there', hasMap ? [] : ['neither the detailed nor the simple map']);

    report('no script error', errors);
    return lines;
  } finally {
    await context.close();
  }
}

const server = await startStandIn({ dist: process.argv[2] ?? 'dist-phones', port: Number(PORT) });
try {
  for (const wanted of ENGINES.split(',')) {
    const [engine, version = ''] = wanted.trim().split('@');
    const browser = await playwright[engine].launch();
    try {
      const actual = browser.version();
      const name = `${engine} ${actual}`;
      if (!`${actual}.`.startsWith(`${version}.`) && version) {
        failures++;
        console.log(`FAIL ${name}: expected version ${version}`);
        continue;
      }
      const results = await Promise.all(THEMES.map((theme) => check(browser, name, theme, server.url)));
      console.log(results.flat().join('\n'));
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
console.log(failures ? `\n${failures} check(s) failed.` : '\nEverything is fine.');
process.exitCode = failures ? 1 : 0;
