import React, { useEffect, useMemo, useState } from 'react';
import { ChartLineUp } from '@phosphor-icons/react';
import type { FuelType } from '../types/fuel';
import { formatPriceNum, type Language } from '../i18n/translations';
import {
  fetchStationPriceHistory,
  type StationPriceHistoryPoint,
} from '../services/stationCommunityDb';

interface StationHistoryCardProps {
  stationId: string;
  fuelType: FuelType;
  lang: Language;
}

export const StationHistoryCard: React.FC<StationHistoryCardProps> = ({
  stationId,
  fuelType,
  lang,
}) => {
  const fi = lang === 'fi';
  const [rows, setRows] = useState<StationPriceHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchStationPriceHistory(stationId, 14)
      .then((data) => {
        if (active) setRows(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [stationId]);

  const fuelRows = useMemo(
    () => rows.filter((r) => r.fuelType === fuelType),
    [rows, fuelType]
  );

  const sparkPath = useMemo(() => {
    if (fuelRows.length < 2) return null;
    const chrono = [...fuelRows].reverse();
    const min = Math.min(...chrono.map((r) => r.price));
    const max = Math.max(...chrono.map((r) => r.price));
    const span = Math.max(0.01, max - min);
    const w = 260;
    const h = 48;
    const pts = chrono.map((r, i) => {
      const x = (i / (chrono.length - 1)) * w;
      const y = h - 6 - ((r.price - min) / span) * (h - 12);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { d: `M ${pts.join(' L ')}`, min, max };
  }, [fuelRows]);

  if (loading) {
    return (
      <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
        {fi ? 'Ladataan 14 pv hintahistoriaa…' : 'Loading 14-day price history…'}
      </div>
    );
  }

  if (fuelRows.length === 0) {
    return (
      <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
        {fi
          ? 'Ei vielä tallennettuja hintamuutoksia viimeisen 14 pv ajalta.'
          : 'No recorded price changes over the last 14 days yet.'}
      </div>
    );
  }

  return (
    <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <ChartLineUp size={14} weight="duotone" className="text-[var(--accent-text)]" />
          <span>{fi ? '14 pv hintahistoria' : '14-day price history'}</span>
        </span>
        {sparkPath && (
          <span className="font-telemetry text-[12px] text-[var(--text-muted)]">
            {formatPriceNum(sparkPath.min, lang)} – {formatPriceNum(sparkPath.max, lang)} €
          </span>
        )}
      </div>

      {sparkPath && (
        <svg viewBox="0 0 260 48" className="w-full h-12 overflow-visible" aria-hidden="true">
          <path
            d={sparkPath.d}
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      <div className="divide-y divide-[var(--border-subtle)] max-h-40 overflow-y-auto">
        {fuelRows.slice(0, 10).map((pt, idx) => {
          const dt = new Date(pt.recordedAt);
          const stamp = Number.isFinite(dt.getTime())
            ? dt.toLocaleString(fi ? 'fi-FI' : 'en-GB', {
                day: 'numeric',
                month: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : '';
          return (
            <div key={`${pt.recordedAt}-${idx}`} className="flex items-center justify-between py-1.5 text-xs">
              <span className="text-[var(--text-secondary)]">{stamp}</span>
              <span className="font-telemetry font-bold text-[var(--text-primary)]">
                {formatPriceNum(pt.price, lang)} €/L
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
