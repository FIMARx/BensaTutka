import type { StationPerk } from '../types/fuel';

export type Language = 'en' | 'fi';

export interface Translations {
  // Nav
  navExplore: string;
  navRoute: string;
  navRadar: string;
  navRanks: string;
  navDiscounts: string;
  navGarage: string;
  navSettings: string;

  // Header
  reportPrice: string;
  locating: string;
  yourLocation: string;
  largeTextToggle: string;

  // Explore
  searchPlaceholder: string;
  filter: string;
  sortBest: string;
  sortClosest: string;
  sortCheapest: string;
  nearbyStations: (count: number) => string;
  matchingStations: (count: number) => string;
  topPickLabel: string;
  driveThere: string;
  details: string;
  minDrive: (mins: number) => string;
  bestChoice: string;
  bestStop: string;
  possibleTroll: string;
  tooFar: string;
  savesAmount: (amt: string) => string;
  fillCost: (amt: string) => string;
  withDiscount: (shortLabel: string, cents: string) => string;
  showMore: (shown: number, total: number) => string;
  noMatchesTitle: string;
  noMatchesHint: string;
  clearFilters: string;
  clearRoute: string;
  chainsInFinland: string;
  stationPerks: string;
  hideTrolls: (count: number) => string;
  navigateAria: (name: string) => string;
  radarHintFillNow: string;
  radarHintFillSoon: string;
  radarHintWatch: string;
  radarHintWait: string;
  mapToggleList: (count: number | null) => string;
  mapToggleMap: string;
  bestNetPill: string;
  bestRoutePill: string;
  searchThisArea: string;
  collapsePanel: string;
  expandPanel: string;
  perkLabels: Record<StationPerk, string>;
  perkShorts: Record<StationPerk, string>;
  stationPerksTitle: string;
  verifyPerks: string;
  doneLabel: string;
  perksEditHint: string;
  noPerksListed: string;

  // Station detail panel
  closePanel: string;
  copyAddress: string;
  addressCopied: string;
  yourPriceLabel: (fuelShort: string) => string;
  pumpSignLabel: string;
  offRouteDetour: (km: string) => string;
  costSectionTitle: string;
  fuelCostRow: (liters: number, unitPrice: string) => string;
  roundTripRow: (km: string, consumption: string) => string;
  detourFuelRow: (km: string, consumption: string) => string;
  driveTimeRow: (mins: number, hourlyEur: string) => string;
  trueTotalRow: string;
  verdictSaves: (amt: string) => string;
  verdictCostsMore: (amt: string) => string;
  verdictAverage: string;
  verifiedPriceTitle: string;
  cautionPriceTitle: string;
  trollQuarantinedTitle: string;
  trollQuarantinedHint: string;
  detourTrapTitle: string;
  vsNearbyMedian: (signedCents: string) => string;
  vsNationalMedian: (signedCents: string) => string;
  reportedBy: (name: string) => string;
  photoOcrBadge: string;
  accurateBtn: (count: number) => string;
  wrongBtn: (count: number) => string;
  allPumpGradesTitle: string;
  tapToSwitchFuel: string;
  updatePriceCta: string;

  // Route finder
  routeTitle: string;
  routeFrom: string;
  routeTo: string;
  routeMyLocation: (place: string) => string;
  routeSearchFromPlaceholder: string;
  routeSearchToPlaceholder: string;
  routeSwapAria: string;
  routeMaxDetour: string;
  routeFindStops: string;
  routeRouting: string;
  routeEdit: string;
  routeClear: string;
  routeSamePlaceError: string;
  routeStopsCount: (count: number) => string;
  routePopularTitle: string;
  routeRecentTitle: string;
  routeWhereToStop: string;
  routeSegAny: string;
  routeSegEarly: string;
  routeSegMid: string;
  routeSegArrival: string;
  routeRangeLimit: string;
  routeRangeAny: string;
  routeRangeMax: (km: number) => string;
  routeSortBest: string;
  routeSortAlong: string;
  routeSortCheapest: string;
  routePitStopPerks: string;
  routeAtKm: (km: string) => string;
  routeOffHighway: (km: string) => string;
  routeSearchingPlaces: string;
  routeNoStopsInWindow: string;
  routeResetWindow: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    navExplore: 'Explore',
    navRoute: 'Route',
    navRadar: 'Radar',
    navRanks: 'Ranks',
    navDiscounts: 'Discounts',
    navGarage: 'Garage',
    navSettings: 'Settings',

    reportPrice: 'Report price',
    locating: 'Locating...',
    yourLocation: 'Your location',
    largeTextToggle: 'Large text',

    searchPlaceholder: 'Search city, street, or chain...',
    filter: 'Filter',
    sortBest: 'Best deal',
    sortClosest: 'Closest',
    sortCheapest: 'Cheapest',
    nearbyStations: (n) => `${n} ${n === 1 ? 'station' : 'stations'} nearby`,
    matchingStations: (n) => `${n} matching ${n === 1 ? 'station' : 'stations'}`,
    topPickLabel: 'Best choice right now',
    driveThere: 'Drive there',
    details: 'Details',
    minDrive: (m) => `${Math.max(1, m)} min drive`,
    bestChoice: 'Best choice',
    bestStop: 'Best stop',
    possibleTroll: 'Suspicious price',
    tooFar: 'Too far — driving costs more',
    savesAmount: (amt) => `Saves ${amt}`,
    fillCost: (amt) => `${amt} full fill`,
    withDiscount: (lbl, cents) => `With ${lbl} (-${cents}c)`,
    showMore: (shown, total) => `Show more (${shown} of ${total})`,
    noMatchesTitle: 'No stations match your filters',
    noMatchesHint: 'Clear filters or search another Finnish town.',
    clearFilters: 'Clear filters',
    clearRoute: 'Clear route',
    chainsInFinland: 'Chains in Finland',
    stationPerks: 'Station perks',
    hideTrolls: (n) => `Hide suspicious prices (${n})`,
    navigateAria: (name) => `Start driving directions to ${name}`,
    radarHintFillNow: 'Prices jumping nearby — fill up today',
    radarHintFillSoon: 'Prices often rise mid-week — fill up today',
    radarHintWatch: 'Good price window today',
    radarHintWait: 'Prices drifting down — no rush',
    mapToggleList: (n) => (n === null ? 'List' : `List (${n})`),
    mapToggleMap: 'Map',
    bestNetPill: 'Best choice',
    bestRoutePill: 'Best highway stop',
    searchThisArea: 'Search this area',
    collapsePanel: 'Hide stations panel',
    expandPanel: 'Show stations panel',
    perkLabels: {
      '24_7': '24/7 Open',
      car_wash: 'Car Wash',
      touchless_wash: 'Touchless Wash',
      free_air: 'Free Tire Air',
      vacuum: 'Vacuum Bay',
      high_flow_diesel: 'High-Flow Diesel',
      shop_cafe: 'Shop & Coffee',
      ev_fast: 'EV Fast Charge',
    },
    perkShorts: {
      '24_7': '24/7',
      car_wash: 'Car wash',
      touchless_wash: 'Touchless wash',
      free_air: 'Tire air',
      vacuum: 'Vacuum',
      high_flow_diesel: 'Hi-Flow diesel',
      shop_cafe: 'Shop & coffee',
      ev_fast: 'EV Fast',
    },
    stationPerksTitle: 'Station services',
    verifyPerks: 'Edit services',
    doneLabel: 'Done',
    perksEditHint: 'Tap to confirm or update what this station has.',
    noPerksListed: 'No extra services mapped yet.',

    closePanel: 'Close station panel',
    copyAddress: 'Copy address',
    addressCopied: 'Address copied',
    yourPriceLabel: (fuelShort) => `Your price · ${fuelShort}`,
    pumpSignLabel: 'Pump sign',
    offRouteDetour: (km) => `+${km} off route`,
    costSectionTitle: 'What this fill costs',
    fuelCostRow: (liters, unitPrice) => `Fuel (${liters} L × ${unitPrice} €)`,
    roundTripRow: (km, consumption) => `Round trip (${km} @ ${consumption} L/100)`,
    detourFuelRow: (km, consumption) => `Off-route detour (${km} @ ${consumption} L/100)`,
    driveTimeRow: (mins, hourlyEur) => `Drive time (~${mins} min @ ${hourlyEur}/h)`,
    trueTotalRow: 'True trip total',
    verdictSaves: (amt) => `Saves ${amt} vs filling nearby`,
    verdictCostsMore: (amt) => `Costs ${amt} more than filling nearby`,
    verdictAverage: 'Matches nearby average price',
    verifiedPriceTitle: 'Verified price',
    cautionPriceTitle: 'Unconfirmed price',
    trollQuarantinedTitle: 'Suspicious price quarantined',
    trollQuarantinedHint: 'Hidden from #1 picks and alerts until local drivers verify it.',
    detourTrapTitle: 'Not worth the detour',
    vsNearbyMedian: (signedCents) => `${signedCents} c/L vs nearby`,
    vsNationalMedian: (signedCents) => `${signedCents} c/L vs all Finland`,
    reportedBy: (name) => `by ${name}`,
    photoOcrBadge: 'Photo OCR',
    accurateBtn: (count) => `Accurate (${count})`,
    wrongBtn: (count) => `Wrong (${count})`,
    allPumpGradesTitle: 'All pump grades',
    tapToSwitchFuel: 'Tap to switch',
    updatePriceCta: 'Update price or scan pylon',

    routeTitle: 'Route Fuel Finder',
    routeFrom: 'From',
    routeTo: 'To',
    routeMyLocation: (place) => `My location (${place})`,
    routeSearchFromPlaceholder: 'City, address, or my location...',
    routeSearchToPlaceholder: 'Any Finnish town, address, or resort...',
    routeSwapAria: 'Swap start and destination',
    routeMaxDetour: 'Max detour',
    routeFindStops: 'Find stops',
    routeRouting: 'Routing...',
    routeEdit: 'Edit',
    routeClear: 'Clear',
    routeSamePlaceError: 'Pick two different places to build a route.',
    routeStopsCount: (n) => `${n} ${n === 1 ? 'stop' : 'stops'}`,
    routePopularTitle: 'Popular Finnish highways',
    routeRecentTitle: 'Recent routes',
    routeWhereToStop: 'Where along the drive',
    routeSegAny: 'Anywhere',
    routeSegEarly: 'Start',
    routeSegMid: 'Halfway',
    routeSegArrival: 'Arrival',
    routeRangeLimit: 'Fuel range left',
    routeRangeAny: 'Full tank',
    routeRangeMax: (km) => `≤ ${km} km`,
    routeSortBest: 'Best deal',
    routeSortAlong: 'Along route',
    routeSortCheapest: 'Cheapest',
    routePitStopPerks: 'Pit-stop perks',
    routeAtKm: (km) => `at ${km}`,
    routeOffHighway: (km) => `+${km} off route`,
    routeSearchingPlaces: 'Searching Finland...',
    routeNoStopsInWindow: 'No stops match this section or perk filter.',
    routeResetWindow: 'Reset route filters',
  },
  fi: {
    navExplore: 'Asemat',
    navRoute: 'Reitti',
    navRadar: 'Tutka',
    navRanks: 'Kuskit',
    navDiscounts: 'Edut',
    navGarage: 'Autotalli',
    navSettings: 'Asetukset',

    reportPrice: 'Ilmoita hinta',
    locating: 'Paikannetaan...',
    yourLocation: 'Sijaintisi',
    largeTextToggle: 'Iso teksti',

    searchPlaceholder: 'Hae kaupunki, katu tai ketju...',
    filter: 'Suodata',
    sortBest: 'Paras diili',
    sortClosest: 'Lähin',
    sortCheapest: 'Halvin',
    nearbyStations: (n) => `${n} ${n === 1 ? 'asema' : 'asemaa'} lähellä`,
    matchingStations: (n) => `${n} ${n === 1 ? 'asema' : 'asemaa'} löytyi`,
    topPickLabel: 'Paras valinta juuri nyt',
    driveThere: 'Aja asemalle',
    details: 'Tiedot',
    minDrive: (m) => `${Math.max(1, m)} min ajo`,
    bestChoice: 'Paras valinta',
    bestStop: 'Paras pysähdys',
    possibleTroll: 'Epäilyttävä hinta',
    tooFar: 'Liian kaukana — ajo maksaa enemmän',
    savesAmount: (amt) => `Säästät ${amt}`,
    fillCost: (amt) => `${amt} tankkaus`,
    withDiscount: (lbl, cents) => `${lbl} (-${cents} snt)`,
    showMore: (shown, total) => `Näytä lisää (${shown} / ${total})`,
    noMatchesTitle: 'Ei hakua vastaavia asemia',
    noMatchesHint: 'Tyhjennä suodattimet tai hae toista paikkakuntaa.',
    clearFilters: 'Tyhjennä suodattimet',
    clearRoute: 'Poista reitti',
    chainsInFinland: 'Ketjut Suomessa',
    stationPerks: 'Aseman palvelut',
    hideTrolls: (n) => `Piilota epäilyttävät hinnat (${n})`,
    navigateAria: (name) => `Aloita navigointi kohteeseen ${name}`,
    radarHintFillNow: 'Hinnat nousevat lähellä — tankkaa tänään',
    radarHintFillSoon: 'Hinnat nousevat usein keskiviikkona — tankkaa tänään',
    radarHintWatch: 'Hyvä hetki tankata tänään',
    radarHintWait: 'Hinnat laskussa — ei kiirettä',
    mapToggleList: (n) => (n === null ? 'Lista' : `Lista (${n})`),
    mapToggleMap: 'Kartta',
    bestNetPill: 'Paras valinta',
    bestRoutePill: 'Paras pysähdys reitillä',
    searchThisArea: 'Hae tältä alueelta',
    collapsePanel: 'Piilota asemalista',
    expandPanel: 'Näytä asemalista',
    perkLabels: {
      '24_7': '24/7 auki',
      car_wash: 'Autopesu',
      touchless_wash: 'Harjaton pesu',
      free_air: 'Ilmainen ilma',
      vacuum: 'Imuri',
      high_flow_diesel: 'Raskas diesel',
      shop_cafe: 'Kahvila & kauppa',
      ev_fast: 'Pikalataus (EV)',
    },
    perkShorts: {
      '24_7': '24/7',
      car_wash: 'Autopesu',
      touchless_wash: 'Harjaton pesu',
      free_air: 'Ilma',
      vacuum: 'Imuri',
      high_flow_diesel: 'Raskas diesel',
      shop_cafe: 'Kahvila',
      ev_fast: 'EV-pikalataus',
    },
    stationPerksTitle: 'Aseman palvelut',
    verifyPerks: 'Muokkaa palveluita',
    doneLabel: 'Valmis',
    perksEditHint: 'Napauta vahvistaaksesi tai korjataksesi aseman palvelut.',
    noPerksListed: 'Lisäpalveluita ei vielä merkitty.',

    closePanel: 'Sulje asematiedot',
    copyAddress: 'Kopioi osoite',
    addressCopied: 'Osoite kopioitu',
    yourPriceLabel: (fuelShort) => `Sinun hintasi · ${fuelShort}`,
    pumpSignLabel: 'Tolppahinta',
    offRouteDetour: (km) => `+${km} sivuun reitiltä`,
    costSectionTitle: 'Tankkauksen todellinen hinta',
    fuelCostRow: (liters, unitPrice) => `Polttoaine (${liters} L × ${unitPrice} €)`,
    roundTripRow: (km, consumption) => `Edestakaisin (${km} · ${consumption} L/100)`,
    detourFuelRow: (km, consumption) => `Kiertotie (${km} · ${consumption} L/100)`,
    driveTimeRow: (mins, hourlyEur) => `Ajoaika (~${mins} min · ${hourlyEur}/h)`,
    trueTotalRow: 'Todellinen kokonaishinta',
    verdictSaves: (amt) => `Säästät ${amt} lähialueeseen verrattuna`,
    verdictCostsMore: (amt) => `Maksaa ${amt} enemmän kuin lähellä`,
    verdictAverage: 'Vastaa lähialueen keskihintaa',
    verifiedPriceTitle: 'Vahvistettu hinta',
    cautionPriceTitle: 'Vahvistamaton hinta',
    trollQuarantinedTitle: 'Epäilyttävä hinta karanteenissa',
    trollQuarantinedHint: 'Piilotettu kärkisijoilta ja hälytyksistä, kunnes autoilijat vahvistavat sen.',
    detourTrapTitle: 'Ei kannata ajaa',
    vsNearbyMedian: (signedCents) => `${signedCents} snt/L lähialueesta`,
    vsNationalMedian: (signedCents) => `${signedCents} snt/L koko maasta`,
    reportedBy: (name) => `ilmoitti ${name}`,
    photoOcrBadge: 'Kuva-OCR',
    accurateBtn: (count) => `Oikein (${count})`,
    wrongBtn: (count) => `Väärin (${count})`,
    allPumpGradesTitle: 'Kaikki polttoaineet',
    tapToSwitchFuel: 'Vaihda napauttamalla',
    updatePriceCta: 'Päivitä hinta tai kuvaa tolppa',

    routeTitle: 'Reitin tankkauspaikat',
    routeFrom: 'Mistä',
    routeTo: 'Mihin',
    routeMyLocation: (place) => `Oma sijainti (${place})`,
    routeSearchFromPlaceholder: 'Kaupunki, osoite tai oma sijainti...',
    routeSearchToPlaceholder: 'Mikä tahansa kunta, osoite tai kohde...',
    routeSwapAria: 'Vaihda lähtöpaikka ja määränpää',
    routeMaxDetour: 'Maks. kiertotie',
    routeFindStops: 'Etsi pysähdykset',
    routeRouting: 'Haetaan reittiä...',
    routeEdit: 'Muokkaa',
    routeClear: 'Tyhjennä',
    routeSamePlaceError: 'Valitse kaksi eri kohdetta reittiä varten.',
    routeStopsCount: (n) => `${n} ${n === 1 ? 'pysähdys' : 'pysähdystä'}`,
    routePopularTitle: 'Suositut Suomen reitit',
    routeRecentTitle: 'Viimeisimmät reitit',
    routeWhereToStop: 'Missä kohtaa matkaa',
    routeSegAny: 'Koko matka',
    routeSegEarly: 'Alussa',
    routeSegMid: 'Puoliväli',
    routeSegArrival: 'Perillä',
    routeRangeLimit: 'Toimintamatkaa jäljellä',
    routeRangeAny: 'Täysi tankki',
    routeRangeMax: (km) => `≤ ${km} km`,
    routeSortBest: 'Paras diili',
    routeSortAlong: 'Matkan varrella',
    routeSortCheapest: 'Halvin',
    routePitStopPerks: 'Pysähdyksen palvelut',
    routeAtKm: (km) => `${km} kohdalla`,
    routeOffHighway: (km) => `+${km} reitiltä`,
    routeSearchingPlaces: 'Haetaan Suomesta...',
    routeNoStopsInWindow: 'Ei pysähdyksiä valituilla reittisuodattimilla.',
    routeResetWindow: 'Nollaa reittisuodattimet',
  },
};

export function detectBrowserLanguage(
  preferredLanguages?: readonly string[] | null
): Language {
  const list =
    preferredLanguages && preferredLanguages.length > 0
      ? preferredLanguages
      : typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
        ? [navigator.language]
        : []
      : [];

  for (const code of list) {
    const lower = code.trim().toLowerCase();
    if (lower === 'fi' || lower.startsWith('fi-')) return 'fi';
    if (lower === 'en' || lower.startsWith('en-')) return 'en';
  }
  return 'en';
}

export function formatPriceNum(val: number, lang: Language): string {
  const fixed = val.toFixed(3);
  return lang === 'fi' ? fixed.replace('.', ',') : fixed;
}

export function formatEur(val: number, lang: Language): string {
  const fixed = val.toFixed(2);
  return lang === 'fi' ? `${fixed.replace('.', ',')} €` : `€${fixed}`;
}

export function formatKm(val: number, lang: Language): string {
  const fixed = val.toFixed(1);
  return lang === 'fi' ? `${fixed.replace('.', ',')} km` : `${fixed} km`;
}

export function formatDecimal(val: number, decimals: number, lang: Language): string {
  const fixed = val.toFixed(decimals);
  return lang === 'fi' ? fixed.replace('.', ',') : fixed;
}

export type FreshnessTier = 'fresh' | 'aging' | 'stale';

export interface PriceFreshness {
  tier: FreshnessTier;
  ageMinutes: number;
  relative: string;
  updatedLabel: string;
  staleNote: string | null;
}

export function formatRelativeTime(isoDate: string, lang: Language): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(0, Math.round(diffMs / 60_000));
  if (mins < 2) return lang === 'fi' ? 'juuri nyt' : 'just now';
  if (mins < 60) return lang === 'fi' ? `${mins} min sitten` : `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return lang === 'fi' ? `${hrs} t sitten` : `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return lang === 'fi' ? `${days} pv sitten` : `${days}d ago`;
}

export function getPriceFreshness(isoDate: string, lang: Language): PriceFreshness {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const ageMinutes = Math.round(diffMs / 60_000);
  const relative = formatRelativeTime(isoDate, lang);

  let tier: FreshnessTier = 'fresh';
  if (ageMinutes >= 720) {
    tier = 'stale';
  } else if (ageMinutes >= 120) {
    tier = 'aging';
  }

  const updatedLabel =
    lang === 'fi' ? `Päivitetty ${relative}` : `Updated ${relative}`;
  const staleNote =
    tier === 'stale'
      ? lang === 'fi'
        ? 'voi olla vanhentunut'
        : 'may be outdated'
      : null;

  return {
    tier,
    ageMinutes,
    relative,
    updatedLabel,
    staleNote,
  };
}
