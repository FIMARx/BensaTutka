import rawFinlandStations from './finlandStationsAll.json';
import type {
  AlertSettings,
  CarProfile,
  CityHub,
  LoyaltyWallet,
  Station,
  StationBrand,
  StationPerk,
} from '../types/fuel';

interface CompactRawStation {
  i: string;
  n: string;
  b: StationBrand;
  c: string;
  a: string;
  la: number;
  ln: number;
  p: StationPerk[];
  e85: number;
}

export const FINLAND_HUBS: CityHub[] = [
  { id: 'helsinki', name: 'Helsinki', region: 'Uusimaa', lat: 60.1699, lng: 24.9384 },
  { id: 'espoo', name: 'Espoo', region: 'Uusimaa', lat: 60.2055, lng: 24.6559 },
  { id: 'vantaa', name: 'Vantaa', region: 'Uusimaa', lat: 60.2934, lng: 25.0378 },
  { id: 'tampere', name: 'Tampere', region: 'Pirkanmaa', lat: 61.4978, lng: 23.761 },
  { id: 'turku', name: 'Turku', region: 'Varsinais-Suomi', lat: 60.4518, lng: 22.2666 },
  { id: 'oulu', name: 'Oulu', region: 'Pohjois-Pohjanmaa', lat: 65.0121, lng: 25.4651 },
  { id: 'jyvaskyla', name: 'Jyväskylä', region: 'Keski-Suomi', lat: 62.2426, lng: 25.7473 },
  { id: 'lahti', name: 'Lahti', region: 'Päijät-Häme', lat: 60.9827, lng: 25.6612 },
  { id: 'kuopio', name: 'Kuopio', region: 'Pohjois-Savo', lat: 62.8924, lng: 27.677 },
  { id: 'pori', name: 'Pori', region: 'Satakunta', lat: 61.4851, lng: 21.7974 },
  { id: 'vaasa', name: 'Vaasa', region: 'Pohjanmaa', lat: 63.0951, lng: 21.6165 },
  { id: 'seinajoki', name: 'Seinäjoki', region: 'Etelä-Pohjanmaa', lat: 62.7903, lng: 22.8403 },
  { id: 'joensuu', name: 'Joensuu', region: 'Pohjois-Karjala', lat: 62.601, lng: 29.7636 },
  { id: 'lappeenranta', name: 'Lappeenranta', region: 'Etelä-Karjala', lat: 61.0587, lng: 28.1887 },
  { id: 'hameenlinna', name: 'Hämeenlinna', region: 'Kanta-Häme', lat: 60.996, lng: 24.4643 },
  { id: 'porvoo', name: 'Porvoo', region: 'Uusimaa', lat: 60.3923, lng: 25.6651 },
  { id: 'rovaniemi', name: 'Rovaniemi', region: 'Lappi', lat: 66.5039, lng: 25.7294 },
];

export const DEFAULT_CARS: CarProfile[] = [
  {
    id: 'car-default',
    name: 'My Car',
    make: 'My',
    model: 'Car',
    fuelType: '95E10',
    consumptionPer100km: 6.5,
    tankLiters: 50,
    typicalFillLiters: 45,
    hourlyTimeValueEur: 0,
  },
];

export const DEFAULT_LOYALTY_WALLET: LoyaltyWallet = {
  st1WayEnabled: false,
  st1WayCentsPerLiter: 2.0,
  nesteAppEnabled: false,
  nesteCentsPerLiter: 2.5,
  kPlussaEnabled: false,
  kPlussaCentsPerLiter: 1.0,
  abcMobileEnabled: false,
  sBonusPercent: 3,
  sMaksutapaetu: false,
  seoCardEnabled: false,
  seoCentsPerLiter: 1.5,
  includeCashbackAndPoints: true,
  annualKm: 18_000,
};

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  hikeContagionEnabled: true,
  targetPriceEnabled: false,
  targetEffectivePriceByFuel: {
    '95E10': 1.71,
    '98E5': 1.79,
    diesel: 1.68,
    RE85: 1.32,
  },
  targetRadiusKm: 15,
  localLowAlertEnabled: true,
  browserNotificationsEnabled: false,
};

function loadNationwideStations(): Station[] {
  const compact = rawFinlandStations as CompactRawStation[];

  return compact.map((s) => ({
    id: s.i,
    name: s.n,
    brand: s.b,
    city: s.c,
    region: s.la >= 65.5 ? 'Pohjois-Suomi' : s.la >= 62.5 ? 'Keski-Suomi' : 'Etelä-Suomi',
    address: s.a,
    lat: s.la,
    lng: s.ln,
    perks: [...s.p],
    prices: {},
    supportsRe85: s.e85 === 1,
  }));
}

export const INITIAL_FINLAND_STATIONS: Station[] = loadNationwideStations();
