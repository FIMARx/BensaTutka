import React from 'react';
import { BRAND_COLORS, type StationBrand } from '../types/fuel';

export const BRAND_LOGO_MAP: Record<
  StationBrand,
  { src: string; alt: string; padClass?: string; bg?: string }
> = {
  St1: { src: '/logos/st1.svg', alt: 'St1', padClass: 'p-1', bg: '#FFFFFF' },
  Neste: { src: '/logos/neste.svg', alt: 'Neste', padClass: 'px-1.5 py-1', bg: '#FFFFFF' },
  'Neste Express': { src: '/logos/neste.svg', alt: 'Neste Express', padClass: 'px-1.5 py-1', bg: '#FFFFFF' },
  ABC: { src: '/logos/abc.svg', alt: 'ABC', padClass: 'p-0.5', bg: '#FFFFFF' },
  SEO: { src: '/logos/seo.png', alt: 'SEO', padClass: 'px-1.5 py-1', bg: '#FFFFFF' },
};

export const BensaTutkaLogo: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect width="32" height="32" rx="8" fill="#181B1F" stroke="rgba(255,255,255,0.12)" />
    <circle cx="16" cy="16" r="10.5" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
    <path d="M16 16 L24 9.5 A10.5 10.5 0 0 1 26.5 16 Z" fill="#FF6B1A" fillOpacity="0.28" />
    <line x1="16" y1="16" x2="23.5" y2="9.5" stroke="#FF6B1A" strokeWidth="2" strokeLinecap="round" />
    <circle cx="16" cy="16" r="2.6" fill="#F3F4F6" />
  </svg>
);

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

export const ChainBadge: React.FC<{ brand: StationBrand; size?: 'sm' | 'md' }> = ({
  brand,
  size = 'sm',
}) => {
  const logo = BRAND_LOGO_MAP[brand];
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
