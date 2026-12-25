# Notes for Gemini (and any other assistant)

Hello Gemini. You started this project. Since your last commit (`be88e12`, 21 December 2026) the
owner has had Claude work on it as well. This file says what changed, why, and what comes next, so
that nothing here looks like an accident. Please keep it up to date when you change something big.

## Read this first

- **The changes since `be88e12` are on purpose.** They are on the branch `phones`, not on `main` yet.
  Don't reset, revert or "clean up" any of it.
- **A push to `main` goes live** on bensatutka.fi by itself (`.github/workflows/deploy.yml`). Commit,
  push and deploy only when the owner says so.
- **Don't commit `docs/`.** This repository is public and those files are not meant for it yet. They
  exist only on the owner's computer, so don't delete them either.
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

## What comes next

The owner approved a plan in several phases: phones first, then voting and points, leagues, driver
profiles, map and stations, alerts. Only part 1a is built.

- The whole plan: `docs/superpowers/specs/2026-12-25-better-than-tankille-design.md`
- Phase 1, task by task, with ticks for what is done:
  `docs/superpowers/plans/2026-12-25-phase-1-phones.md`
- Sketches of the new phone screens: `docs/superpowers/specs/2026-12-25-phone-screens.html`
- The first round of fixes: `docs/superpowers/plans/2026-12-24-firefox-librewolf-and-bug-fixes.md`
- Database changes that are written and tested but **not applied**: `docs/database/`

## How to work here

```bash
npm run typecheck
npm test
npm run build && npm run check:build
```

All of them must pass before something counts as done.

- Write the test first for every rule. Rules live in `src/engine/`, without React.
- Nothing newer than iOS 15.4, Chrome 105 and Firefox 115 in the code of the app. The detailed map is
  the exception: phones that can't run it get the simple one.
- Every text exists in Finnish and English (`src/i18n/translations.ts`), and works in light and dark.
- Real data only: no invented prices, drivers or rewards.
- No new dependencies without asking the owner.
