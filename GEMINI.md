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

### 26 December 2026: whole-sign checks and points you can understand (part 2b and 2c)

This version needs the database file `docs/database/2026-12-26-phase-2b.sql`. It is built and tested on
the branch `phase-2b` and goes live together with that database file after the owner says yes.

| Change | Why | Where |
|---|---|---|
| Quiet at-station detection | Knows when the driver stands within 150 m under 15 km/h (plus a 30-minute stop grace in memory only) without opening anything while driving. | `engine/atStation.ts`, `hooks/useAtStation.ts`, `App.tsx` |
| One question for the whole price sign | Replaces thumbs and the old report dialog with `check_prices`: "All are right" in one tap at the station, per-fuel −5/−1/+1/+5 cent steppers, photo OCR review, and "wrong" reporting. | `engine/priceCheck.ts`, `components/PriceCheckDialog.tsx`, `StationDetailPanel.tsx` |
| Offline queue for checks | Saves answers only on `no_answer` (max 10, up to 30 min old) and sends them sequentially with `p_seen_at` once back online; clears on sign-out. | `engine/checkQueue.ts`, `services/storage.ts`, `App.tsx` |
| Explainable points & `/pisteet` history | Celebration lists every earned line and waiting/daily-limit notes (never "+0 XP"). New lazy `/pisteet` page under "Me" shows the last 50 `xp_events` (counted, waiting, lapsed, taken back). | `engine/points.ts`, `components/PointsView.tsx`, `ConfettiBurst.tsx`, `MeView.tsx`, `engine/appAddress.ts` |
| Weekly tasks & new level curve | Replaces unpaid daily quests with the 3 server tasks from `my_weekly_tasks`. `xpRequiredForLevel` is `round(50 × (level − 1)^1.6)`; `RANK_TIERS` unchanged. | `CommunityView.tsx`, `engine/gamification.ts`, `services/bensatutkaDb.ts` |
| Doubtful prices, `checkedAt` ages & simplified pauses | `status === 'disputed'` prices are grey with "Check the sign", excluded from best deal and price comparisons. Ages read `checkedAt`. Reporting pauses depend only on `restricted_until`. All old fixed XP promises removed. | `engine/fuelMath.ts`, `engine/priceLevel.ts`, `engine/moderation.ts`, `StationCard.tsx`, `StationDetailPanel.tsx`, `mapPins.ts` |

### 26 December 2026: public driver profiles (part 4)

This version needs `docs/database/2026-12-26-phase-4-profiles.sql`, which was applied to the live
database on 26 December 2026 (`bensatutka_phase_4_profile_tables`, `bensatutka_phase_4_profile_rpcs`,
and `bensatutka_phase_4_profile_rpcs_fix`).

| Change | Why | Where |
|---|---|---|
| Public driver pages at `/kuski/<handle>` | Drivers can tap any name on the weekly board or share their own link. Shows avatar, league, level, XP, accuracy, streak, counts, 4-star badges, and optional bio/town/car/socials — never stations visited, GPS, email, or fill-up logs. | `engine/driverProfile.ts`, `components/DriverProfileView.tsx`, `engine/appAddress.ts`, `components/pages.ts` |
| Anti-spam bio & 9 safe social links | Bio ≤ 160 chars with no URLs; up to 5 usernames from 9 allowed platforms (Instagram, TikTok, X, YouTube, Discord, Snapchat, Threads, Facebook, Bluesky). Public social links unlock after 5 confirmed checks. | `engine/driverProfile.ts`, `DriverProfileView.tsx`, `save_driver_page` RPC |
| Report & block drivers | Signed-in drivers can report abusive/spam profiles (3 distinct reporters auto-hide bio & socials) and block drivers so they disappear from the weekly leaderboard. | `driver_reports`, `driver_blocks`, `CommunityView.tsx`, `DriverProfileView.tsx` |
| GDPR data export | Signed-in drivers can download all their own data (profile, reports, garage, fill-up logs, XP events, blocks) as JSON from Settings. | `SettingsView.tsx`, `export_my_data` RPC |

### 26 December 2026: completing the full "Better than Tankille" plan (1c, 3, 4, 5, 6, 7)

All remaining software phases were applied to the live Supabase project (`sjzeryozowycmjaiewdi`) and deployed together on 26 December 2026:

| Change | Why | Where |
|---|---|---|
| Self-hosted Barlow + DM Sans fonts (1c) | Removes Google Fonts third-party requests while staying non-blocking (`public/fonts/`). | `public/fonts/`, `index.html` |
| Delete account, Privacy/Terms, bad-word filter & 90-day anonymization (4) | Full GDPR compliance (`delete-account` Edge Function, `/tietosuoja`, `/ehdot`, `private.contains_blocked_word`, weekly `pg_cron` 90-day report anonymization). | `LegalView.tsx`, `SettingsView.tsx`, `driverProfileDb.ts`, `delete-account` Edge Function |
| Weekly leagues & opt-in town boards (3) | Monday-resetting groups of ≤ 20 drivers, top 30% promote / bottom 30% demote, Master+ confirmed-only XP, hourly `pg_cron` week closing, opt-in town leaderboards. | `engine/leagues.ts`, `services/leaguesDb.ts`, `CommunityView.tsx`, `leagues`/`league_entries` tables |
| Cloudflare Worker `/api/prices.json`, dynamic OG previews, 14-day history, cluster min-price, `'Other'` brand & station suggestions (5) | Eliminates the 200-connection Supabase Realtime ceiling via 60s edge-cached `/api/prices.json`, adds dynamic SVG social preview cards & SEO meta for `/asema/*`, `/kuski/*`, `/hinnat/*`, per-change station history, independent stations, community corrections, and `scripts/sync-osm-stations.mjs`. | `worker/index.ts`, `wrangler.jsonc`, `VectorMap.tsx`, `StationHistoryCard.tsx`, `StationSuggestDialog.tsx`, `useLivePrices.ts` |
| Background Web Push alerts (6) | Reaches phones even when the app is closed via `push_devices`, `alert_rules`, `send-alerts` Edge Function (5-min `pg_cron` + `pg_net`), quiet hours 22–07, max 2/day, iOS 16.4+ guide. | `public/sw.js`, `services/pushAlertsDb.ts`, `RadarView.tsx`, `send-alerts` Edge Function |
| Town freshness bar, `/hinnat/<town>` SEO pages & verified station-owner RPC (7) | Shows live 24h freshness bar per town, dedicated SEO town pages (`/hinnat/helsinki`, `/hinnat/jyvaskyla`, etc.) in `sitemap.xml`, and `submit_verified_station_price` ready for station owners / official register. | `engine/townFreshness.ts`, `TownPricesView.tsx`, `public/sitemap.xml` |
| Power-user appearance customizer | Users can pick quick theme vibes, 8 accent colors + any custom hex color (WCAG ≥ 4.5:1 auto-adjusted), 7 surface moods (incl. AMOLED, Midnight Blue, Pink/Sakura, Forest, Violet, Warm), 5 font presets + any custom device font, and 5 corner roundness scales (`sharp` → `pill`) with zero-flash boot and zero startup bundle overhead. | `engine/appearance.ts`, `components/AppearanceCustomizer.tsx`, `SettingsView.tsx`, `index.html` |

A full technical handoff report for review (every commit, live Supabase migration, Edge Function, Cloudflare Worker route, test result, and remaining owner decisions) is written at `docs/reports/2026-12-26-handoff-to-claude.md`.

## What comes next

The owner approved a plan in several phases: phones first, then voting and points, leagues, driver
profiles, map and stations, alerts. Phase 1 is built except for two things:
the fonts still come from Google instead of our own server, and nobody has tried the app on real
phones yet.

- The whole plan: `docs/superpowers/specs/2026-12-25-better-than-tankille-design.md`
- Phase 1, task by task, with ticks for what is done:
  `docs/superpowers/plans/2026-12-25-phase-1-phones.md`
- Phase 2, task by task: `docs/superpowers/plans/2026-12-25-phase-2-votes-and-points.md`. Part 2a is
  live. Parts 2b (`docs/database/2026-12-26-phase-2b.sql`) and 2c (branch `phase-2b`) are built and
  verified, ready to apply and push together once the owner says yes.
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
