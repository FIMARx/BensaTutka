# Notes for Gemini (and any other assistant)

Hello Gemini. You started this project. Since your last commit (`be88e12`, 21 December 2026) the
owner has had Claude work on it as well. This file says what changed, why, and what comes next, so
that nothing here looks like an accident. Please keep it up to date when you change something big.

## Read this first

- **Going on with the work? Follow `docs/gemini-tutorial.md`,** one step at a time. It says what to
  build next, how to check it and when to ask the owner.
- **The changes since `be88e12` are on purpose** and live, except what is on the branch `phase-2b`.
  Don't reset, revert or "clean up" any of it.
- **A push to `main` goes live** on bensatutka.fi by itself (`.github/workflows/deploy.yml`). Commit,
  push and deploy only when the owner says so.
- **Don't commit `docs/`.** This repository is public and those files are not meant for it yet. They
  exist only on the owner's computer, so don't delete them either. The same goes for `.tools/`.
- **The live database is real.** Look, but change nothing without the owner's OK. Never run
  `supabase db reset`, never touch `.env.staging` or `.env.production`.
- No prices at all? The Supabase project is sometimes paused on purpose. Ask before you treat it as
  a bug.

## What changed, and why

### 24–25 December 2026: Firefox, LibreWolf and bugs

The owner reported that the app was broken in Firefox and LibreWolf and had many bugs.

| Change | Why | Where |
|---|---|---|
| Two maps instead of one | LibreWolf has WebGL off, so MapLibre can't start there. The app then shows a simple Leaflet map. `?map=simple` forces it, `?map=full` goes back. | `FuelMap.tsx` chooses, `VectorMap.tsx`, `RasterFallbackMap.tsx`, `engine/mapEngine.ts` |
| Leaflet is a new dependency | for the simple map | `package.json` |
| The app waits for the server's answer | It used to celebrate reports, votes and points that the server had refused. | `engine/serverMessages.ts`, `services/bensatutkaDb.ts` |
| A lost connection is shown and retried | It used to look as if nobody had reported any prices. | `ConnectionNotice.tsx`, `engine/autoRefresh.ts`, `hooks/useLivePrices.ts` |
| Days and weeks follow Finnish time | The server counts that way. | `engine/finnishTime.ts` |
| Quests, crowns and badges promise no points | The server doesn't pay them. `SERVER_PAYS_BONUS_XP` turns it back on. | `engine/gamification.ts` |
| `App.tsx` got smaller | Rules that can be tested moved into small files. | `src/engine/`, `src/hooks/`, `src/services/` |

Outside the code: HTTP/3 is switched off in Cloudflare for bensatutka.fi, because connections stalled
in Firefox.

### 25 December 2026: older phones (part 1a of the big plan)

On iPhones before iOS 17.5 and on Android 7 the app showed black text on a black page.

| Change | Why | Where |
|---|---|---|
| The build aims at iOS 15.4, Chrome 105 and Firefox 115 | `esnext` left `light-dark()` colours in the CSS, which older phones ignore. The source still uses `light-dark()`; the build translates it. | `vite.config.ts` |
| The theme is chosen with `<html data-theme="dark">` | `:has()` is unknown to Firefox 115. No attribute means: follow the phone. The `color-scheme` meta tag stays, the bot check reads it. | `index.html`, `App.tsx`, `index.css` |
| The frame of the app is `.bt-frame` | It replaces `h-dvh`, which Chrome 105 doesn't know. | `index.css`, `App.tsx` |
| One helper for time limits | `AbortSignal.any()` and `.timeout()` are missing on older phones and broke the place search. | `services/limitSignal.ts` |
| Tailwind only looks in `src/` | It also turned words from notes and tests into CSS. | `index.css`, first lines |
| `npm run check:build` | Finds code in `dist/` that is too new for those phones. | `scripts/check-build.mjs` |
| New GitHub job "Old phone browsers" | Opens the app in real old browser engines. Nothing deploys unless it passes. | `tests/phones/`, `deploy.yml` |

### 25 December 2026: the new phone layout (part 1b)

The phone view was a shrunken computer view: tiny texts and buttons, half the height gone when the
phone lay on its side, and Back left the app. Computers keep their layout.

| Change | Why | Where |
|---|---|---|
| Three layouts: `wide:` (computer, tablet), `sideways:` (phone on its side), and the default (phone upright) | `md:` only knew the width, so a phone on its side counted as a computer. Don't use `md:` for the frame any more. | `engine/layout.ts`, `hooks/useLayout.ts`, first lines of `index.css` |
| Every page and station has an address, and Back closes one thing at a time | `/reitti`, `/liiga`, `/mina`, `/auto`, `/edut`, `/tutka`, `/asetukset`, `/asema/<id>`. Change pages only through `go(...)`, open dialogs only through `useModalDialog`. | `engine/appAddress.ts`, `engine/placeStore.ts`, `hooks/useAppPlace.ts` |
| Map with a sheet, five buttons, search on top | Everything within reach of the thumb. The old map/list switch is gone. | `PhoneSheet.tsx`, `PhoneNav.tsx`, `PhoneTopBar.tsx`, `MeView.tsx`, `engine/sheetSnap.ts` |
| Both maps know what lies over them | A chosen station moves to the middle of the visible part. | `engine/mapCover.ts` |
| Pins say cheap, expensive or old | Star, green, ▲ and dashes, so colour is not the only sign. | `engine/priceLevel.ts`, `engine/pinSpacing.ts`, `mapPins.ts` |
| A price older than 72 hours is never the best choice | It is too uncertain to send a driver there. | `canBeBest` in `engine/fuelMath.ts` |
| Texts have at least 12 px, buttons 44 px, fields 16 px, contrast 4.5:1 | One rule for phones in `index.css`. For text in the accent colour use `--accent-text`, for text on it `--on-accent`. | `index.css` |
| `npm run check:phones` | Opens every page on six phone sizes and lists what does not fit. Also runs on GitHub. | `tests/phones/sizes.mjs` |

### 25 December 2026: faster start, map choice, installing (part 1c)

| Change | Why | Where |
|---|---|---|
| Pages and forms are files of their own | The start shrank from 345 to 233 kB. Add a new page to `PAGES` and show it with `LazyTab` or `LazyDialog`; don't import it in `App.tsx`. `npm run check:build` fails above 240 kB. | `components/pages.ts`, `components/LazyTab.tsx`, `engine/loadable.ts` |
| The station list loads beside the app | It is `null` until it has arrived. | `data/stationStore.ts`, `vite.config.ts` |
| The other pages load in the background after 3 seconds | Then they open at once, also offline. Not on phones that save data. | `services/loadAhead.ts`, `public/sw.js` |
| Icons lose two of their six drawings in the build | The app doesn't use `thin` and `light`. | `scripts/icon-weights.mjs` |
| No blur on phones | It is slow behind a moving map. Use `wide:backdrop-blur-…`. | `index.css`, components |
| Weak and old phones and slow connections start with the simple map | The rules are in `chooseMap`. `?map=full` and "Load the full map" are remembered. | `engine/mapEngine.ts`, `FuelMap.tsx` |
| "Me" offers to install the app | A button in Chrome, the two steps in words on iPhones, nothing when it is installed. | `engine/install.ts`, `hooks/useInstall.ts`, `MeView.tsx` |
| PNG icons for the home screen | Drawn from `icon.svg` with `node scripts/make-icons.mjs`. | `public/icons/`, `manifest.webmanifest` |

### 25 December 2026: prices and crowns without names (part 2a)

This version needs the database file `docs/database/2026-12-25-phase-2a.sql`. It was applied to the live
database on 25 December 2026, before the app.

| Change | Why | Where |
|---|---|---|
| Prices and crowns name no driver | Where somebody fills up is their own business. A price only knows its report (`reportId`), a crown only its league. Never show a name next to a station. | `types/fuel.ts`, `engine/gamification.ts`, `StationDetailPanel.tsx` |
| Ranks, crowns and price history come from three functions of the database | `weekly_board`, `station_crowns`, `recent_prices`. The app no longer reads the tables of other drivers. The rule for crowns moved there too, so `stationMayors.ts` is gone. | `services/bensatutkaDb.ts` |
| The ranking list is a few hours behind and has no town list | On purpose. The driver's own number is always up to date. Towns come back in phase 3, for drivers who agree to it. | `CommunityView.tsx` |
| Prices are read with `select('*')` | A column that is missing must not cost all prices. | `services/bensatutkaDb.ts` |
| Leagues have the same limits in the app and in the database | Change `RANK_TIERS` and both functions together; a test watches the numbers. | `engine/gamification.test.ts` |

## What comes next

The owner approved a plan in several phases: phones first, then voting and points, leagues, driver
profiles, map and stations, alerts. Phase 1 is built except for two things:
the fonts still come from Google instead of our own server, and nobody has tried the app on real
phones yet.

- The whole plan: `docs/superpowers/specs/2026-12-25-better-than-tankille-design.md`
- Phase 1, task by task, with ticks for what is done:
  `docs/superpowers/plans/2026-12-25-phase-1-phones.md`
- Phase 2, task by task: `docs/superpowers/plans/2026-12-25-phase-2-votes-and-points.md`. Part 2a is
  live. The new rules for points (2b) are built and tested as `docs/database/2026-12-26-phase-2b.sql`,
  but **not applied**: they go live together with the new question at the station (2c), which comes next.
- Sketches of the new phone screens: `docs/superpowers/specs/2026-12-25-phone-screens.html`
- The first round of fixes: `docs/superpowers/plans/2026-12-24-firefox-librewolf-and-bug-fixes.md`
- Database changes: `docs/database/`. The first line of each file says whether it was applied. Their
  tests run on a copy: `docs/database/tests/`

## How to work here

```bash
npm run typecheck
npm test
npm run build && npm run check:build
```

All of them must pass before something counts as done. After changes to the look also
`npm run check:phones`; the first lines of `tests/phones/sizes.mjs` say what it needs.

- Write the test first for every rule. Rules live in `src/engine/`, without React.
- Nothing newer than iOS 15.4, Chrome 105 and Firefox 115 in the code of the app. The detailed map is
  the exception: phones that can't run it get the simple one.
- No `bg-[var(--…-soft)]/55`: Chrome 105 and Safari 15 ignore the `/55` and paint the whole tint. Use a
  `-faint` colour from `index.css`; `tests/tints.test.mjs` watches this.
- Every text exists in Finnish and English (`src/i18n/translations.ts`), and works in light and dark.
- Real data only: no invented prices, drivers or rewards.
- No new dependencies without asking the owner.
