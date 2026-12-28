import React, { useState } from 'react';
import { Check, X } from '@phosphor-icons/react';
import type { Station, StationBrand } from '../types/fuel';
import type { Language } from '../i18n/translations';
import { useModalDialog } from '../hooks/useModalDialog';
import { suggestStationChange } from '../services/stationCommunityDb';

interface StationSuggestDialogProps {
  station: Station | null;
  initialQuery?: string;
  lang: Language;
  onClose: () => void;
  onNotify: (fi: string, en: string) => void;
}

const BRANDS: StationBrand[] = ['Neste', 'Neste Express', 'St1', 'ABC', 'SEO', 'Other'];

export const StationSuggestDialog: React.FC<StationSuggestDialogProps> = ({
  station,
  initialQuery,
  lang,
  onClose,
  onNotify,
}) => {
  const fi = lang === 'fi';
  const dialogRef = useModalDialog(true, onClose);
  const [kind, setKind] = useState<'new' | 'closed' | 'rename' | 'brand'>(station ? 'rename' : 'new');
  const [name, setName] = useState(station?.name ?? initialQuery ?? '');
  const [brand, setBrand] = useState<StationBrand>(station?.brand ?? 'Other');
  const [city, setCity] = useState(station?.city ?? '');
  const [address, setAddress] = useState(station?.address ?? '');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await suggestStationChange({
      kind,
      stationId: station?.id,
      name: name.trim(),
      brand,
      city: city.trim(),
      address: address.trim(),
      lat: station?.lat,
      lng: station?.lng,
      details: details.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setError(
        res.error === 'auth_required'
          ? fi
            ? station
              ? 'Kirjaudu sisään ehdottaaksesi muutosta.'
              : 'Kirjaudu sisään ehdottaaksesi puuttuvaa asemaa.'
            : station
            ? 'Sign in to suggest a station correction.'
            : 'Sign in to suggest a missing station.'
          : res.error === 'email_not_verified'
          ? fi
            ? 'Vahvista sähköpostisi ensin asetuksista.'
            : 'Verify your email in Settings first.'
          : fi
          ? 'Ehdotusta ei voitu lähettää. Yritä uudelleen.'
          : 'Could not submit suggestion. Please try again.'
      );
      return;
    }
    onNotify('Kiitos! Asemaehdotus lähetetty tarkistettavaksi.', 'Thanks! Station suggestion submitted.');
    onClose();
  };

  const title = !station
    ? fi
      ? 'Ehdota puuttuvaa asemaa'
      : 'Suggest a missing station'
    : fi
    ? 'Ehdota korjausta asemaan'
    : 'Suggest a station correction';

  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      className="m-auto w-[min(460px,calc(100vw-24px))] max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] p-0 shadow-2xl backdrop:bg-black/60"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={fi ? 'Sulje' : 'Close'}
            className="w-11 h-11 -mr-2 rounded-xl inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {station && (
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'rename', label: fi ? 'Väärä nimi / osoite' : 'Wrong name / address' },
                { id: 'brand', label: fi ? 'Ketju vaihtunut' : 'Brand changed' },
                { id: 'closed', label: fi ? 'Asema suljettu' : 'Station closed' },
                { id: 'new', label: fi ? 'Uusi asema' : 'New station' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKind(opt.id)}
                className={`min-h-[44px] px-2.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                  kind === opt.id
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {kind !== 'closed' && (
          <>
            <div className="space-y-1">
              <label htmlFor="sug-name" className="text-xs font-semibold text-[var(--text-secondary)]">
                {fi ? 'Aseman nimi' : 'Station name'}
              </label>
              <input
                id="sug-name"
                type="text"
                required={kind === 'new'}
                maxLength={80}
                value={name}
                placeholder={fi ? 'esim. St1 Turku Pläkkikaupunki' : 'e.g. St1 Turku'}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="sug-brand" className="text-xs font-semibold text-[var(--text-secondary)]">
                  {fi ? 'Ketju' : 'Brand'}
                </label>
                <select
                  id="sug-brand"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value as StationBrand)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base"
                >
                  {BRANDS.map((b) => (
                    <option key={b} value={b}>
                      {b === 'Other' ? (fi ? 'Muu / itsenäinen' : 'Other / independent') : b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="sug-city" className="text-xs font-semibold text-[var(--text-secondary)]">
                  {fi ? 'Kunta' : 'Town'}
                </label>
                <input
                  id="sug-city"
                  type="text"
                  required={kind === 'new'}
                  maxLength={50}
                  value={city}
                  placeholder={fi ? 'esim. Turku' : 'e.g. Turku'}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="sug-addr" className="text-xs font-semibold text-[var(--text-secondary)]">
                {fi ? 'Katuosoite' : 'Street address'}
              </label>
              <input
                id="sug-addr"
                type="text"
                maxLength={120}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base"
              />
            </div>
          </>
        )}

        <div className="space-y-1">
          <label htmlFor="sug-details" className="text-xs font-semibold text-[var(--text-secondary)]">
            {fi ? 'Lisätiedot (valinnainen)' : 'Details (optional)'}
          </label>
          <textarea
            id="sug-details"
            rows={2}
            maxLength={240}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder={fi ? 'esim. Entinen Shell, nyt St1' : 'e.g. Former Shell, now St1'}
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-semibold text-[var(--signal-danger)]">
            {error}
          </p>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={busy}
            className="flex-1 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check size={15} weight="bold" />
            <span>{busy ? (fi ? 'Lähetetään…' : 'Sending…') : fi ? 'Lähetä ehdotus' : 'Send suggestion'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 min-h-[44px] rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
          >
            {fi ? 'Peruuta' : 'Cancel'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
