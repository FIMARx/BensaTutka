<div align="center">
  <a href="https://bensatutka.fi">
    <img src="public/icon.svg" alt="BensaTutka logo" width="88" height="88" />
  </a>

  <h1>BensaTutka</h1>

  <p>
    <strong>Suomen älykäs polttoaineen hintatutka — Smart Fuel Price Radar for Finland</strong>
  </p>

  <p>
    <a href="https://bensatutka.fi">
      <img src="https://img.shields.io/badge/Live-bensatutka.fi-FF6B00?style=flat-square" alt="Live site bensatutka.fi" />
    </a>
    <a href="https://github.com/FIMARx/BensaTutka/actions/workflows/ci.yml">
      <img src="https://github.com/FIMARx/BensaTutka/actions/workflows/ci.yml/badge.svg" alt="CI & Deploy" />
    </a>
    <img src="https://img.shields.io/badge/Stations-1%2C495%20in%20Finland-10B981?style=flat-square" alt="1,495 Finnish stations" />
    <img src="https://img.shields.io/badge/Languages-FI%20%7C%20EN-3B82F6?style=flat-square" alt="Finnish and English" />
  </p>

  <p>
    <a href="https://bensatutka.fi"><strong>Open bensatutka.fi</strong></a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/issues/new/choose">Report a Bug</a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/discussions">Ideas &amp; Discussion</a>
  </p>
</div>

---

## Why BensaTutka?

A pump that is 3 cents cheaper per liter across town often costs **more** once you count the fuel burned driving there and back. **BensaTutka** calculates the **real net cost** of filling up your specific car across nearly **1,500 active Finnish stations** (Neste, Neste Express, ABC, St1, and SEO) — combining live driver-reported prices, round-trip detour fuel burn, winter consumption, and Finnish loyalty discounts.

> **Suomeksi:** BensaTutka etsii aidosti halvimman tankkauspaikan (95E10, 98E5, Diesel, RE85) huomioiden autosi kulutuksen, talvikelin (+12 %), kiertotien polttoainekulut sekä kanta-asiakasedut (St1 Way, Neste, K-Plussa, ABC S-Bonus ja SEO).

---

## Key Features

| Feature | What it does |
| --- | --- |
| **True Net-Savings Ranking** | Ranks stations by actual fill-up bill + round-trip fuel burn (and optional driving-time value) so you avoid "detour traps". |
| **Finnish Loyalty Math** | Live net pricing for **St1 Way**, **Neste App + stackable K-Plussa**, **ABC Tankkausbonus (1–5%) + S-Etukortti Visa Maksutapaetu (+0.5%)**, and **SEO**. |
| **Fast Inline Price Updates & OCR** | Update 95E10, 98E5, Diesel, and RE85 on one screen with 4-digit auto-advance (`1899 → 1,899`), quick cent steppers, or on-device camera pylon OCR (`Tesseract.js`). |
| **Price Hike Radar** | Tracks local price trends, calculates Finland's live weekly price rhythm from real reports, and warns when nearby chains start hiking prices. |
| **Highway Route Finder** | Plans Finnish road routes (OSRM) and finds the best net-savings fuel stops along your corridor with configurable detour limits. |
| **Personal Garage & Fill-Up Log** | Multi-car garage with brand emblems, winter mode (+12% consumption), live 10 km detour break-even readout, and real measured L/100 km tracking. |
| **Driver Community & Anti-Troll** | Verified-email accounts with Cloudflare Turnstile, at-station GPS verification, explainable points history, weekly tasks, Station Crowns, and 10 rank leagues. |
| **Mobile-First PWA** | Installable on Android & iOS, native app handoff to **Waze**, **Google Maps**, and **Apple Maps**, light/dark auto theme, Easy Read mode, and WebGL/raster map fallback. |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS
- **Maps & Routing:** MapLibre GL (OpenFreeMap vector tiles + 3D buildings + satellite toggle), Leaflet raster fallback, OSRM routing, OpenStreetMap Nominatim
- **OCR:** On-device `Tesseract.js` pylon sign scanner
- **Backend:** Supabase (PostgreSQL, Row Level Security, RPCs, Realtime, Auth with email verification & Cloudflare Turnstile, Storage)
- **Hosting & CI:** Cloudflare Workers Static Assets + GitHub Actions (typecheck, Vitest unit suite, legacy browser build checks for iOS 15.4 / Chrome 105 / Firefox 115, and automated 208-screen mobile layout checks)

---

## Local Development

### Prerequisites
- Node.js 20+
- A Supabase project (optional for UI preview; required for live prices and driver accounts)

### Setup
1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/FIMARx/BensaTutka.git
   cd BensaTutka
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure your Supabase keys:
   ```bash
   cp .env.example .env.local
   ```
   Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (plus `VITE_TURNSTILE_SITE_KEY` if Cloudflare Turnstile is enabled in Supabase Auth).
3. Start the dev server:
   ```bash
   npm run dev
   ```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start local Vite development server |
| `npm run typecheck` | Run TypeScript (`tsc --noEmit`) |
| `npm test` | Run the Vitest unit test suite |
| `npm run build` | Typecheck and build production bundle in `dist/` |
| `npm run check:build` | Verify startup bundle budget (≤ 240 kB) and iOS 15.4 / Chrome 105 / Firefox 115 compatibility |
| `npm run deploy` | Build and deploy to Cloudflare Workers (`wrangler.jsonc`) |

---

## Contributing & Feedback

- **In the app:** Go to **Settings → Report a bug** (pre-fills build version and display settings with zero personal data).
- **Bug reports & station fixes:** Open an issue using the [GitHub issue templates](https://github.com/FIMARx/BensaTutka/issues/new/choose).
- **Ideas & roadmap discussion:** Join [GitHub Discussions](https://github.com/FIMARx/BensaTutka/discussions).
- **Guidelines & Security:** See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

---

<p align="center">
  Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Tiles by <a href="https://openfreemap.org/">OpenFreeMap</a> &amp; OpenMapTiles
</p>
