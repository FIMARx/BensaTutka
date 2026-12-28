import React from 'react';
import type { FuelType } from '../types/fuel';

interface FuelIconProps {
  fuel: FuelType;
  active?: boolean;
  className?: string;
}

/** Crisp 14px vector icon for each fuel grade & EV charging tab. */
export const FuelIcon: React.FC<FuelIconProps> = ({
  fuel,
  active = false,
  className = 'w-3.5 h-3.5 shrink-0',
}) => {
  const tone = active
    ? fuel === 'EV'
      ? 'text-[var(--signal-sky)]'
      : fuel === 'RE85' || fuel === 'HVO'
      ? 'text-[var(--signal-best)]'
      : 'text-[var(--accent-text)]'
    : 'opacity-75';

  const cls = `${className} ${tone}`;

  switch (fuel) {
    case 'EV':
      // Lightning bolt for EV charging
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cls}>
          <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
        </svg>
      );
    case '98E5':
      // Octane spark / high-grade performance icon
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cls}>
          <path d="M12 2.5 14.8 9l6.7.6-5.1 4.4 1.6 6.5L12 17l-6 3.5 1.6-6.5L2.5 9.6 9.2 9 12 2.5z" />
        </svg>
      );
    case 'diesel':
      // Diesel fuel droplet
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cls}>
          <path d="M12 2.7 6.3 10.6a7 7 0 1 0 11.4 0L12 2.7z" />
        </svg>
      );
    case 'RE85':
    case 'HVO':
      // Bio / renewable leaf
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cls}>
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z" />
          <path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12" />
        </svg>
      );
    case 'CNG':
    case 'LPO':
      // Gas / heating flame
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cls}>
          <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.3-4.5 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.3.4 1.1 1.4 2.1 2.5 2.8z" />
        </svg>
      );
    case '95E10':
    default:
      // Classic fuel pump
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cls}>
          <path d="M3 22h12" />
          <path d="M4 9h10" />
          <path d="M14 22V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v17" />
          <path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2 2 2 0 0 0 2-2V9.8a2 2 0 0 0-.6-1.4L18 5" />
        </svg>
      );
  }
};
