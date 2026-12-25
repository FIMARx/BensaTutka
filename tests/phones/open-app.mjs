// Opens the built app in a browser window of a given size, cut off from the real servers.
// Plain Node 16: it runs inside the old Playwright images.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** Playwright is not a package of this project: PLAYWRIGHT_DIR says where it is installed. */
export function loadPlaywright() {
  const { PLAYWRIGHT_DIR } = process.env;
  if (!PLAYWRIGHT_DIR) {
    console.error('Set PLAYWRIGHT_DIR to a folder where playwright-core is installed.');
    process.exit(1);
  }
  return createRequire(`${PLAYWRIGHT_DIR}/`)('playwright-core');
}

/** Not in the app's own list of places, so the app has to ask the online search. */
export const STREET = 'Testikatu 12';

/**
 * Answers for other servers; everything else is blocked. The rough location gets a "not found",
 * because Safari 15.4 reports a blocked fetch as a script error even when the app handles it.
 */
const ANSWERS = [
  [
    'https://nominatim.openstreetmap.org/search',
    [
      {
        place_id: 1,
        lat: '62.2426',
        lon: '25.7473',
        name: STREET,
        display_name: `${STREET}, Jyväskylä, Suomi`,
        address: { road: 'Testikatu', house_number: '12', city: 'Jyväskylä', state: 'Keski-Suomi' },
      },
    ],
  ],
  ['https://ipwho.is/', { success: false }],
];

/** A made-up driver; the stand-in has the data. The app reads the session without asking a server. */
const SESSION = {
  access_token: 'made-up',
  refresh_token: 'made-up',
  token_type: 'bearer',
  expires_in: 3600 * 24,
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    email: 'driver@example.com',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  },
};

/**
 * @param browser a Playwright browser
 * @param options `saved`: what localStorage holds before the app starts; `scripts`: files of this
 *   folder that every page loads first
 */
export async function openApp(
  browser,
  { url, path = '/', width, height, phoneTheme = 'dark', saved = {}, signedIn = false, scripts = [] }
) {
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: phoneTheme,
    locale: 'fi-FI',
  });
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
  for (const script of scripts) {
    await context.addInitScript({ path: fileURLToPath(new URL(script, import.meta.url)) });
  }

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error.message ?? error)));

  const values = { ...saved };
  if (signedIn) {
    const expires_at = Math.floor(Date.now() / 1000) + SESSION.expires_in;
    values['sb-127-auth-token'] = JSON.stringify({ ...SESSION, expires_at });
  }
  if (Object.keys(values).length > 0) {
    // On an empty page first: opening the app twice cuts off its first requests, and Safari
    // reports those as script errors.
    await page.goto(`${url}/blank`);
    await page.evaluate((all) => {
      for (const key of Object.keys(all)) localStorage.setItem(key, all[key]);
    }, values);
  }
  await page.goto(url + path);

  /** Waits for something in the page; false when it does not come. */
  const appears = (condition, argument) =>
    page.waitForFunction(condition, argument, { timeout: 15_000 }).then(
      () => true,
      () => false
    );
  return { page, errors, appears, close: () => context.close() };
}
