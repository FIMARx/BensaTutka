<div align="center">
  <a href="https://bensatutka.fi">
    <img src="public/icon.svg" alt="BensaTutka logo" width="92" height="92" />
  </a>

  <h1>BensaTutka</h1>

  <p>
    <strong>Fuel and EV Charging Price Radar for Finland &amp; Haaparanta</strong><br />
    <sub>Suomen polttoaineen ja sähköauton latauksen hintatutka</sub>
  </p>

  <p>
    <a href="https://bensatutka.fi">
      <img src="https://img.shields.io/badge/Live-bensatutka.fi-FF6B1A?style=flat-square" alt="Live site bensatutka.fi" />
    </a>
    <a href="https://github.com/FIMARx/BensaTutka/actions/workflows/deploy.yml">
      <img src="https://github.com/FIMARx/BensaTutka/actions/workflows/deploy.yml/badge.svg" alt="CI & Deploy" />
    </a>
    <img src="https://img.shields.io/badge/Fuel%20Stations-1%2C831%20(FI%20%2B%20SE)-10B981?style=flat-square" alt="1,831 fuel and biogas stations" />
    <img src="https://img.shields.io/badge/EV%20Hubs-5%2C165%20DC%20%26%20AC-0EA5E9?style=flat-square" alt="5,165 DC and AC EV charging hubs" />
    <img src="https://img.shields.io/badge/Energy%20Types-8%20Grades-F59E0B?style=flat-square" alt="8 fuel and energy types" />
    <img src="https://img.shields.io/badge/Languages-FI%20%7C%20EN-3B82F6?style=flat-square" alt="Finnish and English" />
    <img src="https://img.shields.io/badge/Ads%20%26%20Trackers-Zero-64748B?style=flat-square" alt="Zero ads and zero trackers" />
  </p>

  <p>
    <a href="https://bensatutka.fi"><strong>Launch bensatutka.fi</strong></a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/issues/new/choose">Report a bug</a>
    ·
    <a href="https://github.com/FIMARx/BensaTutka/discussions">Ideas &amp; discussion</a>
    ·
    <a href="CONTRIBUTING.md">Contribute</a>
  </p>
</div>

## Overview

A station advertising 3 cents less per liter across town often costs more once you add the fuel or electricity burned driving there and back.

BensaTutka ranks **~7,000 locations** by the true net cost of refueling or charging your specific car. It combines **1,831 fuel and biogas stations** across Finland and Haaparanta (Sweden) with **5,165 public Finnish DC and AC EV charging hubs** synced every 6 hours from Fintraffic Digitraffic AFIR. Detour energy burn, winter consumption, Finnish loyalty cards, live spot electricity, and crude oil benchmarks are built in. The app is free, installable as a PWA, and carries zero ads or user trackers.

> **Suomeksi:** BensaTutka laskee todellisen tankkaus- tai latauskustannuksen omalla autollasi (kulutus, talvikeli +12 %, kiertotien ajokulu ja kanta-asiakasedut) **1 831 polttoaine- ja biokaasuasemalla** (Suomi + Haaparanta) sekä **5 165 julkisella DC- ja AC-latausasemalla** (Fintraffic Digitrafficin avoin data). Mukana ovat kaikki 8 käyttövoimaa (**95E10, 98E5, diesel, RE85, sähkö DC/AC, HVO, biokaasu ja moottoripolttoöljy MPÖ**), pörssisähkön live-hinta, Brent-raakaöljyvertailu, valtatie- ja Eurooppatie-reittihaku (**E8, E75, E12, E18, E63**), oma tankkaus- ja latauspäiväkirja sekä Bensabaari-chat.

## Coverage & data verification

Station lists are audited against official Finnish chain directories and statutory open data rather than relying on OpenStreetMap alone:

| Network / Grade | Coverage | Source |
| --- | --- | --- |
| Fuel & biogas stations | **1,831** (FI + Haaparanta) | Official **ABC, Neste, St1, SEO, BIG Biokaasu, Gasum** feeds + OpenStreetMap (Teboil hidden while Finnish operations remain suspended) |
| Public EV charging hubs | **5,165** (`>= 20 kW` DC & `>= 11 kW` AC) | **Fintraffic Digitraffic AFIR (CC BY 4.0)** synced every 6 h + verified public Virta DC hubs (ABC-lataus, K-Lataus, Recharge, Tesla, IONITY, Lidl, Neste Lataus, St1 Lataus, Helen, Plugit, eParking, Virta, Wolttinen, Wattery, Evenli, Aimo Charge) |
| Motor fuel oil (MPÖ / LPO) | **736** verified stations | Official ABC, Neste Pro MPÖ, St1, and SEO station product feeds |
| RE85 ethanol | **450** verified stations | Official ABC Eko E85 and St1 RE85 directories + OSM |
| HVO renewable diesel | **266** verified stations | Official Neste MY, St1 HVO, and ABC Nero Diesel directories + OSM |
| Biogas / CNG | **121** verified stations | Gasum (incl. 2024–2026 openings), BIG Biokaasu, St1 Biogas, SEO, and regional utilities |

## Key features

### Cost ranking and energy tools

| Capability | Details |
| --- | --- |
| True net-cost detour math | Ranks stations by actual fill or charge bill plus round-trip driving energy (and optional driving-time value) so detour traps stay out of #1. |
| DC and AC EV comparison | Switch between DC fast charging (`>= 20 kW`) and AC charging (`>= 11 kW`) on the map, in route mode, and in town views, save a default charging preference per car, and view official live `€/kWh` tariffs (incl. 25.5% VAT) alongside community prices on unpriced hubs. |
| Mode-aware EV interface | Adapts units, labels, presets, and CSV exports to `kWh`, `kWh/100 km`, `€/kWh`, and `20→80%` charging while hiding petrol-only controls. |
| Finnish loyalty cards | Calculates net pricing for **St1 Way**, **Neste App + stackable K-Plussa**, **ABC Tankkausbonus (1–5%) + S-Etukortti Visa Maksutapaetu (+0.5%)** (including percentage S-Bonus on ABC-lataus), and **SEO**. |
| Haaparanta border support | Includes **OKQ8, Preem, INGO, and St1** in Haaparanta with a live **ECB SEK → €** converter in the report dialog. |
| Price radar and market data | Detects local petrol hike waves early, tracks 30-day station history against **Brent Crude (`BZ=F`)**, and shows live Finnish **spot electricity (`Pörssisähkö`, `snt/kWh`)** with a 24 h hourly chart and cheapest upcoming charging window. |
| Highway and European routes | One-tap presets for **Vt 1–9, Kehä III**, and **Eurooppatiet (`E8, E75, E12, E18, E63`)**, plus custom OSRM road routes and trip cost splitting. |

### Fast reporting and transparent verification

Drivers can report prices as a guest without creating an account, or sign in to earn XP, streaks, Station Crowns, and weekly league promotions. Every live community price displays who updated it right beside the timestamp: signed-in reports link to the driver's clickable `@handle` profile, and anonymous updates are marked **Vieras** (FI) or **Guest** (EN).

The reporting flow supports one-hand cent steppers (`−5 / −1 / +1 / +5`), 4-digit auto-formatting (`1899 → 1,899`), bilingual Finnish/English voice dictation (`"diesel kaksi euroa viisitoista senttiä"` → `2.150`), and hybrid pylon photo OCR using Cloudflare Workers AI vision (EXIF-stripped, zero data retention) with an on-device LED auto-crop + `Tesseract.js` fallback. Fresh-peer-aware anti-troll scoring filters impossible entries and extreme outliers without quarantining normal weekly price drops, and an in-app **"+ Suggest missing station"** flow pre-fills from search.

### Garage, community, and customization

Multi-car Garage profiles support petrol, diesel, hybrid, and EV vehicles (`L/100 km` or `kWh/100 km`) with winter consumption (`+12%`), live driving weather, a 10 km detour break-even calculator, measured consumption tracking, and formula-safe **CSV import/export** compatible with Tankkaus.com and EV logs.

Signed-in drivers also get **Bensabaari** (Realtime community chat with presence, `@handle` mentions, station price cards, polls, quoted replies, and moderation), shareable public profiles (`/kuski/<handle>`), 10 league tiers, custom themes and accent colors, Easy Read mode, 44 px+ touch targets, and one-tap navigation handoff to **Waze**, **Google Maps**, or **Apple Maps**. Account controls include inline password changes, Resend transactional email (`noreply@bensatutka.fi`), Cloudflare Turnstile protection, one-click GDPR JSON export, and instant account deletion.

## Architecture and stack

```text
Browser / Installable PWA (React 19 · TypeScript 5 · Vite 8 · Tailwind CSS 4)
 ├── Vector Map (MapLibre GL · OpenFreeMap 3D · Satellite) + Leaflet Fallback
 ├── Hybrid Vision AI (Zero Retention) + On-Device LED OCR & Bilingual Web Speech Parser
 ├── Service Worker (cache-first hashed assets, network-first HTML + stale-hash recovery)
 │
 ├── Cloudflare Workers Edge (worker/index.ts)
 │    ├── SSR SEO & OG Cards: /, /hinnat/<city>, /asema/<id>, /halvimmat, /ketju/*, /tie/*, /sitemap.xml
 │    ├── Edge-Cached APIs: /api/prices.json · /api/ev-chargers.json · /api/market · /api/weather · /api/health
 │    └── Build-hash-keyed SSR cache, no-cache HTML headers & strict security headers
 │
 └── Supabase Backend
      ├── PostgreSQL + Row Level Security (all 33 public tables) + SECURITY DEFINER RPCs
      ├── Realtime (live prices & Bensabaari chat) + Auth (Turnstile + Resend SMTP) + Storage
      └── Edge Functions & pg_cron:
           ├── sync-ev-chargers (6h cron ← Fintraffic Digitraffic AFIR CC BY 4.0)
           ├── submit-guest-price · post-chat-message · send-alerts · delete-account
```

## Local development

Requires **Node.js 20+** and optionally a **Supabase** project (UI preview runs without one; live prices, EV sync, chat, and driver accounts require Supabase).

```bash
git clone https://github.com/FIMARx/BensaTutka.git
cd BensaTutka
npm install
cp .env.example .env.local
```

Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and optionally `VITE_TURNSTILE_SITE_KEY` in `.env.local`, then run `npm run dev`.

### Scripts and quality gates

Every push to `main` is verified by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) before deploying to Cloudflare Workers:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start local Vite dev server |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit and UI guideline test suite (**72 files, 434 tests**) |
| `npm run build` | Typecheck and build production assets into `dist/` |
| `npm run check:build` | Enforce startup bundle budget (**≤ 240 kB**) and iOS 15.4 / Chrome 105 / Firefox 115 compatibility |
| `npm run check:finnish` | Audit Finnish UI copy for natural grammar across the codebase |
| `npm run check:i18n` | Verify zero Finnish string leaks in the English UI |
| `npm run check:phones` | Playwright layout and 44 px touch-target audit across mobile viewports |
| `npm run check:desktop` | Playwright responsive, overlap, and truncation audit across tablet and desktop viewports |
| `npm run smoke` | Run live Cloudflare Worker smoke checks (SSR, APIs, OG cards, headers, sitemap) |
| `npm run deploy` | Build and deploy to Cloudflare Workers (`wrangler.jsonc`) |

## Contributing and security

Found a bug? Use **Settings → Report a bug** in the app (pre-fills build version and display settings without personal data) or open a [GitHub Issue](https://github.com/FIMARx/BensaTutka/issues/new/choose). Missing stations can be submitted directly inside the app with **"+ Missing a station? Suggest one"**. For feature ideas, use [GitHub Discussions](https://github.com/FIMARx/BensaTutka/discussions) or email `bensatutka@gmail.com`.

Project policies live in [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md).

<p align="center">
  Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors ·
  Vector tiles by <a href="https://openfreemap.org/">OpenFreeMap</a> &amp; OpenMapTiles ·
  EV charging data by <a href="https://www.digitraffic.fi/">Fintraffic Digitraffic</a> (CC BY 4.0) ·
  Spot electricity by <a href="https://porssisahko.net/">Pörssisähkö.net</a> ·
  FX rates by <a href="https://www.frankfurter.app/">ECB / Frankfurter</a>
</p>
