import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  Keyboard,
  Loader2,
  MapPin,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AtStationResult } from '../engine/atStation';
import { HIGHEST_PRICE, LOWEST_PRICE, estimateRoadKm } from '../engine/fuelMath';
import type { ReporterStandingSummary } from '../engine/moderation';
import {
  buildChecks,
  stepPrice,
  type PriceCheckRequest,
  type ScreenPriceSnapshot,
} from '../engine/priceCheck';
import {
  ALL_FUELS,
  describePriceProblem,
  isReadFromPhoto,
  parsePriceInput,
} from '../engine/priceReport';
import type { OcrProgressUpdate } from '../engine/pylonOcr';
import { getCleanStationTitle } from '../engine/stationDisplay';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  formatDecimal,
  formatPriceNum,
  getPriceFreshness,
  type Language,
} from '../i18n/translations';
import { FUEL_LABELS, type FuelType, type Station } from '../types/fuel';
import { PhotoScanner } from './PhotoScanner';
import { StationPicker } from './StationPicker';

export interface CheckSubmitOutcome {
  /** Null when finished and dialog should close. Otherwise message to show inside the dialog. */
  message: string | null;
  /** Fuels whose live price changed on the server while the dialog was open. */
  changedFuels?: FuelType[];
}

export interface PriceCheckDialogProps {
  open: boolean;
  onClose: () => void;
  stations: Station[];
  userLocation: { lat: number; lng: number };
  atStationResult: AtStationResult | null;
  initialStationId: string | null;
  initialFuelType: FuelType;
  ownReportIds: ReadonlyArray<number>;
  reporterStanding: ReporterStandingSummary;
  lang: Language;
  onSubmitCheck: (
    req: PriceCheckRequest,
    meta: { primaryFuelType: FuelType; station: Station }
  ) => Promise<CheckSubmitOutcome>;
}

interface SnapshotEntry extends ScreenPriceSnapshot {
  checkedAt: string;
}

type SignSnapshot = Partial<Record<FuelType, SnapshotEntry>>;

function takeSnapshot(station: Station | null): SignSnapshot {
  if (!station) return {};
  const snap: SignSnapshot = {};
  for (const fuel of ALL_FUELS) {
    const entry = station.prices[fuel];
    if (!entry) continue;
    snap[fuel] = {
      price: entry.price,
      reportId: entry.reportId,
      checkedAt: entry.checkedAt ?? entry.updatedAt,
    };
  }
  return snap;
}

const DEFAULT_START_PRICE: Record<FuelType, number> = {
  '95E10': 1.849,
  '98E5': 1.949,
  diesel: 1.749,
  RE85: 1.399,
};

export const PriceCheckDialog: React.FC<PriceCheckDialogProps> = ({ open, onClose, ...props }) => {
  const dialogRef = useModalDialog(open, onClose);
  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      className="bt-dialog"
      aria-labelledby="price-check-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Mount only while open so every check captures a clean price snapshot */}
      {open && <PriceCheckFlow {...props} onCancel={close} />}
    </dialog>
  );
};

const PriceCheckFlow: React.FC<Omit<PriceCheckDialogProps, 'open' | 'onClose'> & { onCancel: () => void }> = ({
  stations,
  userLocation,
  atStationResult,
  initialStationId,
  initialFuelType,
  ownReportIds,
  reporterStanding,
  lang,
  onSubmitCheck,
  onCancel,
}) => {
  const fi = lang === 'fi';
  const [chosenId, setChosenId] = useState<string | null>(
    initialStationId ?? atStationResult?.stationId ?? null
  );
  const [view, setView] = useState<'sign' | 'change' | 'wrong'>('sign');
  const [editingFuel, setEditingFuel] = useState<FuelType>(initialFuelType);
  const [typingOpen, setTypingOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftProblem, setDraftProblem] = useState<string | null>(null);

  const [changes, setChanges] = useState<Partial<Record<FuelType, number>>>({});
  const [scanned, setScanned] = useState<Partial<Record<FuelType, number>>>({});
  const [showScanner, setShowScanner] = useState(false);
  const [scanProgress, setScanProgress] = useState<OcrProgressUpdate | null>(null);

  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [changedHighlight, setChangedHighlight] = useState<FuelType[]>([]);

  const options = useMemo(
    () =>
      stations
        .filter((s) => !s.isOsmLive)
        .map((station) => ({
          station,
          distanceKm: estimateRoadKm(userLocation.lat, userLocation.lng, station.lat, station.lng),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm),
    [stations, userLocation.lat, userLocation.lng]
  );

  const selected = options.find((o) => o.station.id === chosenId) ?? null;
  const station = selected?.station ?? null;

  // Keep the reportIds that were on the screen when the driver looked
  const [snapshotStationId, setSnapshotStationId] = useState<string | null>(station?.id ?? null);
  const [snapshot, setSnapshot] = useState<SignSnapshot>(() => takeSnapshot(station));

  useEffect(() => {
    if ((station?.id ?? null) !== snapshotStationId) {
      setSnapshotStationId(station?.id ?? null);
      setSnapshot(takeSnapshot(station));
      setChanges({});
      setScanned({});
      setNotice(null);
      setChangedHighlight([]);
      setView('sign');
    }
  }, [station, snapshotStationId]);

  const standingHere = station !== null && atStationResult?.stationId === station.id;
  const ownSet = useMemo(() => new Set(ownReportIds), [ownReportIds]);
  const pricedFuels = useMemo(
    () => ALL_FUELS.filter((fuel) => snapshot[fuel] !== undefined),
    [snapshot]
  );
  const editedFuels = useMemo(
    () => ALL_FUELS.filter((fuel) => changes[fuel] !== undefined),
    [changes]
  );
  const isBlocked = reporterStanding.level === 'restricted';

  const photoUsed = useMemo(() => {
    const updates = editedFuels.map((fuelType) => ({ fuelType, price: changes[fuelType]! }));
    return isReadFromPhoto(updates, scanned);
  }, [editedFuels, changes, scanned]);

  const openChangeScreen = (fuel: FuelType) => {
    const currentVal = changes[fuel] ?? snapshot[fuel]?.price;
    setEditingFuel(fuel);
    setDraftText(currentVal !== undefined ? formatPriceNum(currentVal, lang) : '');
    setTypingOpen(currentVal === undefined);
    setDraftProblem(null);
    setNotice(null);
    setView('change');
  };

  const parsedDraft = parsePriceInput(draftText);
  const effectiveDraftPrice =
    parsedDraft ?? changes[editingFuel] ?? snapshot[editingFuel]?.price ?? DEFAULT_START_PRICE[editingFuel];

  const handleStep = (cents: number) => {
    const next = stepPrice(effectiveDraftPrice, editingFuel, cents);
    setDraftText(formatPriceNum(next, lang));
    setDraftProblem(null);
    setNotice(null);
  };

  const validateDraft = (): number | null => {
    const val = parsePriceInput(draftText);
    if (val === null) {
      setDraftProblem(describePriceProblem({ fuelType: editingFuel, kind: 'unreadable' }, lang));
      setTypingOpen(true);
      return null;
    }
    if (val < LOWEST_PRICE[editingFuel]) {
      setDraftProblem(describePriceProblem({ fuelType: editingFuel, kind: 'too-low' }, lang));
      return null;
    }
    if (val > HIGHEST_PRICE) {
      setDraftProblem(describePriceProblem({ fuelType: editingFuel, kind: 'too-high' }, lang));
      return null;
    }
    return val;
  };

  const handleApplyAndBack = () => {
    const valid = validateDraft();
    if (valid === null) return;
    setChanges((prev) => ({ ...prev, [editingFuel]: valid }));
    setView('sign');
  };

  const handleScanned = (prices: Partial<Record<FuelType, number>>) => {
    setScanned(prices);
    setChanges((prev) => ({ ...prev, ...prices }));
    setNotice(null);
    setChangedHighlight([]);
  };

  const sendCheck = async (
    mode: 'allRight' | 'changes' | 'wrong',
    nextChanges: Partial<Record<FuelType, number>> = changes,
    wrongFuel?: FuelType
  ) => {
    if (!station || sending || isBlocked || scanProgress !== null) return;
    const checks = buildChecks({
      prices: snapshot,
      changes: nextChanges,
      mode,
      wrongFuel,
      atStation: standingHere,
      ownReportIds: ownSet,
    });
    if (checks.length === 0) return;

    const changedList = ALL_FUELS.filter((f) => nextChanges[f] !== undefined);
    const updates = changedList.map((fuelType) => ({ fuelType, price: nextChanges[fuelType]! }));
    const photo = mode === 'changes' && isReadFromPhoto(updates, scanned);
    const primaryFuelType =
      wrongFuel ??
      (changedList.includes(initialFuelType)
        ? initialFuelType
        : changedList[0] ?? checks[0].fuelType);

    setSending(true);
    setNotice(null);
    try {
      const outcome = await onSubmitCheck(
        {
          stationId: station.id,
          checks,
          atStation: standingHere,
          photo,
        },
        { primaryFuelType, station }
      );
      if (outcome.changedFuels && outcome.changedFuels.length > 0) {
        // Refresh our snapshot with the latest live station prices so the driver sees what changed
        const refreshed = stations.find((s) => s.id === station.id) ?? station;
        setSnapshot(takeSnapshot(refreshed));
        setChangedHighlight(outcome.changedFuels);
        setView('sign');
      }
      if (outcome.message) {
        setNotice(outcome.message);
      }
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (view === 'change') {
      const valid = validateDraft();
      if (valid === null) return;
      const merged = { ...changes, [editingFuel]: valid };
      setChanges(merged);
      await sendCheck('changes', merged);
      return;
    }

    if (view === 'sign') {
      if (editedFuels.length > 0) {
        await sendCheck('changes', changes);
      } else if (standingHere && pricedFuels.length > 0) {
        await sendCheck('allRight', {});
      }
    }
  };

  const stationTitle = station ? getCleanStationTitle(station) : null;
  const headerTitle =
    view === 'change'
      ? fi
        ? `Muuta: ${FUEL_LABELS[editingFuel].short}`
        : `Change ${FUEL_LABELS[editingFuel].short}`
      : view === 'wrong'
      ? fi
        ? 'Mikä hinta on väärin?'
        : 'Which price is wrong?'
      : !stationTitle
      ? fi
        ? 'Tarkista hinnat'
        : 'Check prices'
      : standingHere
      ? fi
        ? `Olet asemalla ${stationTitle}`
        : `You are at ${stationTitle}`
      : stationTitle;

  const canSubmitSign =
    station !== null &&
    !isBlocked &&
    !sending &&
    scanProgress === null &&
    (editedFuels.length > 0 || (standingHere && pricedFuels.length > 0));

  const untouchedPricedCount = pricedFuels.filter((f) => changes[f] === undefined).length;
  const otherPricesCountFromChange = pricedFuels.filter(
    (f) => f !== editingFuel && changes[f] === undefined
  ).length;

  const signSubmitLabel = sending
    ? fi
      ? 'Lähetetään…'
      : 'Sending…'
    : isBlocked
    ? fi
      ? 'Ilmoittaminen estetty'
      : 'Reporting paused'
    : !station
    ? fi
      ? 'Valitse asema'
      : 'Choose a station'
    : editedFuels.length > 0
    ? standingHere && untouchedPricedCount > 0
      ? fi
        ? 'Lähetä, muut hinnat ovat oikein'
        : 'Send, other prices are right'
      : editedFuels.length > 1
      ? fi
        ? `Lähetä ${editedFuels.length} hintaa`
        : `Send ${editedFuels.length} prices`
      : fi
      ? 'Lähetä hinta'
      : 'Send price'
    : standingHere && pricedFuels.length > 0
    ? fi
      ? 'Kaikki oikein'
      : 'All are right'
    : fi
    ? 'Muuta hinta tai kuvaa taulu'
    : 'Change a price or scan the sign';

  const changeSubmitLabel = sending
    ? fi
      ? 'Lähetetään…'
      : 'Sending…'
    : standingHere && otherPricesCountFromChange > 0
    ? fi
      ? 'Lähetä, muut hinnat ovat oikein'
      : 'Send, other prices are right'
    : fi
    ? 'Lähetä hinta'
    : 'Send price';

  const oldPriceForEdit = snapshot[editingFuel]?.price;
  const diffCents =
    oldPriceForEdit !== undefined && parsedDraft !== null
      ? Number(((parsedDraft - oldPriceForEdit) * 100).toFixed(1))
      : null;

  const diffDescription =
    oldPriceForEdit === undefined
      ? fi
        ? 'Ensimmäinen hinta tälle polttoaineelle'
        : 'First price for this fuel'
      : diffCents === null || diffCents === 0
      ? fi
        ? `Nykyinen hinta ${formatPriceNum(oldPriceForEdit, lang)}`
        : `Current price ${formatPriceNum(oldPriceForEdit, lang)}`
      : diffCents > 0
      ? fi
        ? `oli ${formatPriceNum(oldPriceForEdit, lang)}, nousi ${formatDecimal(diffCents, 1, lang)} senttiä`
        : `was ${formatPriceNum(oldPriceForEdit, lang)}, up ${formatDecimal(diffCents, 1, lang)} cents`
      : fi
      ? `oli ${formatPriceNum(oldPriceForEdit, lang)}, laski ${formatDecimal(Math.abs(diffCents), 1, lang)} senttiä`
      : `was ${formatPriceNum(oldPriceForEdit, lang)}, down ${formatDecimal(Math.abs(diffCents), 1, lang)} cents`;

  const wrongCandidates = pricedFuels.filter((f) => {
    const rid = snapshot[f]?.reportId ?? null;
    return rid === null || !ownSet.has(rid);
  });

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-4 py-3 sideways:py-2 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {view !== 'sign' && (
            <button
              type="button"
              onClick={() => {
                setView('sign');
                setDraftProblem(null);
              }}
              aria-label={fi ? 'Takaisin hintatauluun' : 'Back to price sign'}
              className="w-11 h-11 -ml-2 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h1 id="price-check-title" className="text-base font-bold truncate">
            {headerTitle}
          </h1>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label={fi ? 'Sulje' : 'Close'}
          className="w-11 h-11 -mr-2 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form
        onSubmit={(e) => void handleFormSubmit(e)}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 sideways:py-2.5 space-y-3.5">
          {isBlocked && (
            <div
              role="alert"
              className="px-3 py-2.5 rounded-xl border text-xs space-y-1 bg-[var(--signal-danger-bg)] border-[var(--signal-danger-border)]"
            >
              <div className="flex items-center gap-1.5 font-bold text-[var(--signal-danger)]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{reporterStanding.title}</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-snug">
                {reporterStanding.message}
              </p>
            </div>
          )}

          {notice && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium bg-[var(--signal-warn-bg)] border-[var(--signal-warn-border)] text-[var(--text-primary)]"
            >
              <AlertTriangle className="w-4 h-4 text-[var(--signal-warn)] shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {view === 'sign' && (
            <>
              {(!station || (!standingHere && initialStationId === null)) && (
                <StationPicker
                  options={options}
                  selected={selected}
                  lang={lang}
                  onChoose={setChosenId}
                />
              )}

              {station && (
                <>
                  <div className="space-y-1">
                    {standingHere ? (
                      <p className="text-sm text-[var(--text-secondary)]">
                        {fi
                          ? 'Pitävätkö nämä hinnat vielä paikkansa?'
                          : 'Are these prices still right?'}
                      </p>
                    ) : (
                      <p className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)] leading-snug">
                        <MapPin className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
                        <span>
                          {fi
                            ? 'Et ole nyt asemalla. Pisteet tulevat, kun joku asemalla vahvistaa hintasi.'
                            : 'You are not at the station. Points come when someone at the station confirms your price.'}
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Whole price sign rows */}
                  <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
                    {ALL_FUELS.map((fuel) => {
                      const snap = snapshot[fuel];
                      const edited = changes[fuel];
                      const shownPrice = edited ?? snap?.price;
                      const isChanged = edited !== undefined;
                      const isFreshConflict = changedHighlight.includes(fuel);
                      const ageText = isChanged
                        ? photoUsed && scanned[fuel] === edited
                          ? fi
                            ? 'Luettu kuvasta — tarkista'
                            : 'Read from photo — check'
                          : fi
                          ? 'Muutettu'
                          : 'Changed'
                        : snap
                        ? getPriceFreshness(snap.checkedAt, lang).relative
                        : fi
                        ? 'Ei hintaa'
                        : 'No price';

                      return (
                        <div
                          key={fuel}
                          className={`flex items-center justify-between gap-2 px-3 py-2 ${
                            isFreshConflict ? 'bg-[var(--signal-warn-bg)]' : ''
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-[var(--text-primary)] leading-tight">
                              {FUEL_LABELS[fuel].short}
                            </div>
                            <div
                              className={`text-xs leading-tight mt-0.5 truncate ${
                                isChanged
                                  ? 'text-[var(--accent-text)] font-semibold'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {ageText}
                            </div>
                          </div>

                          <div className="font-telemetry text-lg font-extrabold text-[var(--text-primary)] whitespace-nowrap">
                            {shownPrice !== undefined ? `${formatPriceNum(shownPrice, lang)} €` : '—'}
                          </div>

                          <button
                            type="button"
                            onClick={() => openChangeScreen(fuel)}
                            className="min-h-[44px] px-3 rounded-lg text-xs font-bold text-[var(--accent-text)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors shrink-0"
                          >
                            {shownPrice !== undefined
                              ? fi
                                ? 'Muuta'
                                : 'Change'
                              : fi
                              ? 'Lisää'
                              : 'Add'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Photo scanner toggle & inline scanner */}
                  {showScanner ? (
                    <PhotoScanner
                      lang={lang}
                      progress={scanProgress}
                      onProgress={setScanProgress}
                      onRead={handleScanned}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowScanner(true)}
                      className="w-full min-h-[44px] px-4 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors"
                    >
                      <Camera className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                      <span>{fi ? 'Kuvaa hintataulu' : 'Photograph the sign'}</span>
                    </button>
                  )}

                  {/* Secondary: wrong without knowing new price */}
                  {wrongCandidates.length > 0 && (
                    <div className="text-center">
                      <button
                        type="button"
                        disabled={sending || isBlocked}
                        onClick={() => {
                          if (wrongCandidates.length === 1) {
                            void sendCheck('wrong', {}, wrongCandidates[0]);
                          } else {
                            setView('wrong');
                          }
                        }}
                        className="min-h-[44px] px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--signal-danger)] underline cursor-pointer disabled:opacity-50"
                      >
                        {fi
                          ? 'Hinta on väärä, en tiedä uutta'
                          : "This is wrong, I don't know the new price"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {view === 'change' && (
            <div className="space-y-4 py-1">
              <div className="text-center space-y-1.5">
                <div className="font-telemetry text-5xl font-extrabold leading-none text-[var(--text-primary)]">
                  {parsedDraft !== null
                    ? `${formatPriceNum(parsedDraft, lang)} €`
                    : `${formatPriceNum(effectiveDraftPrice, lang)} €`}
                </div>
                <p className="text-sm text-[var(--text-secondary)]">{diffDescription}</p>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[-5, -1, 1, 5].map((cents) => (
                  <button
                    key={cents}
                    type="button"
                    onClick={() => handleStep(cents)}
                    className="min-h-[48px] rounded-xl text-sm font-bold font-telemetry bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] cursor-pointer transition-colors"
                  >
                    {cents > 0 ? `+${cents}` : `−${Math.abs(cents)}`} {fi ? 'snt' : 'c'}
                  </button>
                ))}
              </div>

              {typingOpen ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="check-price-input"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    {FUEL_LABELS[editingFuel].full} (€/L)
                  </label>
                  <div className="relative">
                    <input
                      id="check-price-input"
                      name="price"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      autoFocus
                      placeholder={fi ? 'esim. 1,899' : 'e.g. 1.899'}
                      value={draftText}
                      onChange={(e) => {
                        setDraftText(e.target.value);
                        setDraftProblem(null);
                      }}
                      aria-invalid={draftProblem !== null}
                      className="w-full px-3.5 pr-12 h-12 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] aria-invalid:border-[var(--signal-danger)] font-telemetry text-xl font-bold text-[var(--text-primary)] placeholder:text-base placeholder:font-medium placeholder:text-[var(--text-muted)]"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--text-muted)] pointer-events-none">
                      €/L
                    </span>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setTypingOpen(true)}
                  className="w-full min-h-[44px] px-4 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors"
                >
                  <Keyboard className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>{fi ? 'Kirjoita hinta' : 'Type the price'}</span>
                </button>
              )}

              {draftProblem && (
                <p role="alert" className="text-xs font-medium text-[var(--signal-danger)]">
                  {draftProblem}
                </p>
              )}

              <div className="text-center">
                <button
                  type="button"
                  onClick={handleApplyAndBack}
                  className="min-h-[44px] px-3 text-xs font-semibold text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  {fi ? 'Tallenna ja muuta toinen polttoaine' : 'Save & edit another fuel'}
                </button>
              </div>
            </div>
          )}

          {view === 'wrong' && (
            <div className="space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                {fi
                  ? 'Valitse polttoaine, jonka hinta ei pidä paikkaansa:'
                  : 'Tap the fuel whose price does not match the sign:'}
              </p>
              <div className="space-y-2">
                {wrongCandidates.map((fuel) => {
                  const snap = snapshot[fuel]!;
                  return (
                    <button
                      key={fuel}
                      type="button"
                      disabled={sending}
                      onClick={() => void sendCheck('wrong', {}, fuel)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between gap-2 bg-[var(--bg-elevated)] hover:bg-[var(--signal-danger-bg)] border border-[var(--border-strong)] text-left cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {FUEL_LABELS[fuel].full}
                      </span>
                      <span className="font-telemetry text-base font-bold text-[var(--signal-danger)]">
                        {formatPriceNum(snap.price, lang)} €
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky footer with primary submit button always in view */}
        {view !== 'wrong' && (
          <div className="shrink-0 px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] sideways:py-2 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)]">
            <button
              type="submit"
              disabled={view === 'sign' ? !canSubmitSign : sending || isBlocked}
              className="w-full min-h-[52px] sideways:min-h-[44px] px-4 rounded-xl inline-flex items-center justify-center gap-2 text-base font-bold bg-[var(--accent-primary)] hover:brightness-110 text-[var(--on-accent)] cursor-pointer transition disabled:opacity-45"
            >
              {sending ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              ) : view === 'sign' && editedFuels.length === 0 && standingHere && pricedFuels.length > 0 ? (
                <Check className="w-5 h-5 shrink-0" />
              ) : null}
              <span>{view === 'change' ? changeSubmitLabel : signSubmitLabel}</span>
            </button>
          </div>
        )}
      </form>
    </>
  );
};
