import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react';
import type { AtStationResult } from '../engine/atStation';
import { estimateRoadKm } from '../engine/fuelMath';
import type { ReporterStandingSummary } from '../engine/moderation';
import {
  buildChecks,
  stepPrice,
  type PriceCheckRequest,
  type ScreenPriceSnapshot,
} from '../engine/priceCheck';
import { ALL_FUELS, isReadFromPhoto } from '../engine/priceReport';
import { evaluateInlinePrice, validateInlinePrice } from '../engine/pylonInput';
import type { OcrProgressUpdate } from '../engine/pylonOcr';
import { getCleanStationTitle } from '../engine/stationDisplay';
import {
  collectSpeechCandidates,
  getAndroidVoiceBridge,
  getSpeechRecognitionCtor,
  isVoiceRecognitionSupported,
  parseVoicePricesBest,
  type BrowserSpeechRecognition,
} from '../engine/voicePrice';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  formatDecimal,
  formatPriceNum,
  getPriceFreshness,
  type Language,
} from '../i18n/translations';
import {
  fuelFullLabel,
  fuelShortLabel,
  isCngOnlyStation,
  type FuelType,
  type Station,
} from '../types/fuel';
import { convertSekToEurPerLiter, fetchMarketSnapshot } from '../services/marketDb';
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
  guestMode?: boolean;
  onSignIn?: () => void;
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

const MAIN_FUELS: FuelType[] = ['95E10', '98E5', 'diesel'];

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
  HVO: 1.999,
  CNG: 1.65,
  LPO: 1.35,
  EV: 0.35,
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

const PriceCheckFlow: React.FC<
  Omit<PriceCheckDialogProps, 'open' | 'onClose'> & { onCancel: () => void }
> = ({
  stations,
  userLocation,
  atStationResult,
  initialStationId,
  initialFuelType,
  ownReportIds,
  reporterStanding,
  guestMode = false,
  onSignIn,
  lang,
  onSubmitCheck,
  onCancel,
}) => {
  const fi = lang === 'fi';
  const [chosenId, setChosenId] = useState<string | null>(
    initialStationId ?? atStationResult?.stationId ?? null
  );
  const [view, setView] = useState<'sign' | 'wrong'>('sign');
  const [focusedFuel, setFocusedFuel] = useState<FuelType | null>(null);
  const [showRe85, setShowRe85] = useState<boolean>(initialFuelType === 'RE85');
  const [showHvo, setShowHvo] = useState<boolean>(initialFuelType === 'HVO');
  const [showLpo, setShowLpo] = useState<boolean>(initialFuelType === 'LPO');
  const [showEv, setShowEv] = useState<boolean>(initialFuelType === 'EV');
  const [showFuelGradesInEv, setShowFuelGradesInEv] = useState<boolean>(false);
  const [sekPerEur, setSekPerEur] = useState<number>(11.35);
  const [sekInput, setSekInput] = useState<string>('');

  /** Raw text currently in edited inline fields. Absent key = untouched (shows live snapshot price). */
  const [drafts, setDrafts] = useState<Partial<Record<FuelType, string>>>({});
  /** Validated numeric changes ready to submit. */
  const [changes, setChanges] = useState<Partial<Record<FuelType, number>>>({});
  /** Per-fuel inline validation messages. */
  const [problems, setProblems] = useState<Partial<Record<FuelType, string>>>({});

  const [scanned, setScanned] = useState<Partial<Record<FuelType, number>>>({});
  const [showScanner, setShowScanner] = useState(false);
  const [scanProgress, setScanProgress] = useState<OcrProgressUpdate | null>(null);

  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'fi-FI' | 'en-US'>(() => {
    try {
      const saved = localStorage.getItem('bt:voiceLang');
      if (saved === 'en-US' || saved === 'fi-FI') return saved;
    } catch {
      // ignore storage errors
    }
    // Default to Finnish speech recognition even when UI is in English,
    // since Finnish drivers commonly run the app in English while dictating in Finnish.
    return 'fi-FI';
  });
  const [voiceTranscript, setVoiceTranscript] = useState<string>('');
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [voiceMatched, setVoiceMatched] = useState(false);
  const voiceSupported = useMemo(() => isVoiceRecognitionSupported(), []);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceBaseChangesRef = useRef<Partial<Record<FuelType, number>>>({});
  const voiceBaseDraftsRef = useRef<Partial<Record<FuelType, string>>>({});
  const androidVoiceActiveRef = useRef(false);

  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [changedHighlight, setChangedHighlight] = useState<FuelType[]>([]);

  const inputRefs = useRef<Partial<Record<FuelType, HTMLInputElement | null>>>({});
  const stationsRef = useRef(stations);
  stationsRef.current = stations;

  const clearVoiceTimer = () => {
    if (voiceTimerRef.current !== null) {
      window.clearTimeout(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearVoiceTimer();
      androidVoiceActiveRef.current = false;
      const w = window as unknown as {
        __btAndroidVoiceResult?: (alts: string[]) => void;
        __btAndroidVoiceError?: (code: string) => void;
      };
      delete w.__btAndroidVoiceResult;
      delete w.__btAndroidVoiceError;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup error
      }
      recognitionRef.current = null;
    };
  }, []);

  const options = useMemo(
    () =>
      stations
        .filter((s) => !s.isOsmLive && (!s.isEvFeed || s.prices.EV?.source !== 'station_feed'))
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
      setDrafts({});
      setChanges({});
      setProblems({});
      setScanned({});
      setNotice(null);
      setChangedHighlight([]);
      setFocusedFuel(null);
      setShowRe85(
        initialFuelType === 'RE85' || Boolean(station?.supportsRe85 || station?.prices.RE85)
      );
      setShowHvo(
        initialFuelType === 'HVO' || Boolean(station?.prices.HVO)
      );
      setShowLpo(
        initialFuelType === 'LPO' || Boolean(station?.supportsLpo || station?.prices.LPO)
      );
      setShowEv(
        initialFuelType === 'EV' ||
          Boolean(station?.prices.EV) ||
          Boolean(station?.perks.includes('ev_fast'))
      );
      setShowFuelGradesInEv(false);
      setSekInput('');
      setView('sign');
    }
  }, [station, snapshotStationId, initialFuelType]);

  const isSwedishStation = Boolean(
    station && (station.id.startsWith('se-') || station.city === 'Haaparanta')
  );

  useEffect(() => {
    if (!isSwedishStation) return;
    let active = true;
    void fetchMarketSnapshot().then((m) => {
      if (active && m?.sekPerEur) setSekPerEur(m.sekPerEur);
    });
    return () => {
      active = false;
    };
  }, [isSwedishStation]);

  const standingHere = station !== null && atStationResult?.stationId === station.id;
  const ownSet = useMemo(() => new Set(ownReportIds), [ownReportIds]);

  const cngOnly = Boolean(station && isCngOnlyStation(station));
  const isEvOnlyStation = Boolean(station?.isEvFeed);
  const hasNonEvInput = useMemo(
    () =>
      (['95E10', '98E5', 'diesel', 'RE85', 'HVO', 'CNG', 'LPO'] as FuelType[]).some(
        (f) => changes[f] !== undefined || drafts[f] !== undefined
      ),
    [changes, drafts]
  );
  const evOnlyView =
    isEvOnlyStation || (!cngOnly && initialFuelType === 'EV' && !showFuelGradesInEv && !hasNonEvInput);

  const visibleFuels: FuelType[] = useMemo(() => {
    if (cngOnly) return ['CNG'];
    if (evOnlyView) return ['EV'];
    const fuels: FuelType[] = initialFuelType === 'EV' ? ['EV', ...MAIN_FUELS] : [...MAIN_FUELS];
    const hasRe85 =
      showRe85 ||
      Boolean(station?.supportsRe85) ||
      snapshot.RE85 !== undefined ||
      changes.RE85 !== undefined ||
      drafts.RE85 !== undefined;
    if (hasRe85) fuels.push('RE85');
    if (
      showHvo ||
      initialFuelType === 'HVO' ||
      snapshot.HVO !== undefined ||
      changes.HVO !== undefined ||
      drafts.HVO !== undefined
    ) {
      fuels.push('HVO');
    }
    if (
      initialFuelType === 'CNG' ||
      Boolean(station?.supportsCng) ||
      snapshot.CNG !== undefined ||
      changes.CNG !== undefined ||
      drafts.CNG !== undefined
    ) {
      fuels.push('CNG');
    }
    if (
      showLpo ||
      initialFuelType === 'LPO' ||
      Boolean(station?.supportsLpo) ||
      snapshot.LPO !== undefined ||
      changes.LPO !== undefined ||
      drafts.LPO !== undefined
    ) {
      fuels.push('LPO');
    }
    if (
      !fuels.includes('EV') &&
      (showEv ||
        Boolean(station?.perks.includes('ev_fast')) ||
        snapshot.EV !== undefined ||
        changes.EV !== undefined ||
        drafts.EV !== undefined)
    ) {
      fuels.push('EV');
    }
    return fuels;
  }, [
    cngOnly,
    evOnlyView,
    showRe85,
    showHvo,
    showLpo,
    showEv,
    initialFuelType,
    station?.supportsRe85,
    station?.supportsCng,
    station?.supportsLpo,
    station?.perks,
    snapshot.RE85,
    snapshot.HVO,
    snapshot.CNG,
    snapshot.LPO,
    snapshot.EV,
    changes.RE85,
    changes.HVO,
    changes.CNG,
    changes.LPO,
    changes.EV,
    drafts.RE85,
    drafts.HVO,
    drafts.CNG,
    drafts.LPO,
    drafts.EV,
  ]);

  const activeStepFuel: FuelType =
    focusedFuel && visibleFuels.includes(focusedFuel)
      ? focusedFuel
      : visibleFuels.includes(initialFuelType)
      ? initialFuelType
      : visibleFuels[0];

  const pricedFuels = useMemo(
    () => ALL_FUELS.filter((fuel) => snapshot[fuel] !== undefined),
    [snapshot]
  );
  const editedFuels = useMemo(
    () => ALL_FUELS.filter((fuel) => changes[fuel] !== undefined),
    [changes]
  );
  const dirtyDraftFuels = useMemo(
    () => ALL_FUELS.filter((fuel) => (drafts[fuel] ?? '').trim().length > 0),
    [drafts]
  );
  const isBlocked = reporterStanding.level === 'restricted';

  const photoUsed = useMemo(() => {
    const updates = editedFuels.map((fuelType) => ({ fuelType, price: changes[fuelType]! }));
    return isReadFromPhoto(updates, scanned);
  }, [editedFuels, changes, scanned]);

  const focusNextFuel = (current: FuelType) => {
    const idx = visibleFuels.indexOf(current);
    if (idx < 0 || idx + 1 >= visibleFuels.length) return;
    const nextFuel = visibleFuels[idx + 1];
    window.requestAnimationFrame(() => {
      const el = inputRefs.current[nextFuel];
      if (el) {
        el.focus();
        el.select();
      }
    });
  };

  const clearFuelEdit = (fuel: FuelType) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[fuel];
      return next;
    });
    setChanges((prev) => {
      const next = { ...prev };
      delete next[fuel];
      return next;
    });
    setProblems((prev) => {
      const next = { ...prev };
      delete next[fuel];
      return next;
    });
  };

  const handleInlineInput = (fuel: FuelType, nextText: string) => {
    const prevText = drafts[fuel] ?? '';
    setNotice(null);

    if (!nextText.trim()) {
      setDrafts((prev) => ({ ...prev, [fuel]: '' }));
      setChanges((prev) => {
        const next = { ...prev };
        delete next[fuel];
        return next;
      });
      setProblems((prev) => {
        const next = { ...prev };
        delete next[fuel];
        return next;
      });
      return;
    }

    const res = evaluateInlinePrice(nextText, prevText, fuel, lang);
    const displayValue = res.formattedText ?? nextText;

    setDrafts((prev) => ({ ...prev, [fuel]: displayValue }));
    setProblems((prev) => {
      const next = { ...prev };
      if (res.problem) next[fuel] = res.problem;
      else delete next[fuel];
      return next;
    });

    if (res.value !== null) {
      const snapPrice = snapshot[fuel]?.price;
      if (snapPrice !== undefined && Math.abs(res.value - snapPrice) < 0.0005) {
        setChanges((prev) => {
          const next = { ...prev };
          delete next[fuel];
          return next;
        });
      } else {
        setChanges((prev) => ({ ...prev, [fuel]: res.value! }));
      }
    } else {
      setChanges((prev) => {
        const next = { ...prev };
        delete next[fuel];
        return next;
      });
    }

    if (res.shouldAutoAdvance) {
      focusNextFuel(fuel);
    }
  };

  const handleStepFuel = (fuel: FuelType, cents: number) => {
    const base = changes[fuel] ?? snapshot[fuel]?.price ?? DEFAULT_START_PRICE[fuel];
    const nextVal = stepPrice(base, fuel, cents);
    const formatted = formatPriceNum(nextVal, lang);
    setNotice(null);
    setDrafts((prev) => ({ ...prev, [fuel]: formatted }));
    setProblems((prev) => {
      const next = { ...prev };
      delete next[fuel];
      return next;
    });
    const snapPrice = snapshot[fuel]?.price;
    if (snapPrice !== undefined && Math.abs(nextVal - snapPrice) < 0.0005) {
      setChanges((prev) => {
        const next = { ...prev };
        delete next[fuel];
        return next;
      });
    } else {
      setChanges((prev) => ({ ...prev, [fuel]: nextVal }));
    }
  };

  const handleScanned = (prices: Partial<Record<FuelType, number>>) => {
    setScanned(prices);
    setChanges((prev) => ({ ...prev, ...prices }));
    setDrafts((prev) => {
      const next = { ...prev };
      for (const fuel of ALL_FUELS) {
        if (prices[fuel] !== undefined) {
          next[fuel] = formatPriceNum(prices[fuel]!, lang);
        }
      }
      return next;
    });
    setProblems({});
    if (prices.RE85 !== undefined) setShowRe85(true);
    if (prices.HVO !== undefined) setShowHvo(true);
    if (prices.LPO !== undefined) setShowLpo(true);
    if (
      prices['95E10'] !== undefined ||
      prices['98E5'] !== undefined ||
      prices.diesel !== undefined ||
      prices.RE85 !== undefined ||
      prices.HVO !== undefined ||
      prices.LPO !== undefined ||
      prices.CNG !== undefined
    ) {
      setShowFuelGradesInEv(true);
    }
    setNotice(null);
    setChangedHighlight([]);
  };

  const applyParsedVoiceCandidates = (
    candidates: ReadonlyArray<string>,
    fallbackTranscript: string
  ): boolean => {
    const parsed = parseVoicePricesBest(candidates, activeStepFuel);
    setVoiceTranscript(parsed.chosenTranscript || fallbackTranscript);

    if (parsed.matchedFuels.length === 0) return false;

    const baseChanges = voiceBaseChangesRef.current;
    const baseDrafts = voiceBaseDraftsRef.current;
    setVoiceMatched(true);
    setChanges({ ...baseChanges, ...parsed.prices });
    const nextDrafts: Partial<Record<FuelType, string>> = { ...baseDrafts };
    for (const f of parsed.matchedFuels) {
      if (parsed.prices[f] !== undefined) {
        nextDrafts[f] = formatPriceNum(parsed.prices[f]!, lang);
      }
    }
    setDrafts(nextDrafts);
    setProblems({});
    if (parsed.prices.RE85 !== undefined) setShowRe85(true);
    if (parsed.prices.HVO !== undefined) setShowHvo(true);
    if (parsed.prices.LPO !== undefined) setShowLpo(true);
    if (parsed.prices.EV !== undefined) setShowEv(true);
    if (parsed.matchedFuels.some((f) => f !== 'EV')) setShowFuelGradesInEv(true);
    const summary = parsed.matchedFuels
      .map((f) => `${fuelShortLabel(f, lang)} ${formatPriceNum(parsed.prices[f]!, lang)} €`)
      .join(', ');
    setVoiceFeedback(fi ? `Täytetty: ${summary}` : `Filled: ${summary}`);
    return true;
  };

  const describeVoiceError = (code?: string): string => {
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      return fi
        ? 'Mikrofonin käyttö estettiin. Salli mikrofoni selaimen tai puhelimen asetuksista.'
        : 'Microphone access was blocked. Allow the microphone in browser or phone settings.';
    }
    if (code === 'no-speech') {
      return fi
        ? 'Puhetta ei kuulunut. Napauta uudelleen ja puhu selkeästi.'
        : 'No speech detected. Tap again and speak clearly.';
    }
    if (code === 'network') {
      return fi
        ? 'Puheentunnistus vaatii verkkoyhteyden tai selain esti palvelun.'
        : 'Voice recognition needs a connection, or this browser blocked the speech service.';
    }
    return evOnlyView
      ? fi
        ? 'Puhetta ei tunnistettu. Sano esim. ”sähkö 0,35” tai ”lataus 35 senttiä”.'
        : 'Could not recognize speech. Try saying e.g. “EV 0.35”.'
      : fi
      ? 'Puhetta ei tunnistettu. Sano esim. ”diesel 2 euroa 15 senttiä” tai ”ysiviis 1,899”.'
      : 'Could not recognize speech. Try saying e.g. “diesel 2.15” or “95 1.899”.';
  };

  const startVoiceInLang = (targetLang: 'fi-FI' | 'en-US') => {
    clearVoiceTimer();
    voiceBaseChangesRef.current = { ...changes };
    voiceBaseDraftsRef.current = { ...drafts };
    setVoiceTranscript('');
    setVoiceFeedback(null);
    setVoiceMatched(false);
    setNotice(null);

    // 1. Native Android speech bridge (inside BensaTutka Android APK WebView)
    const androidBridge = getAndroidVoiceBridge();
    if (androidBridge) {
      const w = window as unknown as {
        __btAndroidVoiceResult?: (alts: string[]) => void;
        __btAndroidVoiceError?: (code: string) => void;
      };
      androidVoiceActiveRef.current = true;
      setListening(true);

      w.__btAndroidVoiceResult = (alts) => {
        if (!androidVoiceActiveRef.current) return;
        androidVoiceActiveRef.current = false;
        setListening(false);
        const list = Array.isArray(alts) ? alts.filter((s): s is string => typeof s === 'string') : [];
        const matched = applyParsedVoiceCandidates(list, list[0] ?? '');
        if (!matched) {
          setVoiceFeedback(
            list.length > 0
              ? fi
                ? 'Hintaa ei tunnistettu kuullusta tekstistä. Puhu rauhallisesti tai vaihda FI/EN.'
                : 'No price matched what was heard. Speak slowly, or switch FI/EN.'
              : describeVoiceError('no-speech')
          );
        }
      };

      w.__btAndroidVoiceError = (code) => {
        if (!androidVoiceActiveRef.current) return;
        androidVoiceActiveRef.current = false;
        setListening(false);
        if (code !== 'cancelled') {
          setVoiceFeedback(describeVoiceError(code));
        }
      };

      try {
        androidBridge.startListening(targetLang);
      } catch {
        androidVoiceActiveRef.current = false;
        setListening(false);
        setVoiceFeedback(
          fi ? 'Puheentunnistusta ei voitu käynnistää.' : 'Could not start voice recognition.'
        );
      }
      return;
    }

    // 2. Standard Web Speech API (Chrome, Safari, Edge)
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore abort error
    }
    try {
      const rec = new Ctor();
      rec.lang = targetLang;
      // Keep listening through natural pauses so slower / non-native speakers aren't cut off mid-price
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;

      let latestMatched = false;
      let latestHeard = '';

      const scheduleAutoStop = (ms: number) => {
        clearVoiceTimer();
        voiceTimerRef.current = window.setTimeout(() => {
          if (recognitionRef.current === rec) {
            try {
              rec.stop();
            } catch {
              // ignore stop error
            }
          }
        }, ms);
      };

      // Safety auto-stop if completely silent for 9s
      scheduleAutoStop(9000);

      rec.onresult = (event) => {
        if (recognitionRef.current !== rec) return;

        const { combinedTop, candidates } = collectSpeechCandidates(event.results);
        latestHeard = combinedTop;

        const matched = applyParsedVoiceCandidates(candidates, combinedTop);
        if (matched) {
          latestMatched = true;
          // Auto-stop smoothly 2.4s after user stops adding more fuels
          scheduleAutoStop(2400);
        } else {
          // User is still speaking (e.g. just said "diesel..."), give them 5 more seconds
          scheduleAutoStop(5000);
        }
      };

      rec.onerror = (ev) => {
        if (recognitionRef.current !== rec) return;
        clearVoiceTimer();
        recognitionRef.current = null;
        setListening(false);
        if (ev?.error !== 'aborted') {
          setVoiceFeedback(describeVoiceError(ev?.error));
        }
      };

      rec.onend = () => {
        if (recognitionRef.current !== rec) return;
        clearVoiceTimer();
        recognitionRef.current = null;
        setListening(false);
        if (!latestMatched) {
          setVoiceFeedback((prev) =>
            prev ??
            (latestHeard
              ? fi
                ? 'Hintaa ei tunnistettu kuullusta tekstistä. Puhu rauhallisesti tai vaihda FI/EN.'
                : 'No price matched what was heard. Speak slowly, or switch FI/EN.'
              : evOnlyView
              ? fi
                ? 'Hintaa ei tunnistettu puheesta. Kokeile uudelleen, esim. ”sähkö 0,35”.'
                : 'No price recognized. Try again, e.g. “EV 0.35”.'
              : fi
              ? 'Hintoja ei tunnistettu puheesta. Kokeile uudelleen, esim. ”diesel 2 euroa 15 senttiä”.'
              : 'No prices recognized. Try again, e.g. “diesel 2.15”.')
          );
        }
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      clearVoiceTimer();
      setListening(false);
      setVoiceFeedback(
        fi ? 'Puheentunnistusta ei voitu käynnistää.' : 'Could not start voice recognition.'
      );
    }
  };

  const toggleVoiceInput = () => {
    if (listening) {
      clearVoiceTimer();
      if (androidVoiceActiveRef.current) {
        androidVoiceActiveRef.current = false;
        try {
          getAndroidVoiceBridge()?.stopListening?.();
        } catch {
          // ignore stop error
        }
        setListening(false);
        return;
      }
      const activeRec = recognitionRef.current;
      // Keep recognitionRef intact until onend fires so the final onresult triggered by stop() is never dropped!
      if (activeRec) {
        voiceTimerRef.current = window.setTimeout(() => {
          if (recognitionRef.current === activeRec) {
            recognitionRef.current = null;
            setListening(false);
          }
        }, 1500);
        try {
          activeRec.stop();
        } catch {
          recognitionRef.current = null;
          setListening(false);
        }
      } else {
        setListening(false);
      }
      return;
    }
    startVoiceInLang(voiceLang);
  };

  const switchVoiceLang = (next: 'fi-FI' | 'en-US') => {
    setVoiceLang(next);
    try {
      localStorage.setItem('bt:voiceLang', next);
    } catch {
      // ignore storage errors
    }
    if (listening) {
      startVoiceInLang(next);
    }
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
        const refreshed = stationsRef.current.find((s) => s.id === station.id) ?? station;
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
    if (view !== 'sign') return;

    // Validate every non-empty draft before sending so typos never slip through silently
    const nextProblems: Partial<Record<FuelType, string>> = {};
    const validatedChanges: Partial<Record<FuelType, number>> = { ...changes };
    let firstBadFuel: FuelType | null = null;

    for (const fuel of ALL_FUELS) {
      const raw = drafts[fuel];
      if (raw === undefined || !raw.trim()) continue;
      const { value, problem } = validateInlinePrice(raw, fuel, lang);
      if (problem) {
        nextProblems[fuel] = problem;
        firstBadFuel ??= fuel;
      } else if (value !== null) {
        const snapPrice = snapshot[fuel]?.price;
        if (snapPrice !== undefined && Math.abs(value - snapPrice) < 0.0005) {
          delete validatedChanges[fuel];
        } else {
          validatedChanges[fuel] = value;
        }
      }
    }

    if (firstBadFuel) {
      setProblems(nextProblems);
      setFocusedFuel(firstBadFuel);
      inputRefs.current[firstBadFuel]?.focus();
      return;
    }

    setProblems({});
    setChanges(validatedChanges);

    const readyFuels = ALL_FUELS.filter((f) => validatedChanges[f] !== undefined);
    if (readyFuels.length > 0) {
      await sendCheck('changes', validatedChanges);
    } else if (standingHere && pricedFuels.length > 0) {
      await sendCheck('allRight', {});
    }
  };

  const stationTitle = station ? getCleanStationTitle(station) : null;
  const headerTitle =
    view === 'wrong'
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

  const hasAnyDraftOrChange = editedFuels.length > 0 || dirtyDraftFuels.length > 0;
  const canSubmitSign =
    station !== null &&
    !isBlocked &&
    !sending &&
    scanProgress === null &&
    (hasAnyDraftOrChange || (!guestMode && standingHere && pricedFuels.length > 0));

  const untouchedPricedCount = pricedFuels.filter((f) => changes[f] === undefined).length;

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
      ? editedFuels.length > 1
        ? fi
          ? `Lähetä ${editedFuels.length} hintaa, muut oikein`
          : `Send ${editedFuels.length} prices, others right`
        : fi
        ? 'Lähetä, muut hinnat ovat oikein'
        : 'Send, other prices are right'
      : editedFuels.length > 1
      ? fi
        ? `Lähetä ${editedFuels.length} hintaa`
        : `Send ${editedFuels.length} prices`
      : fi
      ? 'Lähetä hinta'
      : 'Send price'
    : dirtyDraftFuels.length > 0
    ? fi
      ? 'Tarkista ja lähetä'
      : 'Check & send'
    : standingHere && pricedFuels.length > 0
    ? fi
      ? 'Kaikki oikein'
      : 'All are right'
    : evOnlyView
    ? fi
      ? 'Syötä lataushinta'
      : 'Enter charging price'
    : fi
    ? 'Syötä hinta tai kuvaa taulu'
    : 'Enter a price or scan the sign';

  const wrongCandidates = pricedFuels.filter((f) => {
    const rid = snapshot[f]?.reportId ?? null;
    return rid === null || !ownSet.has(rid);
  });

  const filledVisibleCount = visibleFuels.filter(
    (f) => changes[f] !== undefined || snapshot[f] !== undefined
  ).length;

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-4 py-3 sideways:py-2 border-b border-[var(--border-subtle)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {view !== 'sign' && (
            <button
              type="button"
              onClick={() => setView('sign')}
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
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-3.5 sideways:py-2.5 space-y-3">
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
                  {guestMode && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
                      <span className="text-[var(--text-secondary)] leading-snug">
                        {fi
                          ? 'Ilmoitat vierailijana ilman kirjautumista. Kirjautuneena keräät myös XP:tä.'
                          : 'Reporting as a guest — no account needed. Sign in to also earn XP.'}
                      </span>
                      {onSignIn && (
                        <button
                          type="button"
                          onClick={onSignIn}
                          className="shrink-0 inline-flex items-center gap-1 min-h-[44px] px-3 rounded-lg font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{fi ? 'Kirjaudu' : 'Sign in'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="space-y-1">
                    {standingHere ? (
                      <p className="text-sm text-[var(--text-secondary)]">
                        {fi
                          ? 'Muokkaa kaikki muuttuneet hinnat kerralla tai kuittaa oikeiksi.'
                          : 'Edit all changed prices at once, or confirm them as right.'}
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
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <span>
                        {evOnlyView
                          ? fi
                            ? 'Vinkki: syötä lataushinta euroina per kWh (esim. 0,35).'
                            : 'Tip: enter the charging price in €/kWh (e.g. 0.35).'
                          : fi
                          ? 'Vinkki: pelkät 4 numeroa riittää (1899 → 1,899).'
                          : 'Tip: type 4 digits (1899 → 1.899) to auto-advance.'}
                      </span>
                      {editedFuels.length > 0 && (
                        <span className="font-semibold text-[var(--accent-text)] shrink-0">
                          {filledVisibleCount}/{visibleFuels.length}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Haaparanta (Sweden) live SEK -> EUR converter */}
                  {isSwedishStation && (
                    <div className="p-2.5 rounded-xl bg-[var(--accent-primary-faint)] border border-[var(--accent-primary)]/45 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[var(--accent-text)]">
                          {fi ? 'Haaparanta: SEK → € -muunnin' : 'Haparanda: SEK → € converter'}
                        </span>
                        <span className="font-telemetry text-xs text-[var(--text-muted)]">
                          1 € = {formatDecimal(sekPerEur, 2, lang)} kr
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1 min-w-0">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={fi ? 'Ruotsin hinta kruunuina per litra' : 'Swedish price in SEK per liter'}
                            value={sekInput}
                            onChange={(e) => setSekInput(e.target.value)}
                            placeholder={fi ? 'esim. 17,49' : 'e.g. 17.49'}
                            className="w-full h-11 pl-3 pr-10 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] font-telemetry text-base font-bold text-[var(--text-primary)]"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--text-muted)] pointer-events-none">
                            kr/L
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const rawSek = Number(sekInput.replace(',', '.').trim());
                            const eur = convertSekToEurPerLiter(rawSek, sekPerEur);
                            if (eur > 0) {
                              handleInlineInput(activeStepFuel, formatPriceNum(eur, lang));
                              setSekInput('');
                            }
                          }}
                          disabled={
                            convertSekToEurPerLiter(
                              Number(sekInput.replace(',', '.').trim()),
                              sekPerEur
                            ) <= 0
                          }
                          className="shrink-0 min-h-[44px] px-3 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] disabled:opacity-45 cursor-pointer"
                        >
                          {(() => {
                            const eur = convertSekToEurPerLiter(
                              Number(sekInput.replace(',', '.').trim()),
                              sekPerEur
                            );
                            return eur > 0
                              ? `${formatPriceNum(eur, lang)} € → ${fuelShortLabel(activeStepFuel, lang)}`
                              : fi
                              ? `Syötä (${fuelShortLabel(activeStepFuel, lang)})`
                              : `Apply (${fuelShortLabel(activeStepFuel, lang)})`;
                          })()}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* All-at-once inline pylon rows */}
                  <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden">
                    {visibleFuels.map((fuel, index) => {
                      const snap = snapshot[fuel];
                      const edited = changes[fuel];
                      const isChanged = edited !== undefined;
                      const isFocused = focusedFuel === fuel;
                      const isFreshConflict = changedHighlight.includes(fuel);
                      const problem = problems[fuel];
                      const hasDraft = drafts[fuel] !== undefined;
                      const inputValue = hasDraft
                        ? drafts[fuel]!
                        : snap
                        ? formatPriceNum(snap.price, lang)
                        : '';

                      const diffCents =
                        isChanged && snap
                          ? Number(((edited - snap.price) * 100).toFixed(1))
                          : null;

                      const subtitle = isChanged
                        ? photoUsed && scanned[fuel] === edited
                          ? fi
                            ? 'Luettu kuvasta'
                            : 'From photo'
                          : diffCents !== null && diffCents !== 0
                          ? diffCents > 0
                            ? `+${formatDecimal(diffCents, 1, lang)} ${fi ? 'snt' : 'c'}`
                            : `−${formatDecimal(Math.abs(diffCents), 1, lang)} ${fi ? 'snt' : 'c'}`
                          : fi
                          ? 'Uusi hinta'
                          : 'New price'
                        : snap
                        ? getPriceFreshness(snap.checkedAt, lang).relative
                        : fi
                        ? 'Ei hintaa'
                        : 'No price';

                      const isLast = index === visibleFuels.length - 1;

                      return (
                        <div
                          key={fuel}
                          className={`px-3 py-2.5 transition-colors ${
                            isFreshConflict
                              ? 'bg-[var(--signal-warn-bg)]'
                              : isFocused
                              ? 'bg-[var(--bg-subtle)]/55'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <label
                                htmlFor={`pylon-price-${fuel}`}
                                className="block text-sm font-bold text-[var(--text-primary)] leading-tight cursor-pointer"
                              >
                                {fuelShortLabel(fuel, lang)}
                                {fuel === 'EV' && (
                                  <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
                                    (€/kWh)
                                  </span>
                                )}
                              </label>
                              <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                                <span
                                  className={`text-xs leading-tight truncate ${
                                    problem
                                      ? 'text-[var(--signal-danger)] font-semibold'
                                      : isChanged
                                      ? 'text-[var(--accent-text)] font-semibold'
                                      : 'text-[var(--text-muted)]'
                                  }`}
                                >
                                  {subtitle}
                                </span>
                                {(isChanged || hasDraft) && (
                                  <button
                                    type="button"
                                    onClick={() => clearFuelEdit(fuel)}
                                    aria-label={
                                      fi
                                        ? `Kumoa ${fuelShortLabel(fuel, lang)}`
                                        : `Undo ${fuelShortLabel(fuel, lang)}`
                                    }
                                    title={fi ? 'Kumoa' : 'Undo'}
                                    className="inline-flex items-center justify-center p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="relative shrink-0 w-[124px]">
                              <input
                                ref={(el) => {
                                  inputRefs.current[fuel] = el;
                                }}
                                id={`pylon-price-${fuel}`}
                                type="text"
                                inputMode="decimal"
                                enterKeyHint={isLast ? 'done' : 'next'}
                                autoComplete="off"
                                spellCheck={false}
                                placeholder={formatPriceNum(DEFAULT_START_PRICE[fuel], lang)}
                                value={inputValue}
                                onFocus={(e) => {
                                  setFocusedFuel(fuel);
                                  if (e.currentTarget.value) {
                                    e.currentTarget.select();
                                  }
                                }}
                                onBlur={() => {
                                  if ((drafts[fuel] ?? '').trim() === '' && drafts[fuel] !== undefined) {
                                    clearFuelEdit(fuel);
                                  }
                                }}
                                onChange={(e) => handleInlineInput(fuel, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !isLast) {
                                    e.preventDefault();
                                    focusNextFuel(fuel);
                                  }
                                }}
                                aria-invalid={Boolean(problem)}
                                className={`w-full h-11 pl-3 pr-7 rounded-xl font-telemetry text-[18px] font-extrabold text-right transition-colors bg-[var(--bg-surface)] border ${
                                  problem
                                    ? 'border-[var(--signal-danger)] text-[var(--signal-danger)]'
                                    : isChanged
                                    ? 'border-[var(--accent-primary)] text-[var(--accent-text)]'
                                    : isFocused
                                    ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                                    : 'border-[var(--border-strong)] text-[var(--text-primary)]'
                                } placeholder:font-semibold placeholder:text-[var(--text-muted)]/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/45`}
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--text-muted)] pointer-events-none">
                                €
                              </span>
                            </div>
                          </div>

                          {/* 1-hand quick cent nudges — always ready on the active fuel row without opening keyboard */}
                          {activeStepFuel === fuel && (
                            <div className="grid grid-cols-4 gap-1.5 mt-2">
                              {[-5, -1, 1, 5].map((cents) => (
                                <button
                                  key={cents}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleStepFuel(fuel, cents)}
                                  className="min-h-[44px] rounded-lg text-xs font-bold font-telemetry bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] cursor-pointer transition-colors"
                                >
                                  {cents > 0 ? `+${cents}` : `−${Math.abs(cents)}`}{' '}
                                  {fi ? 'snt' : 'c'}
                                </button>
                              ))}
                            </div>
                          )}

                          {problem && (
                            <p
                              role="alert"
                              className="text-xs font-medium text-[var(--signal-danger)] mt-1.5 leading-snug"
                            >
                              {problem}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* In EV mode on fuel stations, hide petrol/diesel rows until the driver chooses to help report them */}
                  {evOnlyView && !isEvOnlyStation && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowFuelGradesInEv(true)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {fi ? 'Ilmoita myös bensa/diesel' : 'Also report petrol/diesel'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Optional RE85, HVO Biodiesel, MPÖ & EV Charging expanders */}
                  {!cngOnly &&
                    !evOnlyView &&
                    (!visibleFuels.includes('RE85') ||
                      !visibleFuels.includes('HVO') ||
                      !visibleFuels.includes('LPO') ||
                      !visibleFuels.includes('EV')) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!visibleFuels.includes('RE85') && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowRe85(true);
                            setFocusedFuel('RE85');
                            window.requestAnimationFrame(() => inputRefs.current.RE85?.focus());
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{fi ? 'Lisää RE85' : 'Add RE85'}</span>
                        </button>
                      )}
                      {!visibleFuels.includes('HVO') && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowHvo(true);
                            setFocusedFuel('HVO');
                            window.requestAnimationFrame(() => inputRefs.current.HVO?.focus());
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{fi ? 'Lisää HVO / Biodiesel' : 'Add HVO / Biodiesel'}</span>
                        </button>
                      )}
                      {!visibleFuels.includes('LPO') && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowLpo(true);
                            setFocusedFuel('LPO');
                            window.requestAnimationFrame(() => inputRefs.current.LPO?.focus());
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{fi ? 'Lisää MPÖ (polttoöljy)' : 'Add Red diesel'}</span>
                        </button>
                      )}
                      {!visibleFuels.includes('EV') && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowEv(true);
                            setFocusedFuel('EV');
                            window.requestAnimationFrame(() => inputRefs.current.EV?.focus());
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{fi ? 'Lisää EV-lataus (€/kWh)' : 'Add EV charge (€/kWh)'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Photo scanner & voice entry actions */}
                  {showScanner ? (
                    <PhotoScanner
                      lang={lang}
                      progress={scanProgress}
                      onProgress={setScanProgress}
                      onRead={handleScanned}
                    />
                  ) : (
                    <div className={`grid gap-2 ${voiceSupported ? 'grid-cols-2' : 'grid-cols-1'}`}>
                      <button
                        type="button"
                        onClick={() => setShowScanner(true)}
                        className="w-full min-h-[44px] px-3 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        <Camera className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                        <span>{fi ? 'Kuvaa taulu' : 'Scan sign'}</span>
                      </button>
                      {voiceSupported && (
                        <button
                          type="button"
                          onClick={toggleVoiceInput}
                          aria-pressed={listening}
                          className={`w-full min-h-[44px] px-3 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-semibold border cursor-pointer transition-colors ${
                            listening
                              ? 'bg-[var(--signal-danger-bg)] border-[var(--signal-danger)] text-[var(--signal-danger)] animate-pulse'
                              : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-strong)] text-[var(--text-primary)]'
                          }`}
                        >
                          {listening ? (
                            <MicOff className="w-4 h-4 shrink-0" />
                          ) : (
                            <Mic className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                          )}
                          <span>
                            {listening
                              ? fi
                                ? 'Lopeta sanelu'
                                : 'Stop voice'
                              : fi
                              ? `Sanele (${voiceLang === 'fi-FI' ? 'FI' : 'EN'})`
                              : `Speak (${voiceLang === 'fi-FI' ? 'FI' : 'EN'})`}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {(listening || voiceTranscript || voiceFeedback) && (
                    <div
                      role="status"
                      className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--accent-text)]">
                          {listening
                            ? fi
                              ? voiceLang === 'fi-FI'
                                ? 'Kuunnellaan suomeksi…'
                                : 'Kuunnellaan englanniksi…'
                              : voiceLang === 'fi-FI'
                              ? 'Listening in Finnish…'
                              : 'Listening in English…'
                            : fi
                            ? 'Puheentunnistus'
                            : 'Voice input'}
                        </span>
                        <div className="inline-flex items-center gap-1 shrink-0" role="group" aria-label={fi ? 'Puheentunnistuksen kieli' : 'Speech recognition language'}>
                          {(['fi-FI', 'en-US'] as const).map((code) => {
                            const active = voiceLang === code;
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => switchVoiceLang(code)}
                                aria-pressed={active}
                                className={`min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[var(--accent-primary-faint)] border-[var(--accent-primary)] text-[var(--accent-text)]'
                                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {code === 'fi-FI' ? 'FI' : 'EN'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {listening && (
                        <p className="text-[var(--text-secondary)]">
                          {evOnlyView
                            ? fi
                              ? 'Sano esim. ”sähkö 0,35” tai ”lataus 35 senttiä”.'
                              : 'Say e.g. “EV 0.35” or “charging 35 cents”.'
                            : fi
                            ? voiceLang === 'fi-FI'
                              ? 'Sano esim. ”diesel kaksi euroa viisitoista senttiä” tai ”ysiviis 1,899”.'
                              : 'Sano esim. ”diesel 2.15” tai ”95 1.899”.'
                            : voiceLang === 'fi-FI'
                            ? 'Say e.g. “diesel 2,15 €” or “95 1,899”.'
                            : 'Say e.g. “diesel two euros fifteen cents” or “95 1.899”.'}
                        </p>
                      )}
                      {voiceTranscript && (
                        <p className="text-[var(--text-secondary)] italic">“{voiceTranscript}”</p>
                      )}
                      {voiceFeedback && (
                        <p
                          className={`font-medium ${
                            voiceMatched ? 'text-[var(--signal-good)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {voiceFeedback}
                        </p>
                      )}
                      {!listening && !voiceMatched && voiceFeedback && (
                        <button
                          type="button"
                          onClick={() => startVoiceInLang(voiceLang)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors"
                        >
                          <Mic className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>{fi ? 'Kokeile uudelleen' : 'Try again'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Secondary: wrong without knowing new price (signed-in drivers only) */}
                  {!guestMode && wrongCandidates.length > 0 && (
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

          {view === 'wrong' && (
            <div className="space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">
                {fi
                  ? 'Valitse hinta, joka ei pidä paikkaansa:'
                  : 'Tap the price that is wrong:'}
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
                        {fuelFullLabel(fuel, lang)}
                      </span>
                      <span className="font-telemetry text-base font-bold text-[var(--signal-danger)]">
                        {formatPriceNum(snap.price, lang)} {fuel === 'EV' ? '€/kWh' : '€'}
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
              disabled={!canSubmitSign}
              className="w-full min-h-[52px] sideways:min-h-[44px] px-4 rounded-xl inline-flex items-center justify-center gap-2 text-base font-bold bg-[var(--accent-primary)] hover:brightness-110 text-[var(--on-accent)] cursor-pointer transition disabled:opacity-45"
            >
              {sending ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              ) : editedFuels.length === 0 &&
                dirtyDraftFuels.length === 0 &&
                standingHere &&
                pricedFuels.length > 0 ? (
                <Check className="w-5 h-5 shrink-0" />
              ) : null}
              <span>{signSubmitLabel}</span>
            </button>
          </div>
        )}
      </form>
    </>
  );
};
