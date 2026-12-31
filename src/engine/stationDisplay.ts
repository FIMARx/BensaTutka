import { haversineKm } from '../engine/fuelMath';
import { formatDecimal, formatEur, type Language } from '../i18n/translations';
import type { Station, StationBrand, StationPerk } from '../types/fuel';

/**
 * Known Finnish urban districts so stations missing a street tag in OSM
 * show a real human-recognizable district ("Kamppi", "Meilahti", "Töölö")
 * instead of repeating generic "Helsinki".
 */
const FINLAND_DISTRICTS: Array<[string, number, number]> = [
  ['Kamppi', 60.1686, 24.9317],
  ['Punavuori', 60.1613, 24.9389],
  ['Ruoholahti', 60.1636, 24.9154],
  ['Jätkäsaari', 60.1558, 24.9175],
  ['Töölö', 60.1795, 24.9206],
  ['Meilahti', 60.1905, 24.9012],
  ['Ruskeasuo', 60.2035, 24.8961],
  ['Pasila', 60.1992, 24.9338],
  ['Kallio', 60.1842, 24.9503],
  ['Sörnäinen', 60.1877, 24.9612],
  ['Vallila', 60.1924, 24.9598],
  ['Alppila', 60.1907, 24.9412],
  ['Kruununhaka', 60.1726, 24.9574],
  ['Kalasatama', 60.1874, 24.9772],
  ['Herttoniemi', 60.1947, 25.0345],
  ['Roihupelto', 60.2141, 25.0528],
  ['Itäkeskus', 60.2102, 25.0819],
  ['Vuosaari', 60.2073, 25.1436],
  ['Käpylä', 60.2142, 24.9488],
  ['Oulunkylä', 60.2286, 24.9652],
  ['Malmi', 60.2528, 25.0168],
  ['Haaga', 60.2165, 24.8942],
  ['Konala', 60.2367, 24.8442],
  ['Pitäjänmäki', 60.2241, 24.8615],
  ['Munkkiniemi', 60.1981, 24.8772],
  ['Lauttasaari', 60.1592, 24.8781],
  ['Tapiola', 60.1757, 24.8058],
  ['Niittykumpu', 60.1714, 24.7652],
  ['Matinkylä', 60.1599, 24.7385],
  ['Suomenoja', 60.1563, 24.7191],
  ['Espoonlahti', 60.1489, 24.6612],
  ['Leppävaara', 60.2192, 24.8132],
  ['Nihtisilta', 60.2072, 24.7568],
  ['Tammisto', 60.2752, 24.9718],
  ['Tikkurila', 60.2923, 25.0439],
  ['Myyrmäki', 60.2615, 24.8543],
  ['Tuupakka', 60.2912, 24.9096],
  ['Kaleva', 61.4979, 23.8165],
  ['Lielahti', 61.5142, 23.6634],
  ['Hervanta', 61.4508, 23.8482],
  ['Lahdesjärvi', 61.4561, 23.7782],
  ['Kupittaa', 60.4493, 22.2904],
  ['Itäharju', 60.4534, 22.3135],
  ['Limingantulli', 64.9979, 25.4581],
  ['Ritaharju', 65.0774, 25.4426],
];

/**
 * Trims redundant city repeats inside long OSM station names when a district or
 * sub-location already follows (e.g. "St1 Helsinki Kruununhaka" -> "St1 Kruununhaka"),
 * while keeping bare names like "ABC Helsinki" intact.
 */
export function getCleanStationTitle(station: Station): string {
  const raw = station.name.trim();
  const city = station.city.trim();
  if (!city || raw.length <= 20) return raw;

  const escapedCity = city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match "<Brand> <City> <District/Street>" -> "<Brand> <District/Street>"
  const midCityPattern = new RegExp(`\\s+${escapedCity}\\s+(?:Automat\\s+)?`, 'i');
  if (midCityPattern.test(raw)) {
    const cleaned = raw.replace(midCityPattern, ' ').replace(/\s{2,}/g, ' ').trim();
    if (cleaned.length >= 6) return cleaned;
  }
  return raw;
}

/**
 * Returns a clean, human-readable location subtitle (street address or district)
 * so two stations in the same city never look identical.
 */
export function getReadableStationLocation(station: Station): string {
  // 1. If OSM gave a real street address (has comma or digits different from bare city name)
  const parts = station.address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const first = parts[0];
    if (first && first.toLowerCase() !== station.city.toLowerCase() && !/^\d{5}$/.test(first)) {
      return `${first}, ${station.city}`;
    }
  }

  // 2. Otherwise match nearest well-known district within 2.5 km
  let bestDistrict: string | null = null;
  let bestDist = 2.5;
  for (const [name, lat, lng] of FINLAND_DISTRICTS) {
    const d = haversineKm(station.lat, station.lng, lat, lng);
    if (d < bestDist) {
      bestDist = d;
      bestDistrict = name;
    }
  }

  if (bestDistrict && !station.name.toLowerCase().includes(bestDistrict.toLowerCase())) {
    return `${bestDistrict}, ${station.city}`;
  }

  return station.city;
}

/**
 * Shortens verbose loyalty strings into plain human labels for everyday drivers.
 * e.g. "S-Bonus 4%+0.5% (-8.2 c/L)" -> "S-Bonus"
 */
export function getPlainLoyaltyName(labels: string[]): string {
  if (labels.length === 0) return '';
  const names = labels.map((l) => {
    if (l.startsWith('S-Bonus')) return 'S-Bonus';
    if (l.startsWith('St1 Way')) return 'St1 Way';
    if (l.startsWith('Neste App') || l.startsWith('Neste-sovellus')) return 'Neste';
    if (l.startsWith('K-Plussa')) return 'Plussa';
    if (l.startsWith('SEO')) return 'SEO';
    return l.replace(/\s+-.*$/, '').trim() || l.split(' ')[0];
  });
  return names.join(' + ');
}

/** Short EV start/time fee summary for cards and hero rows (empty string when none). */
export function formatEvFeeSummary(
  item: { evStartFeeEur?: number; evTimeFeeEurMin?: number; evTimeFreeMin?: number },
  lang: Language
): string {
  const fi = lang === 'fi';
  const parts: string[] = [];
  if (item.evStartFeeEur) {
    parts.push(`${fi ? 'aloitus' : 'start'} ${formatEur(item.evStartFeeEur, lang)}`);
  }
  if (item.evTimeFeeEurMin) {
    const rate = fi
      ? `${formatDecimal(item.evTimeFeeEurMin, 2, lang)} €/min`
      : `€${formatDecimal(item.evTimeFeeEurMin, 2, lang)}/min`;
    parts.push(item.evTimeFreeMin ? `${rate} >${item.evTimeFreeMin}${fi ? ' min' : 'm'}` : rate);
  }
  return parts.join(' · ');
}

/**
 * Estimated one-way driving time in minutes (plain human number like "2 min").
 */
export function estimateOneWayMinutes(roadKm: number): number {
  const avgSpeed = roadKm < 5 ? 36 : roadKm < 20 ? 52 : 76;
  return Math.max(1, Math.round((roadKm / avgSpeed) * 60));
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-/.,]+/g, ' ');
}

const PERK_SEARCH_TERMS: Record<StationPerk, string> = {
  '24_7': '24 7 247 24h aina auki yo open night',
  car_wash: 'autopesu pesu pesula wash carwash',
  touchless_wash: 'harjaton autopesu pesu touchless brushless wash',
  free_air: 'ilma ilmainen rengaspaine rengas air tire',
  vacuum: 'imuri imurointi vacuum',
  high_flow_diesel: 'raskas rekka kuorma auto tehodiesel high flow truck',
  shop_cafe: 'kahvi kahvila kauppa lounas ravintola myymala wc cafe shop coffee',
  ev_fast: 'lataus pikalataus sahkoauto ev charger fast charging',
};

const BRAND_SEARCH_TERMS: Partial<Record<StationBrand, string>> = {
  ABC: 's bonus sbonus skortti setukortti sryhma',
  Neste: 'plussa k plussa kplussa neste app',
  St1: 'st 1 st1 way shell',
  SEO: 'seo suomalainen',
};

/**
 * Word-based, accent-insensitive station search matching displayed titles,
 * raw OSM names, streets, cities, districts, and everyday driver search terms
 * (e.g. "St1 Nupuri", "pesu espoo", "24/7", "harjaton", "s-bonus", "plussa", "e85").
 */
export function matchesStationQuery(station: Station, query: string): boolean {
  const tokens = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const perkTerms = station.perks.map((p) => PERK_SEARCH_TERMS[p] ?? '').join(' ');
  const brandTerms = BRAND_SEARCH_TERMS[station.brand] ?? '';
  const re85Terms = station.supportsRe85 || station.prices.RE85 ? 're85 e85 etanoli ethanol' : '';
  const extraFuelTerms = [
    station.brand === 'Neste' || station.brand === 'Neste Express'
      ? 'hvo biodiesel neste my uusiutuva diesel my diesel'
      : station.supportsHvo || station.prices.HVO || station.brand === 'St1'
      ? 'hvo biodiesel uusiutuva diesel'
      : '',
    station.supportsCng || station.prices.CNG ? 'cng cbg kaasu biokaasu maakaasu gasum' : '',
    station.supportsLpo || station.prices.LPO ? 'lpo mpö mpo polttoöljy polttooljy moottoripolttoöljy red diesel' : '',
    station.perks.includes('ev_fast') || station.prices.EV
      ? 'ev lataus pikalataus sähkö sahko kwh'
      : '',
    station.id.startsWith('se-') || station.city === 'Haaparanta' ? 'haparanda haaparanta hapis ruotsi sweden' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const hay = normalizeSearchText(
    `${getCleanStationTitle(station)} ${station.name} ${station.brand} ${brandTerms} ${station.city} ${station.address} ${getReadableStationLocation(station)} ${perkTerms} ${re85Terms} ${extraFuelTerms}`
  );
  return tokens.every((token) => hay.includes(token));
}
