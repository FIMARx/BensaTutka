export type KnownCarBrandId =
  | 'seat'
  | 'cupra'
  | 'volkswagen'
  | 'audi'
  | 'bmw'
  | 'mercedes'
  | 'volvo'
  | 'toyota'
  | 'skoda'
  | 'ford'
  | 'kia'
  | 'hyundai'
  | 'opel'
  | 'renault'
  | 'citroen'
  | 'peugeot'
  | 'nissan'
  | 'mazda'
  | 'honda'
  | 'mitsubishi'
  | 'tesla'
  | 'polestar'
  | 'porsche'
  | 'saab'
  | 'subaru'
  | 'suzuki'
  | 'fiat'
  | 'alfa_romeo'
  | 'lexus'
  | 'mini'
  | 'dacia'
  | 'jeep'
  | 'land_rover'
  | 'chevrolet'
  | 'mg'
  | 'smart'
  | 'jaguar'
  | 'ram'
  | 'cadillac'
  | 'infiniti'
  | 'iveco'
  | 'man'
  | 'scania'
  | 'maserati'
  | 'generic'
  | 'custom';

export interface CarBrandInfo {
  id: KnownCarBrandId;
  monogram: string;
  accentHex: string;
  bgHex: string;
}

interface BrandSpec {
  id: KnownCarBrandId;
  aliases: string[];
  monogram: string;
  accentHex: string;
  bgHex: string;
}

const KNOWN_BRANDS: BrandSpec[] = [
  { id: 'seat', aliases: ['seat'], monogram: 'S', accentHex: '#E11D48', bgHex: '#231319' },
  { id: 'cupra', aliases: ['cupra'], monogram: 'C', accentHex: '#C27849', bgHex: '#211813' },
  { id: 'volkswagen', aliases: ['volkswagen', 'vw', 'volkkari'], monogram: 'VW', accentHex: '#3B82F6', bgHex: '#121B2B' },
  { id: 'audi', aliases: ['audi'], monogram: 'AU', accentHex: '#E2E8F0', bgHex: '#181B22' },
  { id: 'bmw', aliases: ['bmw', 'bemari'], monogram: 'BMW', accentHex: '#38BDF8', bgHex: '#111D29' },
  { id: 'mercedes', aliases: ['mercedes', 'mercedesbenz', 'mb', 'mersu', 'merc'], monogram: 'MB', accentHex: '#E2E8F0', bgHex: '#171A21' },
  { id: 'volvo', aliases: ['volvo'], monogram: 'V', accentHex: '#60A5FA', bgHex: '#131C2B' },
  { id: 'toyota', aliases: ['toyota'], monogram: 'T', accentHex: '#EF4444', bgHex: '#241416' },
  { id: 'skoda', aliases: ['skoda'], monogram: 'SK', accentHex: '#4ADE80', bgHex: '#112219' },
  { id: 'ford', aliases: ['ford'], monogram: 'F', accentHex: '#3B82F6', bgHex: '#111C2E' },
  { id: 'kia', aliases: ['kia'], monogram: 'KIA', accentHex: '#F43F5E', bgHex: '#241318' },
  { id: 'hyundai', aliases: ['hyundai'], monogram: 'H', accentHex: '#60A5FA', bgHex: '#121C2A' },
  { id: 'opel', aliases: ['opel', 'vauxhall'], monogram: 'O', accentHex: '#FACC15', bgHex: '#242012' },
  { id: 'renault', aliases: ['renault', 'rellu'], monogram: 'R', accentHex: '#FACC15', bgHex: '#231F12' },
  { id: 'citroen', aliases: ['citroen', 'sitikka'], monogram: 'C', accentHex: '#F87171', bgHex: '#241517' },
  { id: 'peugeot', aliases: ['peugeot', 'poso', 'peuge'], monogram: 'P', accentHex: '#60A5FA', bgHex: '#131B2A' },
  { id: 'nissan', aliases: ['nissan'], monogram: 'N', accentHex: '#E2E8F0', bgHex: '#191C22' },
  { id: 'mazda', aliases: ['mazda'], monogram: 'M', accentHex: '#CBD5E1', bgHex: '#181B22' },
  { id: 'honda', aliases: ['honda'], monogram: 'H', accentHex: '#EF4444', bgHex: '#241416' },
  { id: 'mitsubishi', aliases: ['mitsubishi', 'mitsu'], monogram: 'M', accentHex: '#EF4444', bgHex: '#241315' },
  { id: 'tesla', aliases: ['tesla'], monogram: 'T', accentHex: '#EF4444', bgHex: '#241315' },
  { id: 'polestar', aliases: ['polestar'], monogram: 'P', accentHex: '#F8FAFC', bgHex: '#171A20' },
  { id: 'porsche', aliases: ['porsche'], monogram: 'P', accentHex: '#F59E0B', bgHex: '#241C11' },
  { id: 'saab', aliases: ['saab'], monogram: 'S', accentHex: '#38BDF8', bgHex: '#121D2A' },
  { id: 'subaru', aliases: ['subaru'], monogram: 'SB', accentHex: '#3B82F6', bgHex: '#111B2E' },
  { id: 'suzuki', aliases: ['suzuki'], monogram: 'S', accentHex: '#EF4444', bgHex: '#241416' },
  { id: 'fiat', aliases: ['fiat'], monogram: 'FI', accentHex: '#EF4444', bgHex: '#231416' },
  { id: 'alfa_romeo', aliases: ['alfaromeo'], monogram: 'AR', accentHex: '#E11D48', bgHex: '#241319' },
  { id: 'lexus', aliases: ['lexus'], monogram: 'L', accentHex: '#CBD5E1', bgHex: '#181B22' },
  { id: 'mini', aliases: ['mini'], monogram: 'MN', accentHex: '#E2E8F0', bgHex: '#181B22' },
  { id: 'dacia', aliases: ['dacia'], monogram: 'DC', accentHex: '#84CC16', bgHex: '#192212' },
  { id: 'jeep', aliases: ['jeep'], monogram: 'JP', accentHex: '#84CC16', bgHex: '#182113' },
  { id: 'land_rover', aliases: ['landrover', 'rangerover'], monogram: 'LR', accentHex: '#22C55E', bgHex: '#112217' },
  { id: 'chevrolet', aliases: ['chevrolet', 'chevy'], monogram: 'CH', accentHex: '#F59E0B', bgHex: '#231C12' },
  { id: 'mg', aliases: ['mg', 'mgmotor'], monogram: 'MG', accentHex: '#EF4444', bgHex: '#241416' },
  { id: 'smart', aliases: ['smart'], monogram: 'SM', accentHex: '#F59E0B', bgHex: '#231C12' },
  { id: 'jaguar', aliases: ['jaguar'], monogram: 'JG', accentHex: '#CBD5E1', bgHex: '#181B22' },
  { id: 'ram', aliases: ['ram'], monogram: 'RAM', accentHex: '#CBD5E1', bgHex: '#181B22' },
  { id: 'cadillac', aliases: ['cadillac'], monogram: 'CD', accentHex: '#CBD5E1', bgHex: '#181B22' },
  { id: 'infiniti', aliases: ['infiniti'], monogram: 'IN', accentHex: '#CBD5E1', bgHex: '#181B22' },
  { id: 'iveco', aliases: ['iveco'], monogram: 'IV', accentHex: '#3B82F6', bgHex: '#121B2B' },
  { id: 'man', aliases: ['man'], monogram: 'MAN', accentHex: '#EF4444', bgHex: '#241416' },
  { id: 'scania', aliases: ['scania'], monogram: 'SC', accentHex: '#EF4444', bgHex: '#241416' },
  { id: 'maserati', aliases: ['maserati'], monogram: 'MS', accentHex: '#60A5FA', bgHex: '#121C2A' },
];

const CUSTOM_PALETTE: Array<{ accentHex: string; bgHex: string }> = [
  { accentHex: '#FF7A1A', bgHex: '#241911' },
  { accentHex: '#38BDF8', bgHex: '#111D29' },
  { accentHex: '#34D399', bgHex: '#11221B' },
  { accentHex: '#F59E0B', bgHex: '#241D11' },
  { accentHex: '#A78BFA', bgHex: '#1B1629' },
  { accentHex: '#FB7185', bgHex: '#241419' },
];

const UNNAMED_TOKENS = new Set(['', 'my', 'oma', 'mycar', 'omaauto', 'car', 'auto']);

function normalizeKey(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function makeMonogram(raw: string): string {
  const words = raw
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  const clean = words[0] ?? '';
  return clean.slice(0, 2).toUpperCase() || '?';
}

export function resolveCarBrand(make: string): CarBrandInfo {
  const key = normalizeKey(make);
  if (UNNAMED_TOKENS.has(key)) {
    return { id: 'generic', monogram: '', accentHex: '#94A3B8', bgHex: '#1A1E26' };
  }

  for (const spec of KNOWN_BRANDS) {
    if (spec.aliases.includes(key)) {
      return {
        id: spec.id,
        monogram: spec.monogram,
        accentHex: spec.accentHex,
        bgHex: spec.bgHex,
      };
    }
  }

  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  const tone = CUSTOM_PALETTE[hash % CUSTOM_PALETTE.length];
  return {
    id: 'custom',
    monogram: makeMonogram(make),
    accentHex: tone.accentHex,
    bgHex: tone.bgHex,
  };
}
