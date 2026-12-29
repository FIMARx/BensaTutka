import React, { useState } from 'react';
import { Loader2, LocateFixed, MapPin } from 'lucide-react';
import type { PlaceField } from '../hooks/usePlaceField';
import type { Language, Translations } from '../i18n/translations';
import type { CityHub } from '../types/fuel';

interface PlaceSearchInputProps {
  id: string;
  label: string;
  field: PlaceField;
  currentLocationHub: CityHub;
  placeholder: string;
  lang: Language;
  t: Translations;
  /** Enter after the place is clear. Without this Enter sends the form. */
  onEnter?: () => void;
}

/** One end of the route: type to search, pick with the mouse or the arrow keys. */
export const PlaceSearchInput: React.FC<PlaceSearchInputProps> = ({
  id,
  label,
  field,
  currentLocationHub,
  placeholder,
  lang,
  t,
  onEnter,
}) => {
  const fi = lang === 'fi';
  const [isOpen, setIsOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const listId = `${id}-list`;
  const options = [currentLocationHub, ...field.places];
  const nameOf = (hub: CityHub) => (hub.id === 'current-gps' ? t.routeMyLocation(hub.name) : hub.name);
  const shown = field.place.id === 'current-gps' ? currentLocationHub : field.place;

  const close = () => {
    setIsOpen(false);
    setHighlighted(-1);
  };
  const choose = (hub: CityHub) => {
    field.choose(hub);
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIsOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setHighlighted((i) => (i === -1 && step === -1 ? options.length - 1 : (i + step + options.length) % options.length));
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      field.cancel();
      close();
    } else if (e.key === 'Enter') {
      const picked = isOpen ? options[highlighted] : undefined;
      if (picked) {
        e.preventDefault();
        choose(picked);
      } else if (onEnter) {
        e.preventDefault();
        field.confirm();
        close();
        onEnter();
      } else {
        close();
      }
    }
  };

  const problem =
    field.status === 'unknown'
      ? fi
        ? `Paikkaa ”${field.typed}” ei löytynyt. Tarkista kirjoitusasu tai valitse paikka listalta.`
        : `"${field.typed}" was not found. Check the spelling or pick a place from the list.`
      : field.status === 'offline'
      ? fi
        ? 'Osoitehaku ei vastaa juuri nyt. Kokeile paikkakunnan nimeä.'
        : 'The address search is not answering right now. Try the name of a town.'
      : null;

  return (
    <div>
      <div className="relative flex items-center gap-2">
        <label htmlFor={id} className="text-[12px] font-medium text-[var(--text-muted)] w-10 shrink-0">
          {label}
        </label>
        <div className="relative flex-1 min-w-0">
          <input
            id={id}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={isOpen && highlighted >= 0 ? `${listId}-${highlighted}` : undefined}
            aria-invalid={problem !== null}
            aria-describedby={problem ? `${id}-problem` : undefined}
            autoComplete="off"
            spellCheck={false}
            value={field.typed ?? nameOf(shown)}
            placeholder={placeholder}
            onFocus={(e) => {
              setIsOpen(true);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              field.type(e.target.value);
              setIsOpen(true);
              setHighlighted(-1);
            }}
            onKeyDown={handleKeyDown}
            onBlur={(e) => {
              // Switching to another window also blurs the field, but it stays the active one
              if (document.activeElement === e.currentTarget) return;
              field.confirm();
              close();
            }}
            className="w-full bg-transparent text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] py-1.5 min-h-11 wide:min-h-9 pr-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45 rounded-md truncate"
          />
          {field.isSearching && (
            <Loader2 className="w-3.5 h-3.5 text-[var(--accent-text)] animate-spin absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none" />
          )}

          {isOpen && (
            <div
              id={listId}
              role="listbox"
              aria-label={label}
              className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] max-h-60 overflow-y-auto py-1"
            >
              {options.map((hub, i) => (
                <button
                  key={hub.id}
                  id={`${listId}-${i}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === highlighted}
                  ref={i === highlighted ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(hub);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    i === highlighted ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-elevated)]'
                  } ${i === 0 ? 'border-b border-[var(--border-subtle)]' : ''}`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    {i === 0 ? (
                      <LocateFixed className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className="font-semibold text-[var(--text-primary)] truncate">{nameOf(hub)}</span>
                  </span>
                  {i > 0 && (
                    <span className="text-[12px] text-[var(--text-muted)] truncate shrink-0 max-w-[130px]">
                      {hub.region}
                    </span>
                  )}
                </button>
              ))}

              {field.places.length === 0 && (
                <div className="px-3 py-2 text-xs text-[var(--text-muted)]">
                  {field.isSearching
                    ? t.routeSearchingPlaces
                    : field.hasFailed
                    ? fi
                      ? 'Osoitehaku ei vastaa juuri nyt.'
                      : 'The address search is not answering right now.'
                    : fi
                    ? 'Ei löytynyt'
                    : 'Nothing found'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {problem && !isOpen && (
        <p id={`${id}-problem`} role="alert" className="pl-12 pb-1 text-[12px] text-[var(--signal-danger)]">
          {problem}
        </p>
      )}
    </div>
  );
};
