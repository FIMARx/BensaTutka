<div align="center">
  <a href="https://bensatutka.fi">
    <img src="public/icon.svg" alt="BensaTutka logo" width="92" height="92" />
  </a>

  <h1>BensaTutka</h1>

  <p>
    <strong>Smart Fuel &amp; EV Fast-Charging Price Radar for Finland &amp; Haaparanta</strong><br />
    <sub>Suomen älykäs polttoaineen ja sähköauton pikalatauksen hintatutka</sub>
  </p>

  <p>
    <a href="https://bensatutka.fi">
      <img src="https://img.shields.io/badge/Live-bensatutka.fi-FF6B1A?style=flat-square" alt="Live site bensatutka.fi" />
    </a>
    <a href="https://github.com/FIMARx/BensaTutka/actions/workflows/deploy.yml">
      <img src="https://github.com/FIMARx/BensaTutka/actions/workflows/deploy.yml/badge.svg" alt="CI & Deploy" />
    </a>
    <img src="https://img.shields.io/badge/Fuel%20Stations-1%2C824%20(FI%20%2B%20SE)-10B981?style=flat-square" alt="1,824 fuel stations" />
    <img src="https://img.shields.io/badge/EV%20Fast%20Chargers-1%2C379%20Live-0EA5E9?style=flat-square" alt="1,379 EV fast chargers" />
    <img src="https://img.shields.io/badge/Energy%20Types-8%20Grades-F59E0B?style=flat-square" alt="8 fuel and energy types" />
    <img src="https://img.shields.io/badge/Languages-FI%20%7C%20EN-3B82F6?style=flat-square" alt="Finnish and English" />
    <img src="https://img.shields.io/badge/Ads%20%26%20Trackers-Zero-64748B?style=flat-square" alt="Zero ads and zero trackers" />
  </p>

  <p>
    <a href="https://bensatutka.fi"><strong>Launch bensatutka.fi</strong></a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/issues/new/choose">Report a Bug</a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/discussions">Ideas &amp; Discussion</a>
    ·
    <a href="CONTRIBUTING.md">Contribute</a>
  </p>
</div>

---

## Overview

A station advertising 3 cents less per liter across town often costs **more** once you include the energy burned driving there and back.

**BensaTutka** calculates the **true net cost** of refueling or fast-charging your specific vehicle across **3,200+ locations** — combining **1,824 fuel stations** in Finland & Haaparanta (Sweden) with **1,379 official Finnish DC fast EV chargers** synced live from Fintraffic Digitraffic. It factors in round-trip detour burn, winter consumption, Finnish loyalty cards, live spot electricity, and crude oil benchmarks — completely free, installable as a PWA, and built with **zero ads and zero user tracking**.

> **Suomeksi:** BensaTutka laskee todellisen tankkaus- tai latauskustannuksen omalla autollasi (kulutus, talvikeli +12 %, kiertotien ajokulu, kanta-asiakasedut) yli **1 820 polttoaineasemalla** (Suomi + Haaparanta) ja **1 379 sähköauton pikalatausasemalla** (Fintraffic Digitraffic live-hinnat). Mukana 8 käyttövoimaa (**95E10, 98E5, Diesel, RE85, Sähkö/EV, HVO, Biokaasu ja Polttoöljy**), live-pörssisähkö, Brent-raakaöljyvertailu, valtatie- ja Eurooppatie-reittihaku (**E8, E75, E12, E18, E63**), oma tankkaus-/latauspäiväkirja sekä live-Bensabaari.

---

## Key Features

### 1. True Cost Ranking & Energy Intelligence
| Capability | Details |
| --- | --- |
| **True Net-Savings Detour Math** | Ranks stations by actual fill/charge bill + round-trip driving energy (and optional driving-time value) so you avoid false "detour traps". |
| **Live Finnish EV Fast-Charging Network** | **1,379 DC fast chargers** (1,221 with official live `€/kWh` tariffs incl. 25.5% VAT) synced every 6 hours from **Fintraffic Digitraffic AFIR**, plus community `€/kWh` reporting on unpriced hubs (e.g. Virta). |
| **EV-First Experience** | Automatically adapts every view to `kWh`, `kWh/100 km`, `€/kWh`, `20→80%` charge presets, and live **Finnish Spot Electricity (`Pörssisähkö`, 24 h hourly chart)** while hiding petrol-only clutter. |
| **All 8 Fuel & Energy Grades** | **95E10**, **98E5**, **Diesel**, **RE85**, **EV Fast Charge**, **HVO Biodiesel**, **CNG / Biogas**, and **Fuel Oil (LPO / Polttoöljy)** — with crisp vector grade icons and clean CNG/EV isolation. |
| **Finnish Loyalty Card Engine** | Real net pricing for **St1 Way**, **Neste App + stackable K-Plussa**, **ABC Tankkausbonus (1–5%) + S-Etukortti Visa Maksutapaetu (+0.5%)** (including S-Bonus on ABC-lataus), and **SEO**. |
| **Haaparanta Border Stations + Live FX** | Covers **OKQ8**, **Preem**, **INGO**, and **St1** in Haaparanta with a built-in live **ECB SEK → € converter** inside the report flow. |
| **Price Hike Radar & Market Benchmarks** | Detects local petrol hike waves before every station jumps, shows 30-day station charts alongside **Brent Crude (`BZ=F`)**, and displays live **Finnish spot electricity** (`snt/kWh`) with cheapest upcoming charging hours. |
| **Finnish Highway & European Route Finder** | 1-tap presets for **Vt 1–9, Kehä III** and green-badged **Eurooppatiet (`E8`, `E75`, `E12`, `E18`, `E63`)** — including direct **Turku → Oulu / Tornio / Rovaniemi / Kilpisjärvi** and **Helsinki → Rovaniemi → Ivalo** Lapland trips — plus custom OSRM routes and trip cost splitting. |

### 2. Effortless Reporting & Real Brand Coverage
- **Zero-Friction Reporting (Guest or Signed-In):** Report prices without an account, or sign in to earn XP, streaks, Station Crowns, and weekly league promotions.
- **One-Hand Thumb Controls:** Quick `−5 / −1 / +1 / +5` cent steppers and 4-digit auto-formatting (`1899 → 1,899`).
- **Bilingual Voice Dictation (`FI / EN`):** Continuous listening with Finnish compound-number parsing (`"diesel kaksi euroa viisitoista senttiä"` → `2.150`), accented-speech tolerance, and multi-alternative scoring.
- **On-Device Camera Pylon OCR:** Scan station price signs right in the browser via `Tesseract.js` — photos never leave your device.
- **Suggest Missing Stations In-App:** Built-in **"+ Suggest missing station"** flow directly from Explore and Search (pre-filled from your search query) alongside nationwide syncs against official **ABC, Neste, St1, and SEO** directories.
- **Official Chain & Operator Logos:** High-clarity logos for **St1, Neste, ABC, SEO, K-Lataus, Lidl, Tesla, Recharge, IONITY, Virta, Helen, Plugit, eParking, Wolttinen, Wattery, Aimo Charge, Allego, Evenli, Gasum, Gulf, BIG Biokaasu, Kärkkäinen, Ritoil, ESE, Tarmo, OKQ8, Preem, INGO, and Circle K**.

### 3. Personal Garage, Community & Customization
- **Multi-Car Garage & Logbook:** Supports petrol, diesel, hybrid, and EV profiles (`L/100 km` or `kWh/100 km`), winter mode (`+12%`), live 10 km detour break-even calculator, measured real-world consumption, and **CSV import/export** (compatible with **Tankkaus.com** and EV charging logs).
- **Driver Lounge (`Bensabaari`):** Live Realtime community chat with online driver presence, `@handle` mentions, live station price cards, polls, quoted replies, pinned notices, and anti-spam moderation.
- **Public Driver Profiles (`/kuski/<handle>`):** Shareable profiles with 10 league tiers, Station Crowns, weekly tasks, social links, and transparent XP history.
- **Full Appearance & Accessibility Controls:** Preset themes, custom accent color picker, light/dark/system mode, typography & corner-radius controls, Easy Read mode, 44 px+ touch targets, and direct handoff to **Waze**, **Google Maps**, and **Apple Maps**.
- **Privacy & Account Control:** Self-service inline password change, branded transactional emails via Resend (`noreply@bensatutka.fi`), Cloudflare Turnstile protection, one-click GDPR JSON data export, and instant account deletion.

---

## Architecture & Tech Stack

```text
Browser / Installable PWA (React 19 · TypeScript 5 · Vite 8 · Tailwind CSS 4)
 ├── Vector Map (MapLibre GL · OpenFreeMap 3D · Satellite) + Leaflet Fallback
 ├── On-Device OCR (Tesseract.js 7) & Bilingual Web Speech Parser
 ├── Service Worker (v3 cache-first assets, network-first HTML + stale-hash recovery)
 │
 ├── Cloudflare Workers Edge (worker/index.ts)
 │    ├── SSR SEO & OG Cards: /, /hinnat/<city>, /asema/<id>, /halvimmat, /ketju/*, /tie/*, /sitemap.xml
 │    ├── Edge-Cached APIs: /api/prices.json · /api/ev-chargers.json · /api/market · /api/weather · /api/health
 │    └── Build-hash-keyed SSR cache + strict security headers
 │
 └── Supabase Backend
      ├── PostgreSQL + Row Level Security + SECURITY DEFINER RPCs
      ├── Realtime (live prices & Driver Lounge) + Auth (Turnstile + Resend SMTP) + Storage
      └── Edge Functions & pg_cron:
           ├── sync-ev-chargers (6h cron ← Fintraffic Digitraffic AFIR CC BY 4.0)
           ├── submit-guest-price · post-chat-message · send-alerts · delete-account
```

---

## Local Development

### Prerequisites
- **Node.js 20+**
- A **Supabase** project *(optional for UI preview; required for live prices, EV sync, chat, and driver accounts)*

### Quick Start
```bash
git clone https://github.com/FIMARx/BensaTutka.git
cd BensaTutka
npm install
cp .env.example .env.local
```

Configure `.env.local` with your Supabase project credentials (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and optionally `VITE_TURNSTILE_SITE_KEY`), then start the dev server:

```bash
npm run dev
```

### Scripts & Quality Gates

Every push to `main` is verified by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) before deploying to Cloudflare Workers:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start local Vite dev server |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit & UI guideline test suite (**72 files, 427 tests**) |
| `npm run build` | Typecheck and build production assets into `dist/` |
| `npm run check:build` | Enforce startup bundle budget (**≤ 240 kB**) & iOS 15.4 / Chrome 105 / Firefox 115 compatibility |
| `npm run check:finnish` | Audit Finnish UI copy for natural grammar across the codebase |
| `npm run check:i18n` | Guarantee zero Finnish string leaks in the English UI |
| `npm run check:phones` | Automated Playwright layout & 44 px touch-target audit across mobile viewports |
| `npm run check:desktop` | Automated Playwright responsive, overlap & truncation audit across tablet/desktop viewports |
| `npm run smoke` | Run 22-point live/local Cloudflare Worker smoke check (SSR, APIs, OG cards, headers, sitemap) |
| `npm run deploy` | Build and deploy to Cloudflare Workers (`wrangler.jsonc`) |

---

## Contributing & Security

- **Found a bug?** Open **Settings → Report a bug** in the app (pre-fills build version and display settings with zero personal data) or file an issue via [GitHub Issues](https://github.com/FIMARx/BensaTutka/issues/new/choose).
- **Missing station?** Tap **"+ Missing a station? Suggest one"** right inside the app.
- **Ideas & feedback:** Join [GitHub Discussions](https://github.com/FIMARx/BensaTutka/discussions) or contact `bensatutka@gmail.com`.
- **Policies:** See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md).

---

<p align="center">
  Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors ·
  Vector tiles by <a href="https://openfreemap.org/">OpenFreeMap</a> &amp; OpenMapTiles ·
  EV charging data by <a href="https://www.digitraffic.fi/">Fintraffic Digitraffic</a> (CC BY 4.0) ·
  Spot electricity by <a href="https://porssisahko.net/">Pörssisähkö.net</a> ·
  FX rates by <a href="https://www.frankfurter.app/">ECB / Frankfurter</a>
</p>
