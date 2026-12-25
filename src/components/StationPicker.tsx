import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { getCleanStationTitle, getReadableStationLocation } from '../engine/stationDisplay';
import { formatKm, type Language } from '../i18n/translations';
import type { Station } from '../types/fuel';
import { ChainBadge } from './BrandIcons';

export interface StationOption {
  station: Station;
  distanceKm: number;
}

interface StationPickerProps {
  /** The nearest first */
  options: StationOption[];
  selected: StationOption | null;
  lang: Language;
  onChoose: (stationId: string) => void;
}

const MAX_SHOWN = 30;

const StationName: React.FC<{ station: Station; large?: boolean }> = ({ station, large }) => (
  <div className="flex items-center gap-2.5 min-w-0 flex-1">
    <ChainBadge brand={station.brand} size="sm" />
    <div className="min-w-0 flex-1">
      <div className={`${large ? 'text-sm' : 'text-xs'} font-bold text-[var(--text-primary)] truncate`}>
        {getCleanStationTitle(station)}
      </div>
      <div className="text-[11px] text-[var(--text-muted)] truncate">
        {getReadableStationLocation(station)}
      </div>
    </div>
  </div>
);

export const StationPicker: React.FC<StationPickerProps> = ({ options, selected, lang, onChoose }) => {
  const fi = lang === 'fi';
  const [open, setOpen] = useState(selected === null);
  const [search, setSearch] = useState('');

  const matches = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return options
      .filter(({ station }) => {
        const text = `${station.name} ${station.brand} ${station.city} ${station.address}`.toLowerCase();
        return words.every((word) => text.includes(word));
      })
      .slice(0, MAX_SHOWN);
  }, [options, search]);

  const choose = (stationId: string) => {
    onChoose(stationId);
    setOpen(false);
    setSearch('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[var(--text-secondary)]">{fi ? 'Asema' : 'Station'}</span>
        <span className="text-[11px] text-[var(--text-muted)]">
          {fi ? 'Lähimmät ensin' : 'Closest first'}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-left cursor-pointer transition-colors"
      >
        {selected ? (
          <StationName station={selected.station} large />
        ) : (
          <span className="text-sm font-bold text-[var(--text-primary)]">
            {fi ? 'Valitse asema' : 'Choose the station'}
          </span>
        )}
        <span className="flex items-center gap-1.5 shrink-0">
          {selected && (
            <span className="font-telemetry text-xs font-semibold text-[var(--text-secondary)]">
              {formatKm(selected.distanceKm, lang)}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] overflow-hidden">
          <div className="relative p-2 border-b border-[var(--border-subtle)]">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-4.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              autoFocus
              spellCheck={false}
              aria-label={fi ? 'Hae asemaa' : 'Search for a station'}
              placeholder={fi ? 'Hae asemaa, katua tai kuntaa...' : 'Search station, street, or town...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                // Enter would send the form around this field
                e.preventDefault();
                if (search.trim() && matches.length > 0) choose(matches[0].station.id);
              }}
              className="w-full pl-8 pr-3 h-9 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
            {matches.map(({ station, distanceKm }) => {
              const isSelected = station.id === selected?.station.id;
              return (
                <button
                  key={station.id}
                  type="button"
                  onClick={() => choose(station.id)}
                  aria-pressed={isSelected}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <StationName station={station} />
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="font-telemetry text-[11px] text-[var(--text-secondary)]">
                      {formatKm(distanceKm, lang)}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                  </span>
                </button>
              );
            })}
            {matches.length === 0 && (
              <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                {fi ? 'Ei asemia haulla.' : 'No stations found.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
