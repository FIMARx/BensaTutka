# Contributing to BensaTutka

Thanks for helping Finnish drivers find honest fuel prices.

## Quick ways to help (no code)

- **Wrong price?** Open the station in the app and tap **Check prices** (or **Update price**) to enter the current price — or choose **"This is wrong, I don't know the new price"**. Repeated or suspicious cases: [Wrong price form](https://github.com/FIMARx/BensaTutka/issues/new?template=wrong_price.yml)
- **Missing or closed station:** [Station form](https://github.com/FIMARx/BensaTutka/issues/new?template=missing_station.yml)
- **Bug:** open **Settings → Report a bug** in the app. It pre-fills the technical details for you.
- **Ideas / questions:** [Discussions](https://github.com/FIMARx/BensaTutka/discussions)

## Development

```bash
cp .env.example .env.local   # fill in the public Supabase URL + publishable key
npm install
npm run dev
```

Before opening a pull request:

```bash
npm run typecheck
npm test
npm run build && npm run check:build
```

`npm run check:build` enforces the 240 kB startup budget and compatibility with iOS 15.4, Chrome 105, and Firefox 115.

## Rules of the project

- **Real data only.** No fake prices, fake users, or demo accounts.
- Teboil stations stay hidden while operations in Finland are suspended.
- Keep the UI usable for everyone, including non-technical drivers. Check Finnish and English, light and dark, and mobile widths.
- Never commit secrets (`.env.local`, service-role keys, Turnstile secret). Security problems go through [SECURITY.md](SECURITY.md).

## Pull requests

Keep PRs small and focused, link the issue, and fill in the PR template. CI must be green.
