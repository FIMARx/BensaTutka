#!/usr/bin/env node
/**
 * Syncs all Finnish fuel & biogas stations (amenity=fuel) from OpenStreetMap Overpass API
 * into src/data/finlandStationsAll.json while preserving every existing station ID.
 *
 * Usage: node scripts/sync-osm-stations.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const DATA_PATH = path.resolve('src/data/finlandStationsAll.json');
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const QUERY = `[out:json][timeout:90];
area["ISO3166-1"="FI"][admin_level=2]->.fi;
(
  node["amenity"="fuel"](area.fi);
  way["amenity"="fuel"](area.fi);
);
out center tags;`;

function normalizeBrand(tags) {
  const raw = `${tags.brand || ''} ${tags.operator || ''} ${tags.name || ''}`.toLowerCase();
  if (/neste\s*express/.test(raw)) return 'Neste Express';
  if (/\bneste\b/.test(raw)) return 'Neste';
  if (/\bst1\b|\bshell\b/.test(raw)) return 'St1';
  if (/\babc\b|\bs-ryhm|\bsok\b/.test(raw)) return 'ABC';
  if (/\bseo\b/.test(raw)) return 'SEO';
  return 'Other';
}

function buildPerks(tags) {
  const perks = [];
  if (tags.opening_hours === '24/7') perks.push('24_7');
  if (tags.car_wash === 'yes' || tags['amenity:car_wash'] === 'yes') perks.push('car_wash');
  if (tags.compressed_air === 'yes') perks.push('free_air');
  if (tags['fuel:HGV_diesel'] === 'yes' || tags.hgv === 'yes') perks.push('high_flow_diesel');
  if (tags.shop === 'convenience' || tags.cafe === 'yes' || tags.restaurant === 'yes') {
    perks.push('shop_cafe');
  }
  if (tags['socket:type2'] || tags['socket:chademo'] || tags['socket:type2_combo']) {
    perks.push('ev_fast');
  }
  return perks;
}

function distMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchOverpass() {
  let lastErr = null;
  for (const url of OVERPASS_ENDPOINTS) {
    try {
      console.log(`Fetching Finland stations from ${url}...`);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': 'BensaTutka-CatalogSync/1.0 (+https://bensatutka.fi)',
        },
        body: `data=${encodeURIComponent(QUERY)}`,
        signal: AbortSignal.timeout(95_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (Array.isArray(json.elements) && json.elements.length > 500) {
        return json.elements;
      }
      throw new Error(`Unexpected elements count: ${json.elements?.length ?? 0}`);
    } catch (err) {
      lastErr = err;
      console.warn(`Endpoint failed (${url}):`, err?.message ?? err);
    }
  }
  throw lastErr ?? new Error('All Overpass endpoints failed');
}

async function main() {
  const existing = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const byId = new Map(existing.map((s) => [s.i, s]));
  const elements = await fetchOverpass();

  console.log(`Overpass returned ${elements.length} raw elements. Existing catalog: ${existing.length}.`);

  const merged = [...existing];
  let added = 0;
  let updatedFlags = 0;

  for (const el of elements) {
    const tags = el.tags || {};
    // Skip clearly abandoned/disused/boat-only stations
    if (
      tags.disused === 'yes' ||
      tags.abandoned === 'yes' ||
      tags.seamark === 'small_craft_facility' ||
      tags.boat === 'only' ||
      tags.access === 'private'
    ) {
      continue;
    }

    const lat = Number((el.lat ?? el.center?.lat ?? 0).toFixed(5));
    const lng = Number((el.lon ?? el.center?.lon ?? 0).toFixed(5));
    if (!lat || !lng || lat < 59.5 || lat > 70.2 || lng < 19.0 || lng > 32.0) continue;

    const id = `fi-${el.type === 'way' ? 'w' : 'n'}-${el.id}`;
    const rawName = (tags.name || tags.brand || tags.operator || '').trim();
    if (!rawName) continue;
    if (
      /\b(?:teboil|lukoil|puolustusvoimat|kaipr|marine|marina|venesatama|venetankkaus|veneautomaatti|seapoint|for marine|satama-asema|aeropro)\b/i.test(
        `${rawName} ${tags.brand || ''} ${tags.operator || ''}`
      )
    ) {
      continue;
    }

    const isCng =
      tags['fuel:cng'] === 'yes' ||
      tags['fuel:biogas'] === 'yes' ||
      tags['fuel:lbg'] === 'yes' ||
      /gasum|biokaasu|kaasutankkaus|roihu|big biogas/i.test(`${rawName} ${tags.brand || ''} ${tags.operator || ''}`);
    const isRe85 = tags['fuel:e85'] === 'yes' || /re85|e85/i.test(rawName);
    const isLpo =
      tags['fuel:heating_oil'] === 'yes' ||
      tags['fuel:red_diesel'] === 'yes' ||
      /polttoöljy|pölö|moottoripolttoöljy/i.test(`${rawName} ${tags.description || ''}`);

    const existingStation = byId.get(id);
    if (existingStation) {
      let changed = false;
      if (isRe85 && !existingStation.e85) {
        existingStation.e85 = 1;
        changed = true;
      }
      if (isCng && !existingStation.cng) {
        existingStation.cng = 1;
        changed = true;
      }
      if (isLpo && !existingStation.lpo) {
        existingStation.lpo = 1;
        changed = true;
      }
      if (changed) updatedFlags++;
      continue;
    }

    // Deduplicate against existing stations within 65 m
    const nearby = merged.find((s) => distMeters(s.la, s.ln, lat, lng) < 65);
    if (nearby) {
      if (isCng && !nearby.cng) {
        nearby.cng = 1;
        updatedFlags++;
      }
      if (isLpo && !nearby.lpo) {
        nearby.lpo = 1;
        updatedFlags++;
      }
      continue;
    }

    const city = (tags['addr:city'] || tags['addr:municipality'] || tags['addr:place'] || '').trim();
    const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ').trim();
    const postcode = (tags['addr:postcode'] || '').trim();
    const address = [street, postcode, city].filter(Boolean).join(', ');
    const brand = normalizeBrand(tags);

    const entry = {
      i: id,
      n: rawName.slice(0, 80),
      b: brand,
      c: city || 'Suomi',
      a: address || city || 'Suomi',
      la: lat,
      ln: lng,
      p: buildPerks(tags),
      e85: isRe85 ? 1 : 0,
      ...(isCng ? { cng: 1 } : {}),
      ...(isLpo ? { lpo: 1 } : {}),
    };

    merged.push(entry);
    byId.set(id, entry);
    added++;
  }

  fs.writeFileSync(DATA_PATH, JSON.stringify(merged), 'utf8');
  const uniqueCities = new Set(merged.map((s) => s.c).filter((c) => c && c !== 'Suomi')).size;
  const cngCount = merged.filter((s) => s.cng === 1).length;
  const lpoCount = merged.filter((s) => s.lpo === 1).length;
  console.log(
    `Done! Catalog now has ${merged.length} stations (+${added} added, ${updatedFlags} enriched), ${uniqueCities} named municipalities, ${cngCount} CNG/biogas, ${lpoCount} LPO.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
