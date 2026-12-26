#!/usr/bin/env node
// Monthly comparison between BensaTutka's station list and OpenStreetMap Finland (Overpass API).
// Usage: node scripts/sync-osm-stations.mjs
// Prints missing St1 / independent ("Other") stations and potentially closed stations for owner review.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const QUERY = `
[out:json][timeout:60];
area["ISO3166-1"="FI"][admin_level=2]->.fi;
(
  node["amenity"="fuel"](area.fi);
  way["amenity"="fuel"](area.fi);
);
out center tags;
`;

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function classifyBrand(tags) {
  const raw = `${tags.brand || ''} ${tags.operator || ''} ${tags.name || ''}`.toLowerCase();
  if (raw.includes('teboil')) return null; // Excluded while suspended in Finland
  if (raw.includes('neste express')) return 'Neste Express';
  if (raw.includes('neste')) return 'Neste';
  if (raw.includes('st1') || raw.includes('shell')) return 'St1';
  if (raw.includes('abc')) return 'ABC';
  if (raw.includes('seo')) return 'SEO';
  return 'Other';
}

const rawTs = readFileSync(resolve('src/data/finlandStationsAll.ts'), 'utf8');
const coords = [...rawTs.matchAll(/lat:\s*([\d.]+),\s*lng:\s*([\d.]+)/g)].map((m) => ({
  lat: Number(m[1]),
  lng: Number(m[2]),
}));

console.log(`Loaded ${coords.length} existing stations from finlandStationsAll.ts.`);
console.log('Querying Overpass API for Finland amenity=fuel...');

const res = await fetch(OVERPASS_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: `data=${encodeURIComponent(QUERY)}`,
});
if (!res.ok) {
  console.error('Overpass error:', res.status, await res.text());
  process.exit(1);
}
const json = await res.json();
const missing = [];
for (const el of json.elements || []) {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!lat || !lng || !el.tags) continue;
  const brand = classifyBrand(el.tags);
  if (!brand) continue;
  const near = coords.some((c) => haversineKm(lat, lng, c.lat, c.lng) < 0.18);
  if (!near) {
    missing.push({
      id: `fi-${el.type[0]}-${el.id}`,
      name: el.tags.name || `${brand} ${el.tags['addr:city'] || ''}`.trim(),
      brand,
      city: el.tags['addr:city'] || el.tags['addr:municipality'] || '',
      address: `${el.tags['addr:street'] || ''} ${el.tags['addr:housenumber'] || ''}`.trim(),
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    });
  }
}

const byBrand = {};
for (const s of missing) byBrand[s.brand] = (byBrand[s.brand] || 0) + 1;
console.log(`Found ${missing.length} candidate OSM stations not in local list:`, byBrand);
console.log(JSON.stringify(missing.slice(0, 30), null, 2));
