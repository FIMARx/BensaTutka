import React, { useId } from 'react';
import { BRAND_COLORS, type StationBrand } from '../types/fuel';

export interface StationLogoSpec {
  src: string;
  alt: string;
  padClass?: string;
  bg?: string;
  pinFullBleed?: boolean;
}

export const BRAND_LOGO_MAP: Record<StationBrand, StationLogoSpec> = {
  St1: { src: '/logos/st1.svg', alt: 'St1', padClass: 'p-1', bg: '#FFFFFF' },
  Neste: { src: '/logos/neste.svg', alt: 'Neste', padClass: 'px-1.5 py-1', bg: '#FFFFFF' },
  'Neste Express': { src: '/logos/neste.svg', alt: 'Neste Express', padClass: 'px-1.5 py-1', bg: '#FFFFFF' },
  ABC: { src: '/logos/abc.svg', alt: 'ABC', padClass: 'p-0.5', bg: '#FFFFFF' },
  SEO: { src: '/logos/seo.png', alt: 'SEO', padClass: 'px-1.5 py-1', bg: '#FFFFFF' },
  Other: { src: '', alt: 'Other', padClass: 'p-0.5', bg: '#272C36' },
};

const NAMED_CHAIN_LOGOS: Array<{ match: RegExp; logo: StationLogoSpec }> = [
  {
    match: /\bokq8\b/i,
    logo: { src: '/logos/okq8.svg', alt: 'OKQ8', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bpreem\b/i,
    logo: { src: '/logos/preem.svg', alt: 'Preem', padClass: 'p-0', bg: '#FFAC3A', pinFullBleed: true },
  },
  {
    match: /\bingo\b/i,
    logo: { src: '/logos/ingo.svg', alt: 'INGO', padClass: 'p-0', bg: '#FF7000', pinFullBleed: true },
  },
  {
    match: /\bcircle\s*k\b/i,
    logo: { src: '/logos/circlek.svg', alt: 'Circle K', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bgasum\b/i,
    logo: { src: '/logos/gasum.png', alt: 'Gasum', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bgulf\b/i,
    logo: { src: '/logos/gulf.svg', alt: 'Gulf', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bbig(?:\b|-)/i,
    logo: { src: '/logos/big-biokaasu.png', alt: 'BIG Biokaasu', padClass: 'p-0.5', bg: '#12161E' },
  },
  {
    match: /kärkkäinen|karkkainen/i,
    logo: { src: '/logos/karkkainen.svg', alt: 'Kärkkäinen', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\britoil\b/i,
    logo: { src: '/logos/ritoil.svg', alt: 'Ritoil', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bese\b/i,
    logo: { src: '/logos/ese.png', alt: 'ESE', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\btarmo\b/i,
    logo: { src: '/logos/tarmo.png', alt: 'Tarmo', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bgt\b/i,
    logo: { src: '/logos/gt.svg', alt: 'GT', padClass: 'p-0', bg: '#E6007E', pinFullBleed: true },
  },
  {
    match: /\bysi5\b/i,
    logo: { src: '/logos/ysi5.svg', alt: 'Ysi5', padClass: 'p-0', bg: '#112240', pinFullBleed: true },
  },
  {
    match: /\bunion\b/i,
    logo: { src: '/logos/union.svg', alt: 'Union', padClass: 'p-0', bg: '#003580', pinFullBleed: true },
  },
  {
    match: /\bk-(?:market|kauppa|mäkeläisen|makelaisen)/i,
    logo: { src: '/logos/k-market.svg', alt: 'K-Market', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bm\s*plus\b/i,
    logo: { src: '/logos/mplus.png', alt: 'M Plus', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bcefmof\b/i,
    logo: { src: '/logos/cefmof.png', alt: 'Cefmof Hydrogen', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bsnellman\b/i,
    logo: { src: '/logos/snellman.png', alt: 'Snellman', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bmustankorkea\b/i,
    logo: { src: '/logos/mustankorkea.svg', alt: 'Mustankorkea', padClass: 'p-0.5', bg: '#181C24' },
  },
  {
    match: /lempäälän\s*lämpö|lempaalan\s*lampo/i,
    logo: { src: '/logos/lempaalanlampo.svg', alt: 'Lempäälän Lämpö', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bmetener\b/i,
    logo: { src: '/logos/metener.svg', alt: 'Metener', padClass: 'px-1 py-0.5', bg: '#0E5A36' },
  },
  {
    match: /\bwega\b/i,
    logo: { src: '/logos/wega.svg', alt: 'Wega Fuels', padClass: 'px-1 py-0.5', bg: '#102438' },
  },
  {
    match: /\bdemeca\b/i,
    logo: { src: '/logos/demeca.png', alt: 'Demeca', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bjep(?:uan|po)\b/i,
    logo: { src: '/logos/jeppobiogas.png', alt: 'Jeppo Biogas', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /ruskon\s*biokaasu/i,
    logo: { src: '/logos/kiertokaari.png', alt: 'Kiertokaari', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /auran\s*keidas/i,
    logo: { src: '/logos/aurankeidas.png', alt: 'Auran Keidas', padClass: 'px-1 py-0.5', bg: '#FFFFFF' },
  },
  {
    match: /onnenliekki/i,
    logo: { src: '/logos/tuuri.png', alt: 'Onnenliekki Tuuri', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /suomutuntur/i,
    logo: { src: '/logos/suomu.png', alt: 'Suomutunturi', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /martinselko/i,
    logo: { src: '/logos/martinselkonen.png', alt: 'Martinselkonen', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /napapiirin\s*järvilomat|napapiirin\s*jarvilomat/i,
    logo: { src: '/logos/napapiirin.png', alt: 'Napapiirin Järvilomat', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  // EV fast-charging networks (Finland)
  {
    match: /\blidl\b/i,
    logo: { src: '/logos/lidl.svg', alt: 'Lidl', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bk-lataus\b|\bk auto\b/i,
    logo: { src: '/logos/klataus.png', alt: 'K-Lataus', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\btesla\b/i,
    logo: { src: '/logos/tesla.png', alt: 'Tesla', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\brecharge\b/i,
    logo: { src: '/logos/recharge.webp', alt: 'Recharge', padClass: 'p-0', bg: '#EB690B', pinFullBleed: true },
  },
  {
    match: /\bionity\b/i,
    logo: { src: '/logos/ionity.png', alt: 'IONITY', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bvirta\b/i,
    logo: { src: '/logos/virta.png', alt: 'Virta', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bhelen\b/i,
    logo: { src: '/logos/helen.png', alt: 'Helen', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bplugit\b/i,
    logo: { src: '/logos/plugit.ico', alt: 'Plugit', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\beparking\b/i,
    logo: { src: '/logos/eparking.webp', alt: 'eParking', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bwolttinen\b/i,
    logo: { src: '/logos/wolttinen.png', alt: 'Wolttinen', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bwattery\b/i,
    logo: { src: '/logos/wattery.png', alt: 'Wattery', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\baimo\b/i,
    logo: { src: '/logos/aimo.png', alt: 'Aimo Charge', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\ballego\b/i,
    logo: { src: '/logos/allego.png', alt: 'Allego', padClass: 'p-0', bg: '#BCE27F', pinFullBleed: true },
  },
  {
    match: /\bevenli\b/i,
    logo: { src: '/logos/evenli.jpg', alt: 'Evenli', padClass: 'p-0.5', bg: '#FFFFFF' },
  },
  {
    match: /\bfutura\b/i,
    logo: BRAND_LOGO_MAP.Neste,
  },
  {
    match: /^st\s*1\b|^st$/i,
    logo: BRAND_LOGO_MAP.St1,
  },
];

/** Resolves the real official brand logo for any station, including Swedish & Finnish chains under brand='Other'. */
export function getStationLogo(brand: StationBrand, stationName?: string): StationLogoSpec {
  if (brand !== 'Other') return BRAND_LOGO_MAP[brand];
  if (stationName) {
    for (const entry of NAMED_CHAIN_LOGOS) {
      if (entry.match.test(stationName)) return entry.logo;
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
