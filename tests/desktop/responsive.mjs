// Opens BensaTutka across tablet, laptop, and desktop viewports to catch header overlap,
// left nav rail clipping, horizontal overflow, ghost scrollbars, a11y issues, and low contrast.
//
//   PLAYWRIGHT_DIR=/tmp/pw npm run check:desktop [-- --page=lounge --dist=dist-phones]
//
import { loadPlaywright, openApp } from '../phones/open-app.mjs';
import { startStandIn } from '../phones/stand-in.mjs';

const { ENGINE = 'chromium', PORT = '4180' } = process.env;
const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

const STATION = '/asema/fi-n-404475753';
const LOWEST_CONTRAST = 4.5;
const BROWSERS = 2;
const AT_ONCE = 3;
const SCREEN_LIMIT_MS = 20_000;

const SCENARIOS = [
  // Tight tablet & laptop breakpoints (wide boundary 768px, short 13" laptop 620px, 6-fuel bar)
  { id: 'tablet-768-home-extrafuels', path: '/', w: 768, h: 1024, lang: 'fi', theme: 'dark', extraFuels: true },
  { id: 'tablet-768-home-light', path: '/', w: 768, h: 1024, lang: 'en', theme: 'light' },
  { id: 'tablet-768-ranks-fi', path: '/liiga', w: 768, h: 1024, lang: 'fi', theme: 'dark' },
  { id: 'laptop-1024-short-620', path: '/', w: 1024, h: 620, lang: 'fi', theme: 'dark' },
  { id: 'laptop-1024-home-extrafuels', path: '/', w: 1024, h: 768, lang: 'fi', theme: 'dark', extraFuels: true },
  { id: 'laptop-1280-home-extrafuels', path: '/', w: 1280, h: 800, lang: 'en', theme: 'light', extraFuels: true },

  // Full desktop 1440x900 across every major route
  { id: 'pc-1440-home-dark', path: '/', w: 1440, h: 900, lang: 'fi', theme: 'dark' },
  { id: 'pc-1440-home-light', path: '/', w: 1440, h: 900, lang: 'en', theme: 'light' },
  { id: 'pc-1440-station-dark', path: STATION, w: 1440, h: 900, lang: 'fi', theme: 'dark' },
  { id: 'pc-1440-station-light', path: STATION, w: 1440, h: 900, lang: 'en', theme: 'light' },
  { id: 'pc-1440-route-dark', path: '/reitti', w: 1440, h: 900, lang: 'fi', theme: 'dark' },
  { id: 'pc-1440-radar-light', path: '/tutka', w: 1440, h: 900, lang: 'en', theme: 'light' },
  { id: 'pc-1440-ranks-dark', path: '/liiga', w: 1440, h: 900, lang: 'fi', theme: 'dark' },
  {
    id: 'pc-1440-lounge-dark',
    path: '/baari',
    w: 1440,
    h: 900,
    lang: 'fi',
    theme: 'dark',
    saved: { 'bensatutka:lounge-rules-v1': 'accepted' },
  },
  {
    id: 'pc-1440-lounge-light',
    path: '/baari',
    w: 1440,
    h: 900,
    lang: 'en',
    theme: 'light',
    saved: { 'bensatutka:lounge-rules-v1': 'accepted' },
  },
  { id: 'pc-1440-lounge-rules', path: '/baari', w: 1440, h: 900, lang: 'fi', theme: 'dark' },
  { id: 'pc-1440-discounts-light', path: '/edut', w: 1440, h: 900, lang: 'en', theme: 'light' },
  { id: 'pc-1440-garage-extrafuels', path: '/auto', w: 1440, h: 900, lang: 'fi', theme: 'dark', extraFuels: true },
  { id: 'pc-1440-settings-light', path: '/asetukset', w: 1440, h: 900, lang: 'fi', theme: 'light' },
  { id: 'pc-1440-settings-dark-en', path: '/asetukset', w: 1440, h: 900, lang: 'en', theme: 'dark' },
  { id: 'pc-1440-driver-dark', path: '/kuski/Test_driver_one', w: 1440, h: 900, lang: 'fi', theme: 'dark' },
  { id: 'pc-1440-town-light', path: '/hinnat/helsinki', w: 1440, h: 900, lang: 'en', theme: 'light' },
  { id: 'pc-1440-privacy-dark', path: '/tietosuoja', w: 1440, h: 900, lang: 'fi', theme: 'dark' },
];

const wanted = option('page');
const scenarios = SCENARIOS.filter((s) => !wanted || s.id.includes(wanted));

/** Desktop & tablet layout, header, nav rail, ghost scrollbar, a11y, and contrast audit. */
function runDesktopChecks(minContrast) {
  const findings = [];
  const MAP = '.maplibregl-map,.bt-raster';
  const scope = document.querySelector('dialog[open]') ?? document.body;

  const isVis = (el) => {
    if (!el || el.closest('[aria-hidden="true"]') || el.closest(MAP)) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility === 'visible' && parseFloat(s.opacity) > 0.05;
  };

  const labelOf = (el) =>
    `${el.tagName.toLowerCase()} "${(
      el.getAttribute('aria-label') ||
      el.innerText ||
      el.getAttribute('placeholder') ||
      el.id ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 36)}"`;

  // 1. Document horizontal overflow
  if (document.scrollingElement.scrollWidth > innerWidth + 1) {
    findings.push(`document overflows horizontally (${document.scrollingElement.scrollWidth} > ${innerWidth})`);
  }

  // 2. Sideways-scrolling vertical panels
  for (const el of scope.querySelectorAll('*')) {
    if (!isVis(el) || el.tagName === 'TEXTAREA' || el.closest('[data-scroll-x]')) continue;
    const s = getComputedStyle(el);
    if (/auto|scroll/.test(s.overflowY) && !/auto|scroll/.test(s.overflowX)) {
      if (el.scrollWidth > el.clientWidth + 2) {
        findings.push(
          `vertical panel scrolls sideways (${el.scrollWidth} in ${el.clientWidth}px, ${String(el.className).slice(0, 50)})`
        );
      }
    }
  }

  // 3. Desktop top header overflow, clipping, wrapping, and pairwise button overlap
  const header = document.querySelector('header');
  if (header && isVis(header)) {
    const hr = header.getBoundingClientRect();
    if (header.scrollWidth > header.clientWidth + 2) {
      findings.push(`desktop header overflows horizontally (${header.scrollWidth} > ${header.clientWidth})`);
    }
    // Catch unsafe justify-center + overflow-x-auto (which pushes first item unreachable past left edge)
    for (const scroller of header.querySelectorAll('[data-scroll-x]')) {
      const sr = scroller.getBoundingClientRect();
      const firstChild = scroller.firstElementChild;
      if (firstChild && isVis(firstChild) && firstChild.getBoundingClientRect().left < sr.left - 2) {
        findings.push(`header scroll container clips first item past left edge: ${labelOf(firstChild)}`);
      }
    }
    const visibleHeaderRect = (el) => {
      let r = el.getBoundingClientRect();
      const scroller = el.closest('[data-scroll-x]');
      if (scroller && header.contains(scroller)) {
        const sr = scroller.getBoundingClientRect();
        const left = Math.max(r.left, sr.left);
        const right = Math.min(r.right, sr.right);
        if (right <= left + 1) return null;
        r = { left, right, top: r.top, bottom: r.bottom, height: r.height, width: right - left };
      }
      return r;
    };
    const headerBtns = [...header.querySelectorAll('button, a')]
      .filter(isVis)
      .map((el) => ({ el, rect: visibleHeaderRect(el) }))
      .filter((x) => x.rect !== null);
    for (const { el: b, rect: br } of headerBtns) {
      if (br.right > hr.right + 2 || br.left < hr.left - 2) {
        findings.push(`header item sticks outside header: ${labelOf(b)}`);
      }
      if (br.height > hr.height + 2) {
        findings.push(`header item taller than header (${Math.round(br.height)}px): ${labelOf(b)}`);
      }
    }
    for (let i = 0; i < headerBtns.length; i++) {
      const a = headerBtns[i].rect;
      for (let j = i + 1; j < headerBtns.length; j++) {
        const b = headerBtns[j].rect;
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 2 && oy > 2) {
          findings.push(
            `header buttons overlap: ${labelOf(headerBtns[i].el)} & ${labelOf(headerBtns[j].el)}`
          );
        }
      }
    }
  }

  // 4. Left navigation rail vertical fit (must not clip bottom items on short laptop screens)
  const navRail = [...document.querySelectorAll('nav')].find((n) => {
    const r = n.getBoundingClientRect();
    return isVis(n) && r.width < 140 && r.height > 260;
  });
  if (navRail) {
    const nr = navRail.getBoundingClientRect();
    const s = getComputedStyle(navRail);
    for (const b of [...navRail.querySelectorAll('button, a')].filter(isVis)) {
      const br = b.getBoundingClientRect();
      if (br.bottom > innerHeight + 2 && !/auto|scroll/.test(s.overflowY)) {
        findings.push(`nav rail clips ${labelOf(b)} below viewport (${Math.round(br.bottom)} > ${innerHeight})`);
      }
    }
    if (navRail.scrollHeight > navRail.clientHeight + 2) {
      findings.push(`left nav rail overflows vertically (${navRail.scrollHeight} > ${Math.round(nr.height)})`);
    }
  }

  // 5. Offscreen interactive controls & headings
  for (const el of scope.querySelectorAll('button,a,h1,h2,h3,input,select,textarea')) {
    if (!isVis(el) || el.closest('[data-scroll-x]') || el.closest('.no-scrollbar')) continue;
    const r = el.getBoundingClientRect();
    if (r.right > innerWidth + 2 || r.left < -2) {
      findings.push(`offscreen ${labelOf(el)} (x=${Math.round(r.left)}..${Math.round(r.right)}, vw=${innerWidth})`);
    }
  }

  // 6. Clipped button labels & ellipsis-truncated text (mirrors phone layout-check)
  for (const b of scope.querySelectorAll('button')) {
    if (!isVis(b) || b.closest('[data-may-cut]')) continue;
    if (b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflowX !== 'visible') {
      findings.push(`clipped button label: ${labelOf(b)} (${b.scrollWidth} > ${b.clientWidth})`);
    }
  }
  for (const el of scope.querySelectorAll('*')) {
    if (!el.innerText?.trim() || !isVis(el) || el.closest('[data-may-cut]')) continue;
    const style = getComputedStyle(el);
    const isCut =
      (style.textOverflow === 'ellipsis' && style.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) ||
      (style.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 1);
    if (isCut) {
      findings.push(`truncated text: "${el.innerText.replace(/\s+/g, ' ').trim().slice(0, 40)}"`);
    }
  }

  // 7. Empty textarea ghost scrollbars
  for (const ta of scope.querySelectorAll('textarea')) {
    if (!isVis(ta) || ta.value.trim().length > 0) continue;
    const oy = getComputedStyle(ta).overflowY;
    if (/auto|scroll/.test(oy) && ta.scrollHeight > ta.clientHeight + 1) {
      findings.push(`empty ${labelOf(ta)} shows a vertical scrollbar (${ta.scrollHeight} in ${ta.clientHeight}px)`);
    }
  }

  // 8. Accessibility: unlabeled icon buttons, unlabeled inputs, missing alt / broken images
  for (const b of scope.querySelectorAll('button')) {
    if (!isVis(b)) continue;
    const txt = (b.innerText || '').trim();
    const aria = (b.getAttribute('aria-label') || b.getAttribute('aria-labelledby') || '').trim();
    if (!txt && !aria) {
      findings.push(`unlabeled icon button (class="${String(b.className).slice(0, 40)}")`);
    }
  }
  for (const inp of scope.querySelectorAll('input,textarea,select')) {
    if (!isVis(inp) || (inp.tagName === 'INPUT' && inp.type === 'hidden')) continue;
    const hasLabel =
      Boolean(inp.labels?.length) ||
      Boolean(inp.getAttribute('aria-label')) ||
      Boolean(inp.getAttribute('aria-labelledby')) ||
      Boolean(inp.closest('label'));
    if (!hasLabel) findings.push(`unlabeled field: ${labelOf(inp)}`);
  }
  for (const img of scope.querySelectorAll('img')) {
    if (!isVis(img)) continue;
    if (!img.hasAttribute('alt')) findings.push(`image missing alt: ${String(img.getAttribute('src') || '').slice(0, 40)}`);
    if (img.complete && img.naturalWidth === 0) {
      findings.push(`broken image: ${String(img.getAttribute('src') || '').slice(0, 60)}`);
    }
  }

  // 9. Tiny text (<12px)
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode.data.trim();
    const p = walker.currentNode.parentElement;
    if (!t || !isVis(p) || p.closest('script,style,.visually-hidden,.sr-only')) continue;
    const fs = parseFloat(getComputedStyle(p).fontSize);
    if (fs < 12) findings.push(`text ${fs.toFixed(1)}px: ${t.slice(0, 30)}`);
  }

  // 10. Contrast check
  if (typeof window.lowContrast === 'function') {
    for (const c of window.lowContrast(minContrast)) {
      findings.push(`pale: ${c}`);
    }
  }

  return [...new Set(findings)];
}

async function checkScenario(browser, url, sc) {
  const label = `${sc.id} (${sc.w}x${sc.h} ${sc.lang}/${sc.theme})`;
  const app = await openApp(browser, {
    url,
    path: sc.path,
    width: sc.w,
    height: sc.h,
    phoneTheme: sc.theme,
    signedIn: true,
    saved: {
      bensatutka_v1_lang: JSON.stringify(sc.lang),
      bensatutka_v1_theme: JSON.stringify(sc.theme),
      ...(sc.extraFuels ? { 'bt:extraFuels': '1' } : {}),
      ...sc.saved,
    },
    scripts: ['./contrast.js', './layout-check.js'],
  });
  const failedAssets = [];
  app.page.on('response', (res) => {
    const resUrl = res.url();
    if (resUrl.startsWith(url) && !resUrl.endsWith('/sw.js') && res.status() >= 400) {
      failedAssets.push(`HTTP ${res.status()} ${resUrl.slice(url.length)}`);
    }
  });
  try {
    const { page, appears, errors } = app;
    if (!(await appears(() => document.querySelector('nav button, header button')))) {
      return [`${label}: the app does not start`];
    }
    const gotPrices = await appears(
      (start) => performance.getEntriesByType('resource').some((e) => e.name.startsWith(start)),
      `${url}/rest/v1/station_prices`
    );
    if (!gotPrices) return [`${label}: no prices requested from ${url}`];
    await page.waitForTimeout(1100);
    if (!(await appears(() => !document.querySelector('[data-part]')))) {
      return [`${label}: a lazy part of the page did not load`];
    }
    await page.waitForTimeout(250);

    const lines = await page.evaluate(runDesktopChecks, LOWEST_CONTRAST);
    return [
      ...lines.map((line) => `${label}: ${line}`),
      ...failedAssets.map((line) => `${label}: ${line}`),
      ...errors.map((e) => `${label}: script error: ${e.slice(0, 140)}`),
    ];
  } finally {
    await app.close();
  }
}

async function checkInTime(browser, url, sc) {
  const label = `${sc.id} (${sc.w}x${sc.h})`;
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve([`${label}: timed out after ${SCREEN_LIMIT_MS / 1000}s`]), SCREEN_LIMIT_MS);
  });
  const found = await Promise.race([
    checkScenario(browser, url, sc).catch((error) => [`${label}: check failed: ${error.message}`]),
    late,
  ]);
  clearTimeout(timer);
  return found;
}

const server = await startStandIn({ dist: option('dist') ?? 'dist-phones', port: Number(PORT) });
const engine = loadPlaywright()[ENGINE];
const findings = [];
const waiting = [...scenarios];

try {
  await Promise.all(
    Array.from({ length: Math.min(BROWSERS, Math.max(1, Math.ceil(scenarios.length / AT_ONCE))) }, async () => {
      const browser = await engine.launch();
      try {
        await Promise.all(
          Array.from({ length: AT_ONCE }, async () => {
            for (let sc = waiting.shift(); sc; sc = waiting.shift()) {
              findings.push(...(await checkInTime(browser, server.url, sc)));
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
console.log(
  findings.length
    ? `\n${findings.length} finding(s) on ${scenarios.length} desktop/tablet screens.`
    : `All ${scenarios.length} desktop/tablet screens fit.`
);
process.exit(findings.length ? 1 : 0);
