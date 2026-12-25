# BensaTutka (`bensatutka.fi`)

Smart Finnish fuel price radar built with React, TypeScript, Vite, MapLibre GL, Tesseract.js OCR, Supabase (Postgres + Realtime + Auth + Storage), and Cloudflare Workers Static Assets.

## Features
- **1,495 real active Finnish stations** (Neste, Neste Express, ABC, St1, SEO — Teboil excluded)
- **True net-savings engine**: round-trip fuel burn + Finnish loyalty discounts (St1 Way, Neste App + K-Plussa, ABC Tankkausbonus + S-Etukortti Visa Maksutapaetu, SEO)
- **Simple & Pro explore modes**, highway route fuel finder, price-hike early-warning radar, and Garage fill-up tracker
- **Verified-email accounts & anti-troll moderation**: email verification enforced in Postgres RPCs, 3-strike progressive moderation, and live camera Pylon OCR
- **10-league progression**: XP, daily/weekly quests, Finland Explorer Dex, Station Crowns, and weekly leaderboards

## Local Development
1. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
2. Install & run:
   ```bash
   npm install
   npm run dev
   ```

## Scripts
- `npm run dev` — start local Vite dev server
- `npm run typecheck` — run TypeScript type checks
- `npm test` — run Vitest unit tests
- `npm run build` — typecheck and build `dist/`
- `npm run check:build` — look for code in `dist/` that older phones do not know
- `npm run deploy` — build and deploy to Cloudflare Workers (`wrangler.jsonc`)

## Reporting bugs & contributing
- In the app: **Settings → Report a bug** (pre-fills technical details, no personal data).
- Wrong price, missing station, or idea: see [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: [SECURITY.md](SECURITY.md).

