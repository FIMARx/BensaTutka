import React from 'react';
import { resolveCarBrand } from '../engine/carBrand';
import { CAR_BRAND_SVG_PATHS } from '../engine/carBrandPaths';

interface CarBrandBadgeProps {
  make: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Crisp offline automotive emblem / monogram badge derived from a car's make. */
export const CarBrandBadge: React.FC<CarBrandBadgeProps> = ({ make, size = 'sm', className = '' }) => {
  const brand = resolveCarBrand(make);
  const pathData = CAR_BRAND_SVG_PATHS[brand.id];
  const boxPx = size === 'md' ? 40 : 36;
  const iconPx = size === 'md' ? 24 : 22;

  return (
    <span
      title={make.trim() || undefined}
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-xl border border-white/14 shadow-[var(--shadow-sm)] shrink-0 overflow-hidden ${className}`}
      style={{
        width: boxPx,
        height: boxPx,
        background: `radial-gradient(circle at 35% 25%, ${brand.bgHex}, #0E1117 95%)`,
      }}
    >
      {pathData ? (
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d={pathData} fill="#F1F5F9" />
        </svg>
      ) : brand.id === 'generic' ? (
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 14L6.8 8.8C7.2 7.7 8.1 7 9.3 7H14.7C15.9 7 16.8 7.7 17.2 8.8L19 14" />
          <rect x="4" y="13.5" width="16" height="5" rx="1.6" />
          <circle cx="7.5" cy="16" r="1" fill="#94A3B8" stroke="none" />
          <circle cx="16.5" cy="16" r="1" fill="#94A3B8" stroke="none" />
        </svg>
      ) : (
        <svg width={boxPx} height={boxPx} viewBox="0 0 32 32" fill="none">
          <path
            d="M16 5.5 L24.5 8.8 V16.8 C24.5 21.5 20.9 24.7 16 26.4 C11.1 24.7 7.5 21.5 7.5 16.8 V8.8 Z"
            fill="none"
            stroke={brand.accentHex}
            strokeOpacity="0.85"
            strokeWidth="1.4"
          />
          <text
            x="16"
            y="19.6"
            textAnchor="middle"
            fontSize={brand.monogram.length >= 3 ? '7.5' : '10'}
            fontWeight="800"
            letterSpacing="0.02em"
            fill="#F8FAFC"
            fontFamily="system-ui, sans-serif"
          >
            {brand.monogram}
          </text>
        </svg>
      )}
    </span>
  );
};
