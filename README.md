<div align="center">
  <a href="https://bensatutka.fi">
    <img src="public/icon.svg" alt="BensaTutka logo" width="88" height="88" />
  </a>

  <h1>BensaTutka</h1>

  <p>
    <strong>Suomen älykäs polttoaineen hintatutka — Smart Fuel Price Radar for Finland &amp; Haaparanta</strong>
  </p>

  <p>
    <a href="https://bensatutka.fi">
      <img src="https://img.shields.io/badge/Live-bensatutka.fi-FF6B1A?style=flat-square" alt="Live site bensatutka.fi" />
    </a>
    <a href="https://github.com/FIMARx/BensaTutka/actions/workflows/deploy.yml">
      <img src="https://github.com/FIMARx/BensaTutka/actions/workflows/deploy.yml/badge.svg" alt="CI & Deploy" />
    </a>
    <img src="https://img.shields.io/badge/Stations-1%2C723%20(FI%20%2B%20SE)-10B981?style=flat-square" alt="1,723 stations across Finland and Haaparanta" />
    <img src="https://img.shields.io/badge/Fuels-7%20Grades-F59E0B?style=flat-square" alt="7 fuel grades" />
    <img src="https://img.shields.io/badge/Languages-FI%20%7C%20EN-3B82F6?style=flat-square" alt="Finnish and English" />
    <img src="https://img.shields.io/badge/Ads%20%26%20Trackers-Zero-64748B?style=flat-square" alt="Zero ads and zero trackers" />
  </p>

  <p>
    <a href="https://bensatutka.fi"><strong>Open bensatutka.fi</strong></a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/issues/new/choose">Report a Bug</a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/discussions">Ideas &amp; Discussion</a>
    ·
    <a href="CONTRIBUTING.md">Contribute</a>
  </p>
</div>

---

## Why BensaTutka?

A pump that is 3 cents cheaper per liter across town often costs **more** once you count the fuel burned driving there and back. **BensaTutka** calculates the **true net cost** of filling up your specific car across **1,723 stations** in Finland and Haaparanta (Sweden) — combining live driver-reported prices, round-trip detour fuel burn, winter consumption, Finnish loyalty discounts, and real-time oil market trends — completely free, with **zero ads and zero tracking**.

> **Suomeksi:** BensaTutka laskee todellisen tankkaushinnan omalla autollasi (kulutus, talvikeli +12 %, kiertotien polttoaine, kanta-asiakasedut) yli **1 700 asemalla** Suomessa ja Haaparannassa. Mukana kaikki 7 polttoainetta (**95E10, 98E5, Diesel, RE85, HVO-biodiesel, Biokaasu ja Polttoöljy**), hintatutka ja Brent-raakaöljyvertailu, reittihaku, oma tankkauspäiväkirja sekä live-Bensabaari.

---

## What It Does

### Fuel Intelligence & Market Data
| Feature | Details |
| --- | --- |
| **True Net-Savings Ranking** | Ranks stations by actual fill-up bill + round-trip detour fuel burn (and optional driving-time value) so you skip "detour traps". |
| **Finnish Loyalty Math** | Live net pricing for **St1 Way**, **Neste App + stackable K-Plussa**, **ABC Tankkausbonus (1–5%) + S-Etukortti Visa Maksutapaetu (+0.5%)**, and **SEO**. |
| **All 7 Fuel Grades** | **95E10**, **98E5**, **Diesel**, **RE85**, **HVO Biodiesel (Neste MY)**, **CNG / Biogas**, and **Fuel Oil (LPO / Polttoöljy)** — with CNG-only stations cleanly isolated from petrol/diesel rankings. |
| **Haaparanta Border Stations + Live SEK → €** | Includes **OKQ8**, **Preem**, **INGO**, and **St1** in Haaparanta with a built-in live **ECB SEK → € converter** right inside the report modal. |
| **30-Day Price Charts & Brent Crude Benchmark** | Interactive 30-day dual line chart per station plus live **Brent crude oil (`BZ=F`, €/barrel & 30d trend)** vs. Finnish pump averages in Radar. |
| **Price Hike Radar** | Detects nearby chain hikes in real time, tracks Finland's weekly price rhythm from real reports, and highlights cheapest holdouts before prices jump. |
| **Highway Route Finder & Trip Splitter** | Quick Finnish highway corridors (**Vt 1–9, Kehä III**) and custom OSRM routes with configurable detour limits and a built-in passenger trip-cost splitter. |

### Fast Price Reporting (No Login Required)
- **Guest or Signed-In:** Anyone can report prices without an account; signed-in drivers earn XP, streaks, Station Crowns, and rank leagues.
- **1-Hand Thumb Reporting:** Instant `−5 / −1 / +1 / +5 snt` cent steppers right on the active fuel row plus 4-digit auto-advance (`1899 → 1,899`).
- **Voice Price Dictation (`FI / EN`):** Continuous listening with a 1-tap `FI / EN` toggle, accented Finnish phonetic tolerance, split compound numbers (`"diesel kaksi euroa viisitoista senttiä"` → `2.150`), and multi-alternative scoring.
- **On-Device Camera Pylon OCR:** Snap a price sign directly in the browser with `Tesseract.js` — images never leave your device.
- **Official Brand Icons Everywhere:** Crisp vector & official logos for **St1, Neste, ABC, SEO, Gasum, Gulf, BIG Biokaasu, Kärkkäinen, Ritoil, ESE, Tarmo, OKQ8, Preem, INGO, and Circle K**.

### Garage, Community & Power-User Freedom
- **Personal Garage & Fill-Up Log:** Multi-car garage with brand emblems, winter mode (+12% consumption), live 10 km detour break-even readout, real measured L/100 km, and **CSV import/export** (compatible with **Tankkaus.com**).
- **Driver Lounge (`Bensabaari`):** Live Realtime community chat with online driver count, `@handle` mentions + autocomplete, nearby station price cards, quoted replies, pinned notices, and anti-spam moderation.
- **Public Driver Profiles & Gamification:** Shareable `/kuski/<handle>` profiles with rank badges (Top #1–#100, 10 rank tiers), social links, Station Crowns, weekly tasks, and explainable XP history.
- **Full Appearance Customizer:** Preset themes, custom accent color picker, light/dark/system mode, typography selector (system & custom fonts), button/card corner radius, and Easy Read mode.
- **Mobile-First PWA:** Installable on Android & iOS, direct native navigation handoff to **Waze**, **Google Maps**, and **Apple Maps**, WebGL 3D vector map + automatic Leaflet raster fallback.

---

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript 5, Vite 8, Tailwind CSS 4
- **Maps & Routing:** MapLibre GL (OpenFreeMap vector tiles, 3D buildings, satellite toggle), Leaflet raster fallback, OSRM routing, OpenStreetMap Nominatim
- **On-Device OCR & Voice:** `Tesseract.js` 7 + Web Speech API with custom bilingual Finnish/English parser
- **Backend:** Supabase (PostgreSQL, Row Level Security, RPCs, Realtime, Auth with Cloudflare Turnstile & Resend custom SMTP at `noreply@bensatutka.fi`, Storage)
- **Edge & SEO:** Cloudflare Workers Static Assets (`worker/index.ts`) providing SSR HTML price tables & city landing pages (`/kaupunki/<city>`), edge-cached `/api/market` (6h cache for live Brent crude + ECB FX), and security headers
- **CI/CD:** GitHub Actions ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)) running grammar, i18n, typecheck, 422 unit tests, bundle/legacy-browser checks, local Worker smoke tests (21 endpoints), and automated Cloudflare Workers deployment

---

## Local Development

### Prerequisites
- Node.js 20+
- A Supabase project *(optional for UI preview; required for live prices, chat, and driver accounts)*

### Quick Start
1. Clone and install dependencies:
   ```bash
   git clone https://github.com/FIMARx/BensaTutka.git
   cd BensaTutka
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure your environment:
   ```bash
   cp .env.example .env.local
   ```
   Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (plus `VITE_TURNSTILE_SITE_KEY` if Cloudflare Turnstile is enabled in Supabase Auth).
3. Start the development server:
   ```bash
   npm run dev
   ```

### Scripts & Quality Gates

| Command | Description |
| --- | --- |
| `npm run dev` | Start local Vite dev server |
| `npm run typecheck` | Run TypeScript compiler (`tsc --noEmit`) |
| `npm test` | Run Vitest unit & guideline test suite (72 files, 422 tests) |
| `npm run build` | Typecheck and build production bundle in `dist/` |
| `npm run check:build` | Enforce startup bundle budget (≤ 240 kB) and iOS 15.4 / Chrome 105 / Firefox 115 compatibility |
| `npm run check:finnish` | Audit Finnish UI copy for natural grammar |
| `npm run check:i18n` | Verify zero Finnish string leaks in the English UI |
| `npm run check:phones` | Run automated Playwright layout & touch-target audit across phone viewports |
| `npm run check:desktop` | Run automated Playwright responsive & ellipsis truncation audit across tablet/desktop viewports |
| `npm run smoke` | Run 21-point live/local Cloudflare Worker smoke check (SSR, `/api/market`, SEO, headers) |
| `npm run deploy` | Build and deploy to Cloudflare Workers (`wrangler.jsonc`) |

---

## Contributing & Security

- **In the app:** Open **Settings → Report a bug** (pre-fills build version and display settings with zero personal data).
- **Bugs & station fixes:** Open an issue via the [GitHub issue templates](https://github.com/FIMARx/BensaTutka/issues/new/choose).
- **Ideas & feedback:** Join [GitHub Discussions](https://github.com/FIMARx/BensaTutka/discussions) or email `bensatutka@gmail.com`.
- **Guidelines:** See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md).

---

<p align="center">
  Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Tiles by <a href="https://openfreemap.org/">OpenFreeMap</a> &amp; OpenMapTiles · FX rates by <a href="https://www.frankfurter.app/">ECB / Frankfurter</a>
</p>
