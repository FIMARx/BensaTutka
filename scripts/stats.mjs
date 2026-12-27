#!/usr/bin/env node
/**
 * BensaTutka live stats CLI — run anytime with:
 *   npm run stats
 *   npm run stats -- --watch
 *   npm run stats -- --json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const text = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const fileEnv = {
  ...loadEnvFile(path.join(rootDir, '.env')),
  ...loadEnvFile(path.join(rootDir, '.env.local')),
};

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  fileEnv.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  fileEnv.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');
  process.exit(1);
}

const args = new Set(process.argv.slice(2));
const jsonMode = args.has('--json');
const watchMode = args.has('--watch');

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  orange: '\x1b[38;5;208m',
  green: '\x1b[32m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
};

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const diffMin = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  let rel = `${diffMin}m ago`;
  if (diffMin >= 1440) rel = `${Math.floor(diffMin / 1440)}d ago`;
  else if (diffMin >= 60) rel = `${Math.floor(diffMin / 60)}h ${diffMin % 60}m ago`;
  const stamp = d.toLocaleString('fi-FI', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${stamp} (${rel})`;
}

async function fetchStats() {
  const url = `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/get_site_stats`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase RPC failed (${res.status}): ${body}`);
  }
  return res.json();
}

function render(s) {
  if (jsonMode) {
    console.log(JSON.stringify(s, null, 2));
    return;
  }
  if (watchMode) console.clear();

  const u = s.users || {};
  const p = s.prices || {};
  const c = s.community || {};
  const h = s.health || {};

  const hr = `${C.dim}${'─'.repeat(58)}${C.reset}`;
  console.log('');
  console.log(`${C.orange}${C.bold}  BensaTutka Live Stats${C.reset}  ${C.dim}${new Date().toLocaleString('fi-FI')}${C.reset}`);
  console.log(hr);

  // Users
  console.log(`${C.bold}  USERS${C.reset}`);
  console.log(
    `    Registered: ${C.green}${C.bold}${u.total ?? 0}${C.reset}  ` +
      `(${u.confirmed ?? 0} confirmed)   ` +
      `24h: ${C.cyan}+${u.signups_24h ?? 0}${C.reset}   ` +
      `7d: ${C.cyan}+${u.signups_7d ?? 0}${C.reset}   ` +
      `30d: ${C.cyan}+${u.signups_30d ?? 0}${C.reset}`
  );
  console.log(`    Latest signup: ${C.dim}${fmtTime(u.latest_signup_at)}${C.reset}`);

  // Prices
  console.log('');
  console.log(`${C.bold}  PRICES & COVERAGE${C.reset}`);
  const pct = p.total_stations ? ((p.stations_with_live_prices / p.total_stations) * 100).toFixed(1) : '0.0';
  console.log(
    `    Live stations: ${C.green}${C.bold}${p.stations_with_live_prices ?? 0}${C.reset} / ${p.total_stations ?? 0} (${pct}%)`
  );
  console.log(
    `    Price checks:  ${C.bold}${p.total_price_checks ?? 0}${C.reset}   ` +
      `24h: ${C.cyan}+${p.checks_24h ?? 0}${C.reset}   ` +
      `7d: ${C.cyan}+${p.checks_7d ?? 0}${C.reset}`
  );
  console.log(`    Latest check:  ${C.dim}${fmtTime(p.latest_check_at)}${C.reset}`);

  const fuelEntries = Object.entries(p.by_fuel || {}).sort((a, b) => Number(b[1]) - Number(a[1]));
  if (fuelEntries.length > 0) {
    console.log(
      `    By fuel:       ${fuelEntries.map(([k, v]) => `${k}: ${C.bold}${v}${C.reset}`).join(' · ')}`
    );
  }

  // Community & Health
  console.log('');
  console.log(`${C.bold}  COMMUNITY & HEALTH${C.reset}`);
  console.log(
    `    Bensabaari:    ${C.bold}${c.lounge_messages ?? 0}${C.reset} msgs ` +
      `(24h: +${c.lounge_messages_24h ?? 0}, online now: ${C.green}${c.lounge_online ?? 0}${C.reset})`
  );
  console.log(
    `    Garage logs:   ${C.bold}${c.fillups_logged ?? 0}${C.reset} fill-ups   ` +
      `Station suggestions: ${C.bold}${c.station_suggestions ?? 0}${C.reset}`
  );
  const errColor = (h.client_errors_24h ?? 0) > 0 ? C.red : C.green;
  console.log(
    `    Client errors: ${errColor}${C.bold}${h.client_errors_24h ?? 0}${C.reset} (24h)   ` +
      `${h.client_errors_7d ?? 0} (7d)`
  );

  // Newest drivers
  if (Array.isArray(u.newest) && u.newest.length > 0) {
    console.log('');
    console.log(`${C.bold}  NEWEST DRIVERS${C.reset}`);
    for (const d of u.newest.slice(0, 8)) {
      const handle = `@${d.handle || 'driver'}`.padEnd(20);
      const reps = `${d.reports_count ?? 0} reps`.padStart(8);
      const xp = `${d.xp ?? 0} XP`.padStart(9);
      console.log(`    ${C.cyan}${handle}${C.reset} ${reps} ${xp}   ${C.dim}${fmtTime(d.created_at)}${C.reset}`);
    }
  }

  // Top cities
  if (Array.isArray(p.top_cities) && p.top_cities.length > 0) {
    console.log('');
    console.log(`${C.bold}  TOP CITIES (LIVE STATIONS)${C.reset}`);
    console.log(
      '    ' +
        p.top_cities.map((cRow) => `${cRow.city} (${C.bold}${cRow.stations}${C.reset})`).join(' · ')
    );
  }

  console.log(hr);
  if (watchMode) {
    console.log(`${C.dim}  Refreshing every 30s — press Ctrl+C to stop.${C.reset}`);
  }
  console.log('');
}

async function runOnce() {
  try {
    const data = await fetchStats();
    render(data);
  } catch (err) {
    console.error(`${C.red}Error:${C.reset}`, err instanceof Error ? err.message : err);
    if (!watchMode) process.exit(1);
  }
}

await runOnce();
if (watchMode) {
  setInterval(() => {
    void runOnce();
  }, 30_000);
}
