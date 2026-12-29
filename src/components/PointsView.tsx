import React, { useMemo } from 'react';
import { Clock, SignIn, Sparkle } from '@phosphor-icons/react';
import type { DriverProgress } from '../engine/gamification';
import {
  describePointReason,
  xpEventStatus,
  type XpEventRow,
} from '../engine/points';
import { getCleanStationTitle } from '../engine/stationDisplay';
import { formatRelativeTime, type Language } from '../i18n/translations';
import type { DriverAccount, Station } from '../types/fuel';

interface PointsViewProps {
  account: DriverAccount | null;
  progress: DriverProgress;
  events: XpEventRow[];
  loading: boolean;
  stations: Station[];
  lang: Language;
  onSignIn: () => void;
}

/** Shows the driver's total points and the last 50 rows of xp_events with clear status. */
export const PointsView: React.FC<PointsViewProps> = ({
  account,
  progress,
  events,
  loading,
  stations,
  lang,
  onSignIn,
}) => {
  const fi = lang === 'fi';

  const stationNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const station of stations) {
      map.set(station.id, getCleanStationTitle(station));
    }
    return map;
  }, [stations]);

  if (!account) {
    return (
      <div className="max-w-xl mx-auto px-4 py-6 space-y-4">
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-[var(--text-primary)]">
            {fi ? 'Pisteet' : 'Points'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {fi
              ? 'Kirjaudu sisään, niin näet mistä pisteesi kertyvät ja mitkä odottavat vielä vahvistusta.'
              : 'Sign in to see where each of your points came from and which ones are waiting to be confirmed.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl text-sm font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
        >
          <SignIn size={18} weight="bold" />
          <span>{fi ? 'Kirjaudu tai luo tili' : 'Sign in or create account'}</span>
        </button>
      </div>
    );
  }

  const nowMs = Date.now();

  return (
    <div className="max-w-xl mx-auto divide-y divide-[var(--border-subtle)]">
      {/* Header summary */}
      <section className="px-4 py-4 space-y-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <div className="text-xs text-[var(--text-muted)]">
              {fi ? 'Yhteensä' : 'Total points'}
            </div>
            <div className="font-telemetry text-[28px] font-extrabold leading-tight text-[var(--text-primary)]">
              {progress.xp.toLocaleString(fi ? 'fi-FI' : 'en-US')}
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? `Taso ${progress.level}` : `Level ${progress.level}`}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              {fi ? progress.fullTierLabelFi : progress.fullTierLabelEn}
            </div>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label={fi ? 'Seuraavaan tasoon' : 'Progress to next level'}
          aria-valuenow={progress.levelPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300"
            style={{ width: `${Math.max(4, progress.levelPercent)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="font-telemetry">
            {progress.levelXpIntoCurrent.toLocaleString(fi ? 'fi-FI' : 'en-US')} /{' '}
            {progress.levelXpRequired.toLocaleString(fi ? 'fi-FI' : 'en-US')}
          </span>
          <span>
            {fi
              ? `${Math.max(0, progress.levelXpRequired - progress.levelXpIntoCurrent).toLocaleString('fi-FI')} tasoon ${progress.level + 1}`
              : `${Math.max(0, progress.levelXpRequired - progress.levelXpIntoCurrent).toLocaleString('en-US')} to level ${progress.level + 1}`}
          </span>
        </div>
      </section>

      {/* Last 50 xp_events */}
      <section className="px-4 py-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkle size={16} weight="duotone" className="text-[var(--accent-text)]" />
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fi ? 'Pistehistoria' : 'Points history'}
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            {fi ? 'Viimeiset 50' : 'Last 50'}
          </span>
        </div>

        {loading && events.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--text-muted)]">
            {fi ? 'Ladataan pisteitä…' : 'Loading points…'}
          </p>
        ) : events.length === 0 ? (
          <div className="py-6 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-center space-y-1">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              {fi ? 'Ei vielä pistetapahtumia' : 'No point entries yet'}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {fi
                ? 'Kun tarkistat hintoja asemalla tai kirjaat tankkauksen tai latauksen, jokainen piste näkyy täällä syineen.'
                : 'When you check prices at a station or log a fill-up or charge, every point and its reason appears here.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 overflow-hidden">
            {events.map((row) => {
              const status = xpEventStatus(row, nowMs);
              const reasonLabel = describePointReason(row.reason, lang, {
                detail: row.detail,
                fuelType: row.fuelType,
              });
              const stationName = row.stationId ? stationNames.get(row.stationId) : undefined;
              const isMuted = status !== 'counted';
              const isRevoked = status === 'revoked';

              const statusTag =
                status === 'waiting'
                  ? fi
                    ? 'odottaa'
                    : 'waiting'
                  : status === 'revoked'
                  ? fi
                    ? 'peruttu'
                    : 'taken back'
                  : status === 'lapsed'
                  ? fi
                    ? 'vanhentunut'
                    : 'lapsed'
                  : null;

              return (
                <li
                  key={row.id}
                  className="flex items-start justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div
                      className={`text-xs font-bold leading-snug break-words ${
                        isRevoked
                          ? 'line-through text-[var(--text-muted)]'
                          : isMuted
                          ? 'text-[var(--text-secondary)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {reasonLabel}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--text-muted)]">
                      {stationName && <span className="truncate max-w-full">{stationName}</span>}
                      {stationName && <span aria-hidden="true">·</span>}
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Clock size={11} />
                        {formatRelativeTime(row.createdAt, lang)}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`font-telemetry text-sm font-extrabold whitespace-nowrap ${
                        isRevoked
                          ? 'line-through text-[var(--text-muted)]'
                          : isMuted
                          ? 'text-[var(--text-muted)]'
                          : 'text-[var(--accent-text)]'
                      }`}
                    >
                      +{row.points}
                    </div>
                    {statusTag && (
                      <div className="text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                        {statusTag}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
