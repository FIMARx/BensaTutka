import React, { useEffect, useMemo, useState } from 'react';
import { ChartLineUp } from '@phosphor-icons/react';
import type { FuelType } from '../types/fuel';
import { formatDecimal, formatPriceNum, type Language } from '../i18n/translations';
import { fetchMarketSnapshot, type MarketSnapshot } from '../services/marketDb';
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
  const isEv = fuelType === 'EV';
  const unit = isEv ? '€/kWh' : '€/L';
  const [rows, setRows] = useState<StationPriceHistoryPoint[]>([]);
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([fetchStationPriceHistory(stationId, 30), fetchMarketSnapshot()])
      .then(([hist, mkt]) => {
        if (!active) return;
        setRows(hist);
        setMarket(mkt);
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

  const chart = useMemo(() => {
    const w = 264;
    const h = 76;
    const padY = 8;
    const chrono = [...fuelRows].reverse();
    const brent = isEv ? [] : (market?.brentSeries ?? []);

    const stationMin = chrono.length > 0 ? Math.min(...chrono.map((r) => r.price)) : null;
    const stationMax = chrono.length > 0 ? Math.max(...chrono.map((r) => r.price)) : null;

    let stationPath: string | null = null;
    const stationDots: Array<{ x: number; y: number }> = [];
    if (chrono.length >= 2 && stationMin !== null && stationMax !== null) {
      const span = Math.max(0.01, stationMax - stationMin);
      const pts = chrono.map((r, i) => {
        const x = (i / (chrono.length - 1)) * w;
        const y = h - padY - ((r.price - stationMin) / span) * (h - padY * 2);
        stationDots.push({ x, y });
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      stationPath = `M ${pts.join(' L ')}`;
    }

    let brentPath: string | null = null;
    if (brent.length >= 2) {
      const bMin = Math.min(...brent.map((p) => p.eurLiter));
      const bMax = Math.max(...brent.map((p) => p.eurLiter));
      const bSpan = Math.max(0.005, bMax - bMin);
      const pts = brent.map((p, i) => {
        const x = (i / (brent.length - 1)) * w;
        const y = h - padY - ((p.eurLiter - bMin) / bSpan) * (h - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      brentPath = `M ${pts.join(' L ')}`;
    }

    return { w, h, stationPath, stationDots, brentPath, stationMin, stationMax };
  }, [fuelRows, market, isEv]);

  if (loading) {
    return (
      <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
        {fi ? 'Ladataan 30 pv hintahistoriaa…' : 'Loading 30-day price history…'}
      </div>
    );
  }

  const brentPct = market?.brentChangePct30d ?? null;

  return (
    <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <ChartLineUp size={14} weight="duotone" className="text-[var(--accent-text)]" />
          <span>{fi ? '30 pv hintahistoria' : '30-day price history'}</span>
        </span>
        {chart.stationMin !== null && chart.stationMax !== null && (
          <span className="font-telemetry text-[12px] text-[var(--text-muted)]">
            {formatPriceNum(chart.stationMin, lang)} – {formatPriceNum(chart.stationMax, lang)} €
          </span>
        )}
      </div>

      {(chart.stationPath || chart.brentPath) && (
        <div className="space-y-1.5">
          <svg
            viewBox={`0 0 ${chart.w} ${chart.h}`}
            className="w-full h-20 overflow-visible"
            aria-hidden="true"
          >
            <line
              x1="0"
              y1="8"
              x2={chart.w}
              y2="8"
              stroke="var(--border-subtle)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <line
              x1="0"
              y1={chart.h / 2}
              x2={chart.w}
              y2={chart.h / 2}
              stroke="var(--border-subtle)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <line
              x1="0"
              y1={chart.h - 8}
              x2={chart.w}
              y2={chart.h - 8}
              stroke="var(--border-subtle)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />

            {chart.brentPath && (
              <path
                d={chart.brentPath}
                fill="none"
                stroke="#0EA5E9"
                strokeWidth="1.75"
                strokeDasharray="4 3"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.85"
              />
            )}

            {chart.stationPath && (
              <path
                d={chart.stationPath}
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {chart.stationDots.map((pt, i) => (
              <circle
                key={i}
                cx={pt.x}
                cy={pt.y}
                r="2.8"
                fill="var(--accent-primary)"
                stroke="var(--bg-elevated)"
                strokeWidth="1.2"
              />
            ))}
          </svg>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-3">
              {chart.stationPath && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-3 h-0.5 rounded-full bg-[var(--accent-primary)]"
                  />
                  <span>{fi ? 'Asema' : 'Station'}</span>
                </span>
              )}
              {chart.brentPath && market?.brentUsdPerBbl && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-3 h-0 border-t-2 border-dashed border-[#0EA5E9]"
                  />
                  <span>
                    Brent ${formatDecimal(market.brentUsdPerBbl, 1, lang)}
                    {brentPct !== null
                      ? ` (${brentPct > 0 ? '+' : ''}${formatDecimal(brentPct, 1, lang)}%)`
                      : ''}
                  </span>
                </span>
              )}
            </div>
            {!isEv && market?.brentEurPerLiter && (
              <span className="font-telemetry text-[12px] text-[var(--text-muted)]">
                {fi ? 'Raakaöljy' : 'Crude'} ~{formatPriceNum(market.brentEurPerLiter, lang)} €/L
              </span>
            )}
          </div>
        </div>
      )}

      {fuelRows.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          {isEv
            ? fi
              ? 'Tälle latausasemalle ei ole vielä kertynyt hintamuutoksia.'
              : 'No recorded tariff changes for this charger yet.'
            : fi
            ? 'Tälle asemalle ei ole vielä kertynyt hintamuutoksia (raakaöljyn 30 pv trendi näkyy vertailuna).'
            : 'No recorded station price changes yet (30-day Brent crude trend shown for reference).'}
        </p>
      ) : (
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
              <div
                key={`${pt.recordedAt}-${idx}`}
                className="flex items-center justify-between py-1.5 text-xs"
              >
                <span className="text-[var(--text-secondary)]">{stamp}</span>
                <span className="font-telemetry font-bold text-[var(--text-primary)]">
                  {formatPriceNum(pt.price, lang)} {unit}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
