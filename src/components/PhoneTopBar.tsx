import React, { useDeferredValue, useId, useMemo, useState } from 'react';
import { LocateFixed, Loader2, MapPin, Plus, Search, X } from 'lucide-react';
import { getCleanStationTitle } from '../engine/stationDisplay';
import { topSearch } from '../engine/topSearch';
import type { Language } from '../i18n/translations';
import {
  EXTRA_FUELS,
  fuelShortLabel,
  PRIMARY_FUELS,
  type CityHub,
  type EvChargeType,
  type FuelType,
  type Station,
} from '../types/fuel';
import { ChainBadge } from './BrandIcons';
import { FuelIcon } from './FuelIcon';

interface FuelTabsProps {
  fuelType: FuelType;
  showExtraFuels?: boolean;
  onShowExtraFuels?: () => void;
  evChargeMode?: EvChargeType;
  onChangeEvChargeMode?: (mode: EvChargeType) => void;
  lang: Language;
  onChange: (fuel: FuelType) => void;
  className?: string;
}

export const EvChargeModeBar: React.FC<{
  mode: EvChargeType;
  lang: Language;
  onChange: (mode: EvChargeType) => void;
  compact?: boolean;
}> = ({ mode, lang, onChange, compact = false }) => (
  <div
    role="group"
    aria-label={lang === 'fi' ? 'Lataustapa' : 'Charging type'}
    className={
      compact
        ? 'inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]'
        : 'grid grid-cols-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80'
    }
  >
    {(['DC', 'AC'] as const).map((m) => (
      <button
        key={m}
        type="button"
        aria-pressed={mode === m}
        onClick={() => onChange(m)}
        className={`text-xs font-bold transition-colors cursor-pointer ${
          compact
            ? `px-2.5 h-7 rounded-md ${
                mode === m
                  ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-[var(--shadow-sm)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`
            : `h-8 ${
                mode === m
                  ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`
        }`}
      >
        {m === 'DC'
          ? lang === 'fi'
            ? 'DC-pikalataus'
            : 'DC fast'
          : lang === 'fi'
          ? 'AC-lataus'
          : 'AC charge'}
      </button>
    ))}
  </div>
);

/** The main fuels + EV charging (or all fuels when HVO/Kaasu/MPÖ are enabled). */
export const FuelTabs: React.FC<FuelTabsProps> = ({
  fuelType,
  showExtraFuels = false,
  onShowExtraFuels,
  evChargeMode = 'DC',
  onChangeEvChargeMode,
  lang,
  onChange,
  className = '',
}) => {
  const fuels: FuelType[] =
    showExtraFuels || (EXTRA_FUELS.includes(fuelType) && fuelType !== 'EV')
      ? [...PRIMARY_FUELS, ...EXTRA_FUELS]
      : ([...PRIMARY_FUELS, 'EV'] as FuelType[]);
  const many = fuels.length > 5;
  return (
    <div className={`bg-[var(--bg-surface)] ${className}`}>
      <div
        role="group"
        data-scroll-x={many ? '' : undefined}
        aria-label={lang === 'fi' ? 'Polttoaine' : 'Fuel grade'}
        className={
          many
            ? 'flex overflow-x-auto no-scrollbar'
            : onShowExtraFuels
            ? 'grid grid-cols-[repeat(5,minmax(0,1fr))_auto]'
            : 'grid grid-cols-5'
        }
      >
        {fuels.map((fuel) => {
          const isActive = fuel === fuelType;
          return (
            <button
              key={fuel}
              type="button"
              onClick={() => onChange(fuel)}
              aria-pressed={isActive}
              className={`relative h-11 inline-flex items-center justify-center gap-1 text-[13px] whitespace-nowrap cursor-pointer ${
                many ? 'px-3 shrink-0' : 'px-1 sideways:px-0.5'
              } ${
                isActive
                  ? 'font-bold text-[var(--text-primary)]'
                  : 'font-medium text-[var(--text-secondary)]'
              }`}
            >
              <FuelIcon
                fuel={fuel}
                active={isActive}
                className="hidden min-[360px]:inline-block sideways:hidden w-3 h-3 shrink-0"
              />
              <span>{fuelShortLabel(fuel, lang)}</span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-[var(--accent-primary)]"
                />
              )}
            </button>
          );
        })}
        {!many && onShowExtraFuels && (
          <button
            type="button"
            onClick={onShowExtraFuels}
            aria-label={lang === 'fi' ? 'Näytä HVO, kaasu ja MPÖ' : 'Show HVO, biogas and red diesel'}
            title={lang === 'fi' ? 'HVO, Kaasu, MPÖ' : 'HVO, Biogas, Red diesel'}
            className="h-11 w-11 inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] border-l border-[var(--border-subtle)] cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {fuelType === 'EV' && onChangeEvChargeMode && (
        <EvChargeModeBar mode={evChargeMode} lang={lang} onChange={onChangeEvChargeMode} />
      )}
    </div>
  );
};

interface PhoneTopBarProps {
  stations: Station[];
  /** Where prices are looked for now, like "Helsinki" */
  locationLabel: string;
  isLocating: boolean;
  hasGps: boolean;
  lang: Language;
  onLocate: () => void;
  onPickStation: (id: string) => void;
  onPickPlace: (place: CityHub) => void;
  className?: string;
  /** What stands below the search field */
  children?: React.ReactNode;
}

type Option = { key: string; pick: () => void; station?: Station; place?: CityHub };

/** The search over the map. A station opens, a place moves the map there. */
export const PhoneTopBar: React.FC<PhoneTopBarProps> = ({
  stations,
  locationLabel,
  isLocating,
  hasGps,
  lang,
  onLocate,
  onPickStation,
  onPickPlace,
  className = '',
  children,
}) => {
  const fi = lang === 'fi';
  const id = useId();
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  // Typing stays quick on old phones: the list follows when there is time
  const lateQuery = useDeferredValue(query);
  const found = useMemo(() => topSearch(lateQuery, stations), [lateQuery, stations]);
  const options: Option[] = [
    ...found.places.map((place) => ({ key: place.id, place, pick: () => onPickPlace(place) })),
    ...found.stations.map((station) => ({ key: station.id, station, pick: () => onPickStation(station.id) })),
  ];
  const hasQuery = lateQuery.trim().length >= 2;
  const showsList = isOpen && hasQuery;

  const choose = (option: Option | undefined) => {
    if (!option) return;
    setQuery('');
    setIsOpen(false);
    (document.activeElement as HTMLElement | null)?.blur();
    option.pick();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setHighlighted((n) => Math.min(options.length - 1, Math.max(0, n + step)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (showsList) choose(options[highlighted]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const label = fi ? 'Hae asema tai paikka' : 'Search a station or place';
  const locateLabel = fi ? `Paikanna minut (nyt ${locationLabel})` : `Find my location (now ${locationLabel})`;

  return (
    <search className={className}>
      <div className="relative flex items-center h-12 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-md)]">
        <Search className="w-[18px] h-[18px] ml-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          id={`${id}-field`}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          role="combobox"
          aria-label={label}
          aria-expanded={showsList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showsList && options.length > 0 ? `${id}-${highlighted}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={label}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlighted(0);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={handleKeyDown}
          className="flex-1 min-w-0 h-full px-2.5 bg-transparent text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={fi ? 'Tyhjennä haku' : 'Clear the search'}
            className="w-12 h-full shrink-0 inline-flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onLocate}
            aria-label={locateLabel}
            title={locateLabel}
            className="w-12 h-full shrink-0 inline-flex items-center justify-center border-l border-[var(--border-subtle)] cursor-pointer"
          >
            {isLocating ? (
              <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" />
            ) : (
              <LocateFixed
                className={`w-5 h-5 ${hasGps ? 'text-[var(--signal-best)]' : 'text-[var(--text-secondary)]'}`}
              />
            )}
          </button>
        )}

        {showsList && (
          <div
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className="absolute inset-x-0 top-full mt-1.5 z-40 max-h-[min(60vh,420px)] sideways:max-h-[230px] overflow-y-auto py-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)]"
          >
            {options.map((option, i) => (
              <button
                key={option.key}
                id={`${id}-${i}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === highlighted}
                // Before the field loses the focus, which closes the list
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(option)}
                className={`w-full flex items-center gap-3 px-3.5 min-h-[48px] py-1.5 text-left cursor-pointer ${
                  i === highlighted ? 'bg-[var(--bg-elevated)]' : ''
                }`}
              >
                {option.station ? (
                  <ChainBadge brand={option.station.brand} stationName={option.station.name} size="sm" />
                ) : (
                  <MapPin className="w-5 h-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                )}
                <span className="min-w-0">
                  <span className="block text-sm font-semibold break-words">
                    {option.station ? getCleanStationTitle(option.station) : option.place?.name}
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] break-words">
                    {option.station ? option.station.address || option.station.city : option.place?.region}
                  </span>
                </span>
              </button>
            ))}
            {options.length === 0 && (
              <p className="px-3.5 py-3 text-sm text-[var(--text-secondary)]">
                {fi ? 'Ei löytynyt. Kokeile kaupunkia tai ketjua.' : 'Nothing found. Try a town or a chain.'}
              </p>
            )}
          </div>
        )}
      </div>
      {children}
    </search>
  );
};
