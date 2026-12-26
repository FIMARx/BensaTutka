import React from 'react';
import { resolveCarBrand, type KnownCarBrandId } from '../engine/carBrand';

interface CarBrandBadgeProps {
  make: string;
  size?: 'sm' | 'md';
  className?: string;
}

function BrandGlyph({ id, monogram, accentHex }: { id: KnownCarBrandId; monogram: string; accentHex: string }) {
  switch (id) {
    case 'seat':
      // Iconic segmented geometric S emblem
      return (
        <g>
          <path d="M9 11.5h14l-2.2 3.5H12.5l-1 1.5h11.5l-2.5 4H9l2.2-3.5h8.3l1-1.5H9l0-4Z" fill="#E2E8F0" />
          <path d="M10.5 15.2h11l-1 1.6h-11l1-1.6Z" fill={accentHex} />
        </g>
      );
    case 'audi':
      // Four interlocking rings
      return (
        <g stroke="#E2E8F0" strokeWidth="1.65" fill="none">
          <circle cx="9.2" cy="16" r="3.4" />
          <circle cx="13.7" cy="16" r="3.4" />
          <circle cx="18.3" cy="16" r="3.4" />
          <circle cx="22.8" cy="16" r="3.4" />
        </g>
      );
    case 'bmw':
      // Classic quadrant roundel
      return (
        <g>
          <circle cx="16" cy="16" r="9.5" fill="#0F172A" stroke="#CBD5E1" strokeWidth="1.6" />
          <path d="M16 16 L16 8.2 A7.8 7.8 0 0 1 23.8 16 Z" fill="#F8FAFC" />
          <path d="M16 16 L8.2 16 A7.8 7.8 0 0 1 16 8.2 Z" fill="#38BDF8" />
          <path d="M16 16 L23.8 16 A7.8 7.8 0 0 1 16 23.8 Z" fill="#38BDF8" />
          <path d="M16 16 L16 23.8 A7.8 7.8 0 0 1 8.2 16 Z" fill="#F8FAFC" />
        </g>
      );
    case 'mercedes':
      // Three-pointed star in ring
      return (
        <g stroke="#E2E8F0" fill="none">
          <circle cx="16" cy="16" r="9.5" strokeWidth="1.5" />
          <path d="M16 7.5 L16 16 M16 16 L8.8 20.8 M16 16 L23.2 20.8" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
    case 'volkswagen':
      // Circular VW emblem
      return (
        <g stroke="#E2E8F0" fill="none">
          <circle cx="16" cy="16" r="9.5" strokeWidth="1.5" />
          <path d="M11.5 10.5 L16 18 L20.5 10.5" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M10.2 13.5 L13.8 21.8 L16 17.5 L18.2 21.8 L21.8 13.5" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
        </g>
      );
    case 'volvo':
      // Iron mark: circle + diagonal arrow
      return (
        <g stroke="#E2E8F0" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="14.5" cy="17.5" r="7.2" strokeWidth="1.8" />
          <path d="M19.7 12.3 L24 8 M19.5 8 H24 V12.5" strokeWidth="1.8" />
        </g>
      );
    case 'toyota':
      // Triple interlocking ellipses
      return (
        <g stroke="#E2E8F0" fill="none" strokeWidth="1.45">
          <ellipse cx="16" cy="16" rx="10" ry="6.8" />
          <ellipse cx="16" cy="16" rx="3.4" ry="6.6" />
          <ellipse cx="16" cy="12.8" rx="6.6" ry="2.6" />
        </g>
      );
    case 'skoda':
      // Winged arrow crest
      return (
        <g fill="none">
          <circle cx="16" cy="16" r="9.5" stroke={accentHex} strokeWidth="1.5" />
          <path d="M9.5 17.5 L21.5 12.5 L18.5 19.5 L16.2 16.8 Z" fill={accentHex} />
        </g>
      );
    case 'opel':
      // Circle with lightning blitz
      return (
        <g stroke={accentHex} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="16" cy="16" r="8.2" strokeWidth="1.6" />
          <path d="M6.5 17.2 L16.5 13.2 L15.5 18.8 L25.5 14.8" strokeWidth="1.8" />
        </g>
      );
    case 'renault':
      // Geometric diamond lozenge
      return (
        <g stroke={accentHex} fill="none" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M16 6.8 L23 16 L16 25.2 L9 16 Z" />
          <path d="M16 11.2 L19.6 16 L16 20.8 L12.4 16 Z" strokeWidth="1.3" />
        </g>
      );
    case 'citroen':
      // Double chevron
      return (
        <g stroke="#E2E8F0" fill="none" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.5 16.5 L16 10.5 L22.5 16.5" />
          <path d="M9.5 22 L16 16 L22.5 22" />
        </g>
      );
    case 'mitsubishi':
      // Three crimson diamonds
      return (
        <g fill={accentHex}>
          <path d="M16 7.5 L19.2 13 L16 16 L12.8 13 Z" />
          <path d="M16 16 L12.5 16.5 L9 22 L14.5 22 Z" />
          <path d="M16 16 L19.5 16.5 L23 22 L17.5 22 Z" />
        </g>
      );
    case 'mazda':
      // Oval with winged V/M
      return (
        <g stroke="#E2E8F0" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="16" cy="16" rx="10" ry="7.4" />
          <path d="M8.5 13 C11.5 13.5 14 15.8 16 19.5 C18 15.8 20.5 13.5 23.5 13" />
        </g>
      );
    case 'honda':
      // Rounded trapezoidal H
      return (
        <g stroke="#E2E8F0" fill="none" strokeWidth="1.7" strokeLinejoin="round">
          <rect x="8.2" y="9" width="15.6" height="14" rx="3.4" strokeWidth="1.4" />
          <path d="M12.2 11.8 L12.8 20.2 M19.8 11.8 L19.2 20.2 M12.6 16.4 H19.4" strokeLinecap="round" />
        </g>
      );
    case 'tesla':
      // Sleek T crest
      return (
        <g fill={accentHex}>
          <path d="M8.5 10.2 C12.2 8.8 19.8 8.8 23.5 10.2 L22.6 11.6 C19.5 10.5 12.5 10.5 9.4 11.6 Z" />
          <path d="M10.2 12.6 C12.4 12 14.3 12 16 13.5 C17.7 12 19.6 12 21.8 12.6 L19.8 14.2 H17.4 L16 24 L14.6 14.2 H12.2 Z" />
        </g>
      );
    case 'polestar':
      // Sharp 4-point star
      return (
        <path d="M16 6.5 L18.2 13.8 L25.5 16 L18.2 18.2 L16 25.5 L13.8 18.2 L6.5 16 L13.8 13.8 Z" fill="#F8FAFC" />
      );
    case 'cupra':
      // Copper geometric tribal crest
      return (
        <path
          d="M11 9.5 L19.5 15 L14 23 M21 9.5 L12.5 15 L18 23"
          stroke={accentHex}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'ford':
      // Classic oval with stylized F
      return (
        <g>
          <ellipse cx="16" cy="16" rx="11" ry="6.6" fill="#1D4ED8" stroke="#93C5FD" strokeWidth="1.2" />
          <text
            x="16"
            y="19.2"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="800"
            fontStyle="italic"
            fill="#FFFFFF"
            fontFamily="system-ui, sans-serif"
          >
            Ford
          </text>
        </g>
      );
    case 'generic':
      // Minimalist car front silhouette for unnamed cars
      return (
        <g stroke="#94A3B8" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8.5 17.5 L10.2 12.2 C10.6 11 11.6 10.5 12.8 10.5 H19.2 C20.4 10.5 21.4 11 21.8 12.2 L23.5 17.5" />
          <rect x="7.5" y="17.2" width="17" height="4.8" rx="1.6" />
          <circle cx="11" cy="19.6" r="1" fill="#94A3B8" stroke="none" />
          <circle cx="21" cy="19.6" r="1" fill="#94A3B8" stroke="none" />
        </g>
      );
    default:
      // Clean metallic crest monogram for Kia, Hyundai, Porsche, Saab, custom makes, etc.
      return (
        <g>
          <path
            d="M16 6.5 L24 9.5 V16.8 C24 21.2 20.6 24.2 16 25.8 C11.4 24.2 8 21.2 8 16.8 V9.5 Z"
            fill="none"
            stroke={accentHex}
            strokeOpacity="0.8"
            strokeWidth="1.4"
          />
          <text
            x="16"
            y="19.5"
            textAnchor="middle"
            fontSize={monogram.length >= 3 ? '7.5' : '9.5'}
            fontWeight="800"
            letterSpacing="0.02em"
            fill="#F8FAFC"
            fontFamily="system-ui, sans-serif"
          >
            {monogram}
          </text>
        </g>
      );
  }
}

/** Crisp offline automotive emblem / monogram badge derived from a car's make. */
export const CarBrandBadge: React.FC<CarBrandBadgeProps> = ({ make, size = 'sm', className = '' }) => {
  const brand = resolveCarBrand(make);
  const px = size === 'md' ? 36 : 30;
  return (
    <span
      title={make.trim() || undefined}
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-lg border border-white/12 shadow-[var(--shadow-sm)] shrink-0 overflow-hidden ${className}`}
      style={{
        width: px,
        height: px,
        background: `radial-gradient(circle at 35% 25%, ${brand.bgHex}, #0E1117 95%)`,
      }}
    >
      <svg width={px} height={px} viewBox="0 0 32 32" fill="none">
        <BrandGlyph id={brand.id} monogram={brand.monogram} accentHex={brand.accentHex} />
      </svg>
    </span>
  );
};
