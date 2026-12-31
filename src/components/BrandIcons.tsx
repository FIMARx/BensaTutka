import React, { useId } from 'react';
import { BRAND_COLORS, type StationBrand } from '../types/fuel';

export interface StationLogoSpec {
  src: string;
  alt: string;
  padClass?: string;
  bg?: string;
  pinFullBleed?: boolean;
}

const mkLogo = (
  file: string,
  alt: string,
  padClass = 'p-0.5',
  bg = '#FFFFFF',
  pinFullBleed?: boolean
): StationLogoSpec => ({
  src: `/logos/${file}`,
  alt,
  padClass,
  bg,
  ...(pinFullBleed ? { pinFullBleed: true } : {}),
});

export const BRAND_LOGO_MAP: Record<StationBrand, StationLogoSpec> = {
  St1: mkLogo('st1.svg', 'St1', 'p-1'),
  Neste: mkLogo('neste.svg', 'Neste', 'px-1.5 py-1'),
  'Neste Express': mkLogo('neste.svg', 'Neste Express', 'px-1.5 py-1'),
  ABC: mkLogo('abc.svg', 'ABC'),
  SEO: mkLogo('seo.png', 'SEO', 'px-1.5 py-1'),
  Other: { src: '', alt: 'Other', padClass: 'p-0.5', bg: '#272C36' },
};

const NAMED_CHAIN_LOGOS: Array<[RegExp, StationLogoSpec]> = [
  [/\bokq8\b/i, mkLogo('okq8.svg', 'OKQ8', 'px-1 py-0.5')],
  [/\bpreem\b/i, mkLogo('preem.svg', 'Preem', 'p-0', '#FFAC3A', true)],
  [/\bingo\b/i, mkLogo('ingo.svg', 'INGO', 'p-0', '#FF7000', true)],
  [/\bcircle\s*k\b/i, mkLogo('circlek.svg', 'Circle K')],
  [/\bgasum\b/i, mkLogo('gasum.png', 'Gasum', 'px-1 py-0.5')],
  [/\bgulf\b/i, mkLogo('gulf.svg', 'Gulf')],
  [/\bbig(?:\b|-)/i, mkLogo('big-biokaasu.png', 'BIG Biokaasu', 'p-0.5', '#12161E')],
  [/kärkkäinen|karkkainen/i, mkLogo('karkkainen.svg', 'Kärkkäinen')],
  [/\britoil\b/i, mkLogo('ritoil.svg', 'Ritoil')],
  [/\bese\b/i, mkLogo('ese.png', 'ESE', 'px-1 py-0.5')],
  [/\btarmo\b/i, mkLogo('tarmo.png', 'Tarmo')],
  [/\bgt\b/i, mkLogo('gt.svg', 'GT', 'p-0', '#E6007E', true)],
  [/\bysi5\b/i, mkLogo('ysi5.svg', 'Ysi5', 'p-0', '#112240', true)],
  [/\bunion\b/i, mkLogo('union.svg', 'Union', 'p-0', '#003580', true)],
  [/\bk-(?:market|kauppa|mäkeläisen|makelaisen)/i, mkLogo('k-market.svg', 'K-Market', 'px-1 py-0.5')],
  [/\bm\s*plus\b/i, mkLogo('mplus.png', 'M Plus', 'px-1 py-0.5')],
  [/\bcefmof\b/i, mkLogo('cefmof.png', 'Cefmof Hydrogen')],
  [/\bsnellman\b/i, mkLogo('snellman.png', 'Snellman')],
  [/\bmustankorkea\b/i, mkLogo('mustankorkea.svg', 'Mustankorkea', 'p-0.5', '#181C24')],
  [/lempäälän\s*lämpö|lempaalan\s*lampo/i, mkLogo('lempaalanlampo.svg', 'Lempäälän Lämpö', 'px-1 py-0.5')],
  [/\bmetener\b/i, mkLogo('metener.svg', 'Metener', 'px-1 py-0.5', '#0E5A36')],
  [/\bwega\b/i, mkLogo('wega.svg', 'Wega Fuels', 'px-1 py-0.5', '#102438')],
  [/\bdemeca\b/i, mkLogo('demeca.png', 'Demeca', 'px-1 py-0.5')],
  [/\bjep(?:uan|po)\b/i, mkLogo('jeppobiogas.png', 'Jeppo Biogas', 'px-1 py-0.5')],
  [/ruskon\s*biokaasu/i, mkLogo('kiertokaari.png', 'Kiertokaari')],
  [/auran\s*keidas/i, mkLogo('aurankeidas.png', 'Auran Keidas', 'px-1 py-0.5')],
  [/onnenliekki/i, mkLogo('tuuri.png', 'Onnenliekki Tuuri')],
  [/suomutuntur/i, mkLogo('suomu.png', 'Suomutunturi')],
  [/martinselko/i, mkLogo('martinselkonen.png', 'Martinselkonen')],
  [/napapiirin\s*järvilomat|napapiirin\s*jarvilomat/i, mkLogo('napapiirin.png', 'Napapiirin Järvilomat')],
  // EV fast-charging networks (Finland)
  [/\blidl\b/i, mkLogo('lidl.svg', 'Lidl')],
  [/\bk-lataus\b|\bk auto\b/i, mkLogo('klataus.png', 'K-Lataus')],
  [/\btesla\b/i, mkLogo('tesla.png', 'Tesla')],
  [/\brecharge\b/i, mkLogo('recharge.webp', 'Recharge', 'p-0', '#EB690B', true)],
  [/\bionity\b/i, mkLogo('ionity.png', 'IONITY')],
  [/\bvirta\b/i, mkLogo('virta.png', 'Virta')],
  [/\bhelen\b/i, mkLogo('helen.png', 'Helen')],
  [/\bplugit\b/i, mkLogo('plugit.ico', 'Plugit')],
  [/\beparking\b/i, mkLogo('eparking.webp', 'eParking')],
  [/\bwolttinen\b/i, mkLogo('wolttinen.png', 'Wolttinen')],
  [/\bwattery\b/i, mkLogo('wattery.png', 'Wattery')],
  [/\baimo\b/i, mkLogo('aimo.png', 'Aimo Charge')],
  [/\ballego\b/i, mkLogo('allego.png', 'Allego', 'p-0', '#BCE27F', true)],
  [/\bevenli\b/i, mkLogo('evenli.jpg', 'Evenli')],
  [/\bfutura\b/i, BRAND_LOGO_MAP.Neste],
  [/^st\s*1\b|^st$/i, BRAND_LOGO_MAP.St1],
];

/** Resolves the real official brand logo for any station, including Swedish & Finnish chains under brand='Other'. */
export function getStationLogo(brand: StationBrand, stationName?: string): StationLogoSpec {
  if (brand !== 'Other') return BRAND_LOGO_MAP[brand];
  if (stationName) {
    for (const [match, logo] of NAMED_CHAIN_LOGOS) {
      if (match.test(stationName)) return logo;
    }
  }
  return BRAND_LOGO_MAP.Other;
}

export const BensaTutkaLogo: React.FC<{ size?: number }> = ({ size = 26 }) => {
  const uid = useId();
  const bgId = `${uid}-bg`;
  const amberId = `${uid}-amber`;
  const sweepId = `${uid}-sweep`;
  const pivotId = `${uid}-pivot`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <radialGradient id={bgId} cx="50%" cy="46%" r="65%">
          <stop offset="0%" stopColor="#1B202A" />
          <stop offset="100%" stopColor="#0E1117" />
        </radialGradient>
        <linearGradient id={amberId} x1="36" y1="24" x2="96" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFA538" />
          <stop offset="55%" stopColor="#FF7A1A" />
          <stop offset="100%" stopColor="#F05A0A" />
        </linearGradient>
        <linearGradient id={sweepId} x1="94" y1="42" x2="72" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF8F2E" stopOpacity="0.65" />
          <stop offset="62%" stopColor="#FF6B1A" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FF6B1A" stopOpacity="0.04" />
        </linearGradient>
        <radialGradient id={pivotId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#C8D1DC" />
        </radialGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill={`url(#${bgId})`} />
      <rect
        x="1"
        y="1"
        width="126"
        height="126"
        rx="27"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="2"
      />
      <circle cx="64" cy="68" r="42" stroke="#364050" strokeWidth="2.4" />
      <circle cx="64" cy="68" r="30.5" stroke="#364050" strokeOpacity="0.7" strokeWidth="1.8" />
      <path d="M64 68 L95.21 39.90 A42 42 0 0 1 92.10 99.21 Z" fill={`url(#${sweepId})`} />
      <path
        d="M95.21 39.90 A42 42 0 0 1 92.10 99.21"
        stroke={`url(#${amberId})`}
        strokeWidth="3.6"
        strokeLinecap="butt"
      />
      <path
        d="M81.6 58.3 A20 20 0 1 1 44 68 C44 56.5 54 42 64 26 C69.2 34.2 74 42 77.6 49"
        stroke={`url(#${amberId})`}
        strokeWidth="6.2"
        strokeLinejoin="miter"
        strokeLinecap="butt"
      />
      <path d="M62 66 L96.25 38.96 L66.5 70.5 Z" fill={`url(#${amberId})`} />
      <circle cx="64" cy="68" r="5.6" fill={`url(#${pivotId})`} />
    </svg>
  );
};

export const WazeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M19.5 11.2c0-4.2-3.5-7.4-8-7.4-4.7 0-8 3.1-8 7.2 0 1.4.4 2.5 1 3.4-.3.8-.9 1.2-1.7 1.3-.4 0-.5.6-.1.9 1.1.7 2.5 1.1 4 1.2a2.2 2.2 0 0 0 4.2.2h2.2a2.2 2.2 0 0 0 4.2-.4c1.4-.9 2.2-2.7 2.2-6.4Z"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="10.2" cy="10.2" r="1.1" fill="currentColor" />
    <circle cx="15" cy="10.2" r="1.1" fill="currentColor" />
    <path
      d="M9.8 13.4c.8.9 1.8 1.3 2.8 1.3 1.1 0 2-.4 2.8-1.3"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

export const GoogleMapsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.75a6.75 6.75 0 0 0-6.75 6.75c0 4.66 5.52 10.33 6.23 11.04a.75.75 0 0 0 1.04 0c.71-.71 6.23-6.38 6.23-11.04A6.75 6.75 0 0 0 12 2.75Z"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <circle cx="12" cy="9.5" r="2.4" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export const AppleMapsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.75" stroke="currentColor" strokeWidth="1.8" />
    <path
      d="M15.6 8.4 13.4 13.4 8.4 15.6 10.6 10.6 15.6 8.4Z"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="1.1" fill="currentColor" />
  </svg>
);

export const ChainBadge: React.FC<{
  brand: StationBrand;
  stationName?: string;
  size?: 'sm' | 'md';
}> = ({ brand, stationName, size = 'sm' }) => {
  const logo = getStationLogo(brand, stationName);
  if (!logo.src) {
    const isGas = Boolean(
      stationName && /biokaasu|biogas|kaasuasema|\bcng\b|\bcbg\b|\blbg\b|\bhydrogen\b/i.test(stationName)
    );
    return (
      <span
        style={{ backgroundColor: isGas ? '#0EA5E9' : '#FF6B1A' }}
        aria-label={stationName || brand}
        className={`inline-flex items-center justify-center rounded-md border border-black/15 text-white shrink-0 select-none ${
          size === 'md' ? 'w-12 h-8' : 'w-10 h-6'
        }`}
      >
        <svg
          width={size === 'md' ? 16 : 13}
          height={size === 'md' ? 16 : 13}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17" />
          <path d="M3 10h12" />
          <path d="M15 7h2a2 2 0 0 1 2 2v6a2 2 0 0 0 2 2v0a2 2 0 0 0 2-2V9.8a2 2 0 0 0-.6-1.4L19 5" />
        </svg>
      </span>
    );
  }
  return (
    <span
      style={{ backgroundColor: logo.bg ?? '#FFFFFF' }}
      className={`inline-flex items-center justify-center rounded-md border border-black/10 shrink-0 select-none overflow-hidden ${
        logo.padClass ?? 'p-1'
      } ${size === 'md' ? 'w-12 h-8' : 'w-10 h-6'}`}
    >
      <img
        src={logo.src}
        alt={logo.alt}
        width={size === 'md' ? 48 : 40}
        height={size === 'md' ? 32 : 24}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-contain block"
      />
    </span>
  );
};

export const BrandDot: React.FC<{ brand: StationBrand; size?: number }> = ({ brand, size = 8 }) => (
  <span
    aria-hidden="true"
    style={{
      width: size,
      height: size,
      backgroundColor: BRAND_COLORS[brand],
    }}
    className="inline-block rounded-[2px] shrink-0"
  />
);
