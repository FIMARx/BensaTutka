import React, { useMemo, useState } from 'react';
import { AlertTriangle, Loader2, MapPin, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { HIGHEST_PRICE, LOWEST_PRICE, estimateRoadKm } from '../engine/fuelMath';
import type { ReporterStandingSummary } from '../engine/moderation';
import {
  ALL_FUELS,
  assessReport,
  describePriceProblem,
  isAtStation,
  isReadFromPhoto,
  parsePriceInput,
  readReport,
  type GpsFix,
  type PriceReport,
} from '../engine/priceReport';
import type { OcrProgressUpdate } from '../engine/pylonOcr';
import { useModalDialog } from '../hooks/useModalDialog';
import { formatDecimal, formatPriceNum, type Language } from '../i18n/translations';
import { FUEL_LABELS, type AntiTrollAssessment, type FuelType, type Station } from '../types/fuel';
import { PhotoScanner } from './PhotoScanner';
import { StationPicker } from './StationPicker';

interface ReportFormProps {
  stations: Station[];
  userLocation: { lat: number; lng: number };
  gpsFix: GpsFix | null;
  initialStationId: string | null;
  initialFuelType: FuelType;
  reporterStanding: ReporterStandingSummary;
  lang: Language;
  /** Resolves to null once the prices are published, otherwise to what the driver should know. */
  onSubmitReport: (report: PriceReport) => Promise<string | null>;
}

interface ReportPriceDialogProps extends ReportFormProps {
  open: boolean;
  onClose: () => void;
}

export const ReportPriceDialog: React.FC<ReportPriceDialogProps> = ({ open, onClose, ...form }) => {
  const fi = form.lang === 'fi';
  const dialogRef = useModalDialog(open, onClose);
  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      className="bt-dialog"
      aria-labelledby="report-price-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <h1 id="report-price-title" className="text-base font-bold">
          {fi ? 'Ilmoita hinta' : 'Report a price'}
        </h1>
        <button
          type="button"
          onClick={close}
          aria-label={fi ? 'Sulje lomake' : 'Close the form'}
          className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Exists only while open, so every report starts empty and new live prices never reset it */}
      {open && <ReportForm {...form} onCancel={close} />}
    </dialog>
  );
};

const ReportForm: React.FC<ReportFormProps & { onCancel: () => void }> = ({
  stations,
  userLocation,
  gpsFix,
  initialStationId,
  initialFuelType,
  reporterStanding,
  lang,
  onSubmitReport,
  onCancel,
}) => {
  const fi = lang === 'fi';
  const [chosenId, setChosenId] = useState(initialStationId);
  const [fuelType, setFuelType] = useState(initialFuelType);
  /** Only what the driver typed or photographed; the other prices shown are the live ones */
  const [edits, setEdits] = useState<Partial<Record<FuelType, string>>>({});
  const [scanned, setScanned] = useState<Partial<Record<FuelType, number>>>({});
  const [scanProgress, setScanProgress] = useState<OcrProgressUpdate | null>(null);
  const [showProblem, setShowProblem] = useState(false);
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const { lat, lng } = gpsFix ?? userLocation;
  const options = useMemo(
    () =>
      stations
        // Stations found only on OpenStreetMap do not exist on the server
        .filter((s) => !s.isOsmLive)
        .map((station) => ({ station, distanceKm: estimateRoadKm(lat, lng, station.lat, station.lng) }))
        .sort((a, b) => a.distanceKm - b.distanceKm),
    [stations, lat, lng]
  );

  // Without a measured position the nearest station would be a guess, so the driver chooses it
  const stationId = chosenId ?? (gpsFix ? options[0]?.station.id : undefined);
  const selected = options.find((o) => o.station.id === stationId) ?? null;
  const station = selected?.station ?? null;

  const { texts, updates, problem } = useMemo(() => {
    const texts = Object.fromEntries(
      ALL_FUELS.map((fuel) => {
        const live = station?.prices[fuel]?.price;
        return [fuel, edits[fuel] ?? (live === undefined ? '' : formatPriceNum(live, lang))];
      })
    ) as Record<FuelType, string>;
    const changed = ALL_FUELS.filter((fuel) => edits[fuel] !== undefined);
    return { texts, ...readReport(texts, changed, fuelType) };
  }, [station, edits, fuelType, lang]);

  const photoVerified = isReadFromPhoto(updates, scanned);
  const gpsVerified = station !== null && isAtStation(gpsFix, station, Date.now());
  const assessment = useMemo(
    () => station && assessReport(station, updates, { photoVerified, gpsVerified }, stations, lang),
    [station, updates, photoVerified, gpsVerified, stations, lang]
  );

  const typed = parsePriceInput(texts[fuelType]);
  const live = station?.prices[fuelType]?.price;
  const differenceCents =
    typed !== null && live !== undefined ? Number(((typed - live) * 100).toFixed(1)) : null;
  const isConfirming = Object.keys(edits).length === 0;

  const editPrices = (changes: Partial<Record<FuelType, string>>) => {
    setEdits((prev) => ({ ...prev, ...changes }));
    // The nearest station may still change with a newer position. From here on it must not.
    setChosenId(stationId ?? null);
    setShowProblem(false);
    setRefusal(null);
  };

  const nudge = (cents: number) => {
    if (typed === null) return;
    const next = Math.min(HIGHEST_PRICE, Math.max(LOWEST_PRICE[fuelType], typed + cents / 100));
    editPrices({ [fuelType]: formatPriceNum(next, lang) });
  };

  const handleScanned = (prices: Partial<Record<FuelType, number>>) => {
    const read = Object.entries(prices) as Array<[FuelType, number]>;
    setScanned(prices);
    editPrices(Object.fromEntries(read.map(([fuel, price]) => [fuel, formatPriceNum(price, lang)])));
    if (prices[fuelType] === undefined) setFuelType(read[0][0]);
  };

  const needsPhoto = reporterStanding.level === 'photo_only' && !photoVerified;
  const isBlocked = reporterStanding.level === 'restricted' || needsPhoto;
  const canSend =
    station !== null &&
    !isBlocked &&
    !sending &&
    scanProgress === null &&
    (updates.length > 0 || problem !== null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend || !station) return;
    if (problem) {
      setFuelType(problem.fuelType);
      setShowProblem(true);
      return;
    }
    setSending(true);
    setRefusal(null);
    try {
      setRefusal(
        await onSubmitReport({
          stationId: station.id,
          primaryFuelType: updates.some((u) => u.fuelType === fuelType) ? fuelType : updates[0].fuelType,
          updates,
          photoVerified,
          gpsVerified,
        })
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 px-4 pt-4 space-y-4 overflow-y-auto scroll-pb-24">
      {reporterStanding.level !== 'good' && (
        <div
          role="alert"
          className={`px-3 py-2.5 rounded-xl border text-xs space-y-1 ${
            reporterStanding.level === 'restricted'
              ? 'bg-[var(--signal-danger-bg)] border-[var(--signal-danger-border)]'
              : 'bg-[var(--signal-warn-bg)] border-[var(--signal-warn-border)]'
          }`}
        >
          <div
            className={`flex items-center gap-1.5 font-bold ${
              reporterStanding.level === 'restricted'
                ? 'text-[var(--signal-danger)]'
                : 'text-[var(--signal-warn)]'
            }`}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{reporterStanding.title}</span>
          </div>
          <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
            {reporterStanding.message}
          </p>
        </div>
      )}

      <PhotoScanner
        lang={lang}
        progress={scanProgress}
        onProgress={setScanProgress}
        onRead={handleScanned}
      />

      <div className="space-y-1.5">
        <StationPicker options={options} selected={selected} lang={lang} onChoose={setChosenId} />
        {gpsVerified && (
          <p className="flex items-center gap-1 text-[12px] font-semibold text-[var(--signal-best)]">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>{fi ? 'Olet asemalla (+5 XP)' : 'You are at the station (+5 XP)'}</span>
          </p>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">
            {fi ? 'Taulun hinnat (yksi tai useampi)' : 'Prices on the sign (one or more)'}
          </span>
          <span className="text-[12px] text-[var(--text-muted)] font-telemetry">€/L</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {ALL_FUELS.map((fuel) => {
            const isSelected = fuelType === fuel;
            return (
              <button
                key={fuel}
                type="button"
                onClick={() => setFuelType(fuel)}
                aria-pressed={isSelected}
                className={`relative flex flex-col items-center justify-center py-2 px-1 rounded-xl border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span
                  className={`text-[12px] font-bold leading-none ${
                    isSelected ? 'text-[var(--accent-text)]' : ''
                  }`}
                >
                  {FUEL_LABELS[fuel].short}
                </span>
                <span className="font-telemetry text-xs font-bold mt-1 leading-none">
                  {texts[fuel] || '—'}
                </span>
                {edits[fuel] !== undefined && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]">
                    <span className="visually-hidden">{fi ? 'muutettu' : 'changed'}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="report-price-input" className="text-xs font-bold text-[var(--text-primary)]">
              {FUEL_LABELS[fuelType].full}
            </label>
            {differenceCents !== null && (
              <span
                className={`font-telemetry text-[12px] font-bold ${
                  differenceCents < 0
                    ? 'text-[var(--signal-best)]'
                    : differenceCents > 0
                    ? 'text-[var(--signal-warn)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {differenceCents === 0
                  ? fi
                    ? 'Ei muutosta'
                    : 'Unchanged'
                  : `${differenceCents > 0 ? '+' : ''}${formatDecimal(differenceCents, 1, lang)} ${
                      fi ? 'snt' : 'c'
                    }`}
              </span>
            )}
          </div>

          <div className="relative">
            <input
              id="report-price-input"
              name="price"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={fi ? 'esim. 1,899' : 'e.g. 1.899'}
              value={texts[fuelType]}
              onChange={(e) => editPrices({ [fuelType]: e.target.value })}
              aria-invalid={showProblem && problem !== null}
              aria-describedby={showProblem && problem ? 'report-price-problem' : undefined}
              className="w-full px-3.5 pr-12 h-12 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] aria-invalid:border-[var(--signal-danger)] font-telemetry text-2xl font-extrabold placeholder:text-base placeholder:font-semibold placeholder:text-[var(--text-muted)]"
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--text-muted)] pointer-events-none">
              €/L
            </span>
          </div>

          {showProblem && problem && (
            <p
              id="report-price-problem"
              role="alert"
              className="text-[12px] font-medium text-[var(--signal-danger)]"
            >
              {describePriceProblem(problem, lang)}
            </p>
          )}

          <div className="grid grid-cols-4 gap-1.5">
            {[-5, -1, 1, 5].map((cents) => (
              <button
                key={cents}
                type="button"
                onClick={() => nudge(cents)}
                disabled={typed === null}
                className="h-8 rounded-lg text-xs font-bold font-telemetry bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors disabled:opacity-45"
              >
                {cents > 0 ? `+${cents}` : cents} {fi ? 'snt' : 'c'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {assessment && !problem && <AssessmentBox assessment={assessment} lang={lang} />}

      {refusal && (
        <p
          role="alert"
          className="px-3 py-2.5 rounded-xl border text-xs font-medium bg-[var(--signal-danger-bg)] border-[var(--signal-danger-border)] text-[var(--signal-danger)]"
        >
          {refusal}
        </p>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] flex justify-end gap-2 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 h-11 rounded-xl text-sm font-semibold border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          {fi ? 'Peruuta' : 'Cancel'}
        </button>
        <button
          type="submit"
          disabled={!canSend}
          className="flex-1 wide:flex-none inline-flex items-center justify-center gap-2 px-5 h-11 rounded-xl text-sm font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer disabled:opacity-45"
        >
          {sending && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>
            {sending
              ? fi
                ? 'Lähetetään…'
                : 'Sending…'
              : reporterStanding.level === 'restricted'
              ? fi
                ? 'Ilmoittaminen estetty'
                : 'Reporting restricted'
              : needsPhoto
              ? fi
                ? 'Kuvaa hintataulu ensin'
                : 'Snap the price sign first'
              : !station
              ? fi
                ? 'Valitse asema'
                : 'Choose the station'
              : isConfirming && live !== undefined
              ? fi
                ? 'Vahvista nykyinen hinta'
                : 'Confirm the current price'
              : updates.length > 1
              ? fi
                ? `Julkaise ${updates.length} hintaa`
                : `Publish ${updates.length} prices`
              : fi
              ? 'Julkaise hinta'
              : 'Publish the price'}
          </span>
        </button>
      </div>
    </form>
  );
};

/** How the prices will look to other drivers */
const AssessmentBox: React.FC<{ assessment: AntiTrollAssessment; lang: Language }> = ({
  assessment,
  lang,
}) => {
  const fi = lang === 'fi';
  const { Icon, tone, title } = {
    verified: {
      Icon: ShieldCheck,
      tone: 'best',
      title: fi ? 'Näyttää oikealta' : 'Looks right',
    },
    caution: {
      Icon: AlertTriangle,
      tone: 'warn',
      title: fi
        ? 'Näkyy epävarmana, kunnes toinen kuljettaja vahvistaa'
        : 'Shown as uncertain until another driver confirms it',
    },
    suspected_troll: {
      Icon: ShieldAlert,
      tone: 'danger',
      title: fi
        ? 'Poikkeava hinta: tarkista luvut. Näkyy muille epäilyttävänä.'
        : 'Unusual price: check the numbers. Others will see it as suspicious.',
    },
  }[assessment.status];

  return (
    <div
      aria-live="polite"
      className="px-3 py-2.5 rounded-xl border text-xs space-y-1"
      style={{
        backgroundColor: `var(--signal-${tone}-bg)`,
        borderColor: `var(--signal-${tone}-border)`,
      }}
    >
      <div className="flex items-center justify-between font-bold gap-2">
        <span className="inline-flex items-center gap-1.5" style={{ color: `var(--signal-${tone})` }}>
          <Icon className="w-4 h-4 shrink-0" />
          <span>{title}</span>
        </span>
        <span className="font-telemetry shrink-0">{assessment.score}/100</span>
      </div>
      {assessment.status !== 'verified' &&
        assessment.reasons.map((reason) => (
          <p key={reason} className="text-[12px] text-[var(--text-secondary)]">
            • {reason}
          </p>
        ))}
    </div>
  );
};
