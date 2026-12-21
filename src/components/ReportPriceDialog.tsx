import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  FUEL_LABELS,
  type AntiTrollAssessment,
  type FuelType,
  type Station,
} from '../types/fuel';
import { estimateRoadKm, evaluateAntiTroll } from '../engine/fuelMath';
import type { ReporterStandingSummary } from '../engine/moderation';
import {
  scanPylonImageWithOcr,
  type OcrProgressUpdate,
} from '../engine/pylonOcr';
import { getCleanStationTitle, getReadableStationLocation } from '../engine/stationDisplay';
import { formatDecimal, formatKm, formatPriceNum, type Language } from '../i18n/translations';
import { ChainBadge } from './BrandIcons';

export interface PriceGradeUpdate {
  fuelType: FuelType;
  price: number;
}

interface ReportPriceDialogProps {
  open: boolean;
  stations: Station[];
  userLocation: { lat: number; lng: number };
  initialStationId: string | null;
  initialFuelType: FuelType;
  reporterStanding: ReporterStandingSummary;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  lang: Language;
  onClose: () => void;
  onSubmitReport: (payload: {
    stationId: string;
    primaryFuelType: FuelType;
    updates: PriceGradeUpdate[];
    photoVerified: boolean;
    gpsVerified: boolean;
  }) => void;
}

const ALL_FUELS: FuelType[] = ['95E10', '98E5', 'diesel', 'RE85'];

function parsePriceInput(raw: string): number | null {
  const n = Number.parseFloat(raw.replace(',', '.').trim());
  if (Number.isNaN(n) || n <= 0.3 || n >= 5) return null;
  return Number(n.toFixed(3));
}

function buildDraftMap(station: Station | undefined, lang: Language): Record<FuelType, string> {
  const map: Record<FuelType, string> = {
    '95E10': '',
    '98E5': '',
    diesel: '',
    RE85: '',
  };
  if (!station) return map;
  for (const f of ALL_FUELS) {
    const p = station.prices[f]?.price;
    if (typeof p === 'number') {
      map[f] = formatPriceNum(p, lang);
    }
  }
  return map;
}

export const ReportPriceDialog: React.FC<ReportPriceDialogProps> = ({
  open,
  stations,
  userLocation,
  initialStationId,
  initialFuelType,
  reporterStanding,
  isSignedIn,
  onRequireSignIn,
  lang,
  onClose,
  onSubmitReport,
}) => {
  const fi = lang === 'fi';
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const scanTokenRef = useRef<number>(0);

  const stationsByProximity = useMemo(() => {
    return stations
      .map((station) => ({
        station,
        distanceKm: Number(
          estimateRoadKm(userLocation.lat, userLocation.lng, station.lat, station.lng).toFixed(1)
        ),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [stations, userLocation.lat, userLocation.lng]);

  const nearestStationId = stationsByProximity[0]?.station.id ?? stations[0]?.id ?? '';

  const [stationId, setStationId] = useState(initialStationId ?? nearestStationId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [stationSearch, setStationSearch] = useState('');
  const [activeFuel, setActiveFuel] = useState<FuelType>(initialFuelType);
  const [draftPrices, setDraftPrices] = useState<Record<FuelType, string>>({
    '95E10': '',
    '98E5': '',
    diesel: '',
    RE85: '',
  });
  const [touchedGrades, setTouchedGrades] = useState<FuelType[]>([initialFuelType]);
  const [photoVerified, setPhotoVerified] = useState(false);
  const [gpsVerified, setGpsVerified] = useState(true);

  // Live Camera & Real Tesseract OCR state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(null);
  const [scanNote, setScanNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [rawOcrText, setRawOcrText] = useState<string | null>(null);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);

  const selectedEntry = useMemo(
    () =>
      stationsByProximity.find((x) => x.station.id === stationId) ?? stationsByProximity[0] ?? null,
    [stationsByProximity, stationId]
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const setSafePreviewBlob = useCallback((blob: Blob | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (blob) {
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewImgUrl(url);
    } else {
      setPreviewImgUrl(null);
    }
  }, []);

  // Attach active MediaStream to <video> element once viewfinder mounts
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {
        // Autoplay handled by muted + playsInline
      });
    }
  }, [cameraActive]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      scanTokenRef.current += 1;
      stopCamera();
      const targetId = initialStationId ?? nearestStationId;
      const targetStation = stations.find((s) => s.id === targetId);
      setStationId(targetId);
      setPickerOpen(false);
      setStationSearch('');
      setActiveFuel(initialFuelType);
      const drafts = buildDraftMap(targetStation, lang);
      if (!drafts[initialFuelType]) {
        drafts[initialFuelType] = formatPriceNum(1.749, lang);
      }
      setDraftPrices(drafts);
      setTouchedGrades([initialFuelType]);
      setPhotoVerified(false);
      setGpsVerified(true);
      setCameraError(null);
      setIsScanning(false);
      setOcrProgress(null);
      setScanNote(null);
      setRawOcrText(null);
      setShowRawOcr(false);
      setSafePreviewBlob(null);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      scanTokenRef.current += 1;
      stopCamera();
      setSafePreviewBlob(null);
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [
    open,
    initialStationId,
    nearestStationId,
    initialFuelType,
    stations,
    lang,
    stopCamera,
    setSafePreviewBlob,
  ]);

  useEffect(() => {
    return () => {
      stopCamera();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [stopCamera]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      stopCamera();
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', handleClose);
    }

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [onClose, stopCamera]);

  const filteredPickerStations = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    const list = q
      ? stationsByProximity.filter(({ station }) =>
          `${station.name} ${station.brand} ${station.city} ${station.address}`
            .toLowerCase()
            .includes(q)
        )
      : stationsByProximity;
    return list.slice(0, 30);
  }, [stationsByProximity, stationSearch]);

  const handleChooseStation = (nextStation: Station) => {
    setStationId(nextStation.id);
    setPickerOpen(false);
    setStationSearch('');
    const nextDrafts = buildDraftMap(nextStation, lang);
    if (!nextDrafts[activeFuel]) {
      nextDrafts[activeFuel] = formatPriceNum(1.749, lang);
    }
    setDraftPrices(nextDrafts);
    setTouchedGrades([activeFuel]);
    setScanNote(null);
  };

  const handlePriceInputChange = (fuel: FuelType, nextVal: string) => {
    setDraftPrices((prev) => ({ ...prev, [fuel]: nextVal }));
    setTouchedGrades((prev) => (prev.includes(fuel) ? prev : [...prev, fuel]));
  };

  const handleNudge = (deltaCents: number) => {
    const cur =
      parsePriceInput(draftPrices[activeFuel]) ??
      selectedEntry?.station.prices[activeFuel]?.price ??
      1.749;
    const next = Math.max(0.5, Math.min(4.5, Number((cur + deltaCents / 100).toFixed(3))));
    handlePriceInputChange(activeFuel, formatPriceNum(next, lang));
  };

  const runRealOcrOnBlob = useCallback(
    async (blob: Blob) => {
      const token = ++scanTokenRef.current;
      stopCamera();
      setCameraError(null);
      setSafePreviewBlob(blob);
      setIsScanning(true);
      setOcrProgress({ stage: 'preprocessing', progress: 10 });
      setScanNote(null);
      setRawOcrText(null);
      setShowRawOcr(false);

      try {
        const result = await scanPylonImageWithOcr(blob, (upd) => {
          if (scanTokenRef.current === token) {
            setOcrProgress(upd);
          }
        });

        if (scanTokenRef.current !== token) return;

        setIsScanning(false);
        setOcrProgress(null);
        setRawOcrText(result.rawText || null);

        const extractedEntries = Object.entries(result.prices).filter(
          ([, val]) => typeof val === 'number'
        ) as Array<[FuelType, number]>;

        if (extractedEntries.length > 0) {
          setDraftPrices((prev) => {
            const next = { ...prev };
            for (const [f, price] of extractedEntries) {
              next[f] = formatPriceNum(price, lang);
            }
            return next;
          });
          setTouchedGrades((prev) => {
            const merged = new Set(prev);
            for (const [f] of extractedEntries) merged.add(f);
            return Array.from(merged);
          });
          setActiveFuel((cur) =>
            extractedEntries.some(([f]) => f === cur) ? cur : extractedEntries[0][0]
          );
          setPhotoVerified(true);
          setGpsVerified(true);
          const count = extractedEntries.length;
          setScanNote({
            ok: true,
            text: fi
              ? `OCR luki ${count} ${count === 1 ? 'hinnan' : 'hintaa'} (${result.confidence} % tarkkuus)`
              : `OCR read ${count} ${count === 1 ? 'grade' : 'grades'} (${result.confidence}% confidence)`,
          });
        } else {
          setPhotoVerified(false);
          setScanNote({
            ok: false,
            text: fi
              ? 'Hintoja ei tunnistettu selkeästi — ota lähikuva tolppanumeroista tai syötä käsin.'
              : 'No clear fuel prices detected — snap closer to the digits or enter manually below.',
          });
        }
      } catch {
        if (scanTokenRef.current !== token) return;
        setIsScanning(false);
        setOcrProgress(null);
        setPhotoVerified(false);
        setScanNote({
          ok: false,
          text: fi
            ? 'Kuvan lukeminen epäonnistui. Kokeile toista kuvaa tai syötä hinta käsin.'
            : 'Could not read image. Try a clearer photo or enter the price manually.',
        });
      }
    },
    [fi, lang, setSafePreviewBlob, stopCamera]
  );

  const handleOpenLiveCamera = async () => {
    setCameraError(null);
    setScanNote(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        fi
          ? 'Kamera ei ole käytettävissä tässä selaimessa — valitse kuva tiedostosta.'
          : 'Live camera unavailable here — pick a photo from your device.'
      );
      fileInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError(
        fi
          ? 'Kameraa ei löytynyt tai lupa evättiin — valitse kuva tiedostosta.'
          : 'No camera found or permission denied — upload a pylon photo instead.'
      );
      fileInputRef.current?.click();
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          void runRealOcrOnBlob(blob);
        }
      },
      'image/jpeg',
      0.92
    );
  };

  // Build list of valid updates to publish
  const validUpdates = useMemo<PriceGradeUpdate[]>(() => {
    const st = selectedEntry?.station;
    const out: PriceGradeUpdate[] = [];
    for (const f of ALL_FUELS) {
      const parsed = parsePriceInput(draftPrices[f]);
      if (parsed === null) continue;
      const existing = st?.prices[f]?.price;
      const changed = existing === undefined || Math.abs(existing - parsed) >= 0.0005;
      if (changed || touchedGrades.includes(f)) {
        out.push({ fuelType: f, price: parsed });
      }
    }
    return out;
  }, [draftPrices, touchedGrades, selectedEntry]);

  // Evaluate Anti-Troll status across all submitted updates
  const liveAssessment = useMemo<AntiTrollAssessment | null>(() => {
    const st = selectedEntry?.station;
    if (!st || validUpdates.length === 0) return null;

    const severityRank = { verified: 0, caution: 1, suspected_troll: 2 };
    let strictest: AntiTrollAssessment | null = null;

    for (const upd of validUpdates) {
      const previous = st.prices[upd.fuelType]?.price ?? upd.price;
      const simulatedStation: Station = {
        ...st,
        prices: {
          ...st.prices,
          [upd.fuelType]: {
            price: upd.price,
            previousPrice: previous,
            updatedAt: new Date().toISOString(),
            reporter: 'You',
            reporterTrust: 82,
            confirmations: 0,
            flags: 0,
            photoVerified,
            gpsVerified,
            source: photoVerified ? 'photo_ocr' : 'community',
          },
        },
      };
      const result = evaluateAntiTroll(simulatedStation, upd.fuelType, stations);
      if (!strictest || severityRank[result.status] > severityRank[strictest.status]) {
        strictest = result;
      }
    }
    return strictest;
  }, [selectedEntry, validUpdates, photoVerified, gpsVerified, stations]);

  const activeParsed = parsePriceInput(draftPrices[activeFuel]);
  const activeExisting = selectedEntry?.station.prices[activeFuel]?.price;
  const activeDeltaCents =
    activeParsed !== null && typeof activeExisting === 'number'
      ? Number(((activeParsed - activeExisting) * 100).toFixed(1))
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      stopCamera();
      dialogRef.current?.close();
      onRequireSignIn();
      return;
    }
    if (reporterStanding.level === 'restricted') return;
    if (reporterStanding.level === 'photo_only' && !photoVerified) return;
    if (!selectedEntry || validUpdates.length === 0) return;
    stopCamera();
    onSubmitReport({
      stationId: selectedEntry.station.id,
      primaryFuelType: activeFuel,
      updates: validUpdates,
      photoVerified,
      gpsVerified,
    });
    dialogRef.current?.close();
  };

  const centsUnit = fi ? 'snt' : 'c';

  const ocrStatusLabel = ocrProgress
    ? ocrProgress.stage === 'loading'
      ? fi
        ? `Ladataan OCR-moottoria... ${ocrProgress.progress} %`
        : `Loading OCR engine... ${ocrProgress.progress}%`
      : ocrProgress.stage === 'retrying_led'
      ? fi
        ? 'Parannetaan LED-numeroiden kontrastia...'
        : 'Enhancing dark LED digits...'
      : ocrProgress.stage === 'preprocessing'
      ? fi
        ? 'Valmistellaan kuvaa...'
        : 'Preparing pylon photo...'
      : fi
      ? `Luetaan tolppahintoja... ${ocrProgress.progress} %`
      : `Reading pylon digits... ${ocrProgress.progress}%`
    : '';

  return (
    <dialog
      ref={dialogRef}
      className="bt-dialog"
      aria-labelledby="report-price-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <h1 id="report-price-title" className="text-base font-bold">
          {fi ? 'Ilmoita tolppahinta' : 'Report Pump Price'}
        </h1>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={fi ? 'Sulje lomake' : 'Close report dialog'}
          className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto">
        {/* Reporter Standing Warning / Restriction Notice */}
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
            <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
              {reporterStanding.message}
            </p>
          </div>
        )}

        {/* Real Live Camera Capture + Real In-Browser Tesseract OCR */}
        <div className="space-y-2.5 pb-3.5 border-b border-[var(--border-subtle)]">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="visually-hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void runRealOcrOnBlob(file);
              }
              e.target.value = '';
            }}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => (cameraActive ? stopCamera() : void handleOpenLiveCamera())}
              disabled={isScanning}
              className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <span>
                {cameraActive
                  ? fi
                    ? 'Sulje kamera'
                    : 'Close camera'
                  : fi
                  ? 'Kuvaa tolppa'
                  : 'Snap pylon'}
              </span>
              <span className="text-[10.5px] font-semibold text-[var(--signal-best)]">+20</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isScanning}
              title={fi ? 'Lataa kuva laitteelta' : 'Upload pylon photo'}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer transition-colors shrink-0 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>{fi ? 'Lataa kuva' : 'Upload photo'}</span>
            </button>
          </div>

          {/* Live WebRTC Camera Viewfinder with Pylon Alignment Frame */}
          {cameraActive && (
            <div className="relative rounded-xl overflow-hidden bg-black border border-[var(--border-strong)]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-52 object-cover block"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-4 rounded-lg border-2 border-dashed border-[var(--accent-primary)]/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)] flex items-end justify-center pb-2"
              >
                <span className="px-2 py-0.5 rounded bg-black/70 text-[10.5px] font-semibold text-white">
                  {fi ? 'Kohdista hintatolppa kehykseen' : 'Align price pylon inside frame'}
                </span>
              </div>
              <div className="p-2.5 bg-[var(--bg-surface)] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-3 h-9 rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  {fi ? 'Peruuta' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleCaptureCameraFrame}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg text-xs font-bold bg-[var(--accent-primary)] hover:brightness-110 text-white cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{fi ? 'Ota kuva ja lue hinnat' : 'Capture & read prices'}</span>
                </button>
              </div>
            </div>
          )}

          {cameraError && (
            <p role="status" className="text-[11.5px] text-[var(--signal-warn)] font-medium">
              {cameraError}
            </p>
          )}

          {/* Real OCR Live Progress Bar */}
          {isScanning && (
            <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)] shrink-0" />
                <span>{ocrStatusLabel}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
                  style={{ width: `${Math.max(12, ocrProgress?.progress ?? 20)}%` }}
                />
              </div>
            </div>
          )}

          {/* Captured / Uploaded Pylon Photo Preview + Real OCR Result */}
          {previewImgUrl && !cameraActive && (
            <div className="flex items-start gap-2.5 p-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              <img
                src={previewImgUrl}
                alt="Scanned fuel pylon"
                className="w-16 h-16 object-cover rounded-lg border border-[var(--border-subtle)] shrink-0 bg-black"
              />
              <div className="flex-1 min-w-0 space-y-1">
                {scanNote && (
                  <div
                    role="status"
                    className={`flex items-start gap-1.5 text-xs font-semibold ${
                      scanNote.ok ? 'text-[var(--signal-best)]' : 'text-[var(--signal-warn)]'
                    }`}
                  >
                    {scanNote.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{scanNote.text}</span>
                  </div>
                )}

                {rawOcrText && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowRawOcr((v) => !v)}
                      className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline cursor-pointer"
                    >
                      {showRawOcr
                        ? fi
                          ? 'Piilota tunnistettu teksti'
                          : 'Hide OCR text'
                        : fi
                        ? 'Näytä tunnistettu teksti'
                        : 'Inspect OCR text'}
                    </button>
                    {showRawOcr && (
                      <pre className="mt-1 p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10.5px] font-telemetry text-[var(--text-secondary)] whitespace-pre-wrap max-h-24 overflow-y-auto">
                        {rawOcrText}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Custom GPS-Sorted Searchable Station Picker (No native <select>!) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">
              {fi ? 'Asema' : 'Station'}
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {fi ? 'Lähimmät ensin' : 'Closest first'}
            </span>
          </div>

          {selectedEntry && (
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              aria-expanded={pickerOpen}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <ChainBadge brand={selectedEntry.station.brand} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {getCleanStationTitle(selectedEntry.station)}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                    {getReadableStationLocation(selectedEntry.station)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-telemetry text-xs font-semibold text-[var(--text-secondary)]">
                  {formatKm(selectedEntry.distanceKm, lang)}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${
                    pickerOpen ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>
          )}

          {pickerOpen && (
            <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-lg)] overflow-hidden">
              <div className="relative p-2 border-b border-[var(--border-subtle)]">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-4.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  autoFocus
                  spellCheck={false}
                  placeholder={
                    fi ? 'Hae asemaa, katua tai kuntaa...' : 'Search station, street, or town...'
                  }
                  value={stationSearch}
                  onChange={(e) => setStationSearch(e.target.value)}
                  className="w-full pl-8 pr-3 h-9 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs placeholder:text-[var(--text-muted)]"
                />
              </div>

              <div className="max-h-52 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
                {filteredPickerStations.map(({ station, distanceKm }) => {
                  const isCurrent = station.id === selectedEntry?.station.id;
                  return (
                    <button
                      key={station.id}
                      type="button"
                      onClick={() => handleChooseStation(station)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                        isCurrent ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <ChainBadge brand={station.brand} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {getCleanStationTitle(station)}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {getReadableStationLocation(station)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-telemetry text-[11px] text-[var(--text-secondary)]">
                          {formatKm(distanceKm, lang)}
                        </span>
                        {isCurrent && (
                          <Check className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                        )}
                      </div>
                    </button>
                  );
                })}
                {filteredPickerStations.length === 0 && (
                  <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                    {fi ? 'Ei asemia haulla.' : 'No stations found.'}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Multi-Grade Finnish Pylon Board */}
        <div className="space-y-2.5">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">
              {fi ? 'Tolppahinnat (voit muokata useampaa)' : 'Pylon grades (edit 1 or all)'}
            </span>
            <span className="text-[11px] text-[var(--text-muted)] font-telemetry">€/L</span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {ALL_FUELS.map((f) => {
              const isSelected = activeFuel === f;
              const isEdited = validUpdates.some((u) => u.fuelType === f);
              const val = draftPrices[f];
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setActiveFuel(f)}
                  aria-pressed={isSelected}
                  className={`relative flex flex-col items-center justify-center py-2 px-1 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`text-[11px] font-bold leading-none ${
                      isSelected ? 'text-[var(--accent-primary)]' : ''
                    }`}
                  >
                    {FUEL_LABELS[f].short}
                  </span>
                  <span className="font-telemetry text-xs font-bold mt-1 leading-none">
                    {val || '—'}
                  </span>
                  {isEdited && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Focused Grade Big Pylon Input + 1-Tap Thumb Nudges */}
          <div className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="report-price-input"
                className="text-xs font-bold text-[var(--text-primary)]"
              >
                {FUEL_LABELS[activeFuel].full}
              </label>
              {activeDeltaCents !== null && (
                <span
                  className={`font-telemetry text-[11px] font-bold ${
                    activeDeltaCents < 0
                      ? 'text-[var(--signal-best)]'
                      : activeDeltaCents > 0
                      ? 'text-[var(--signal-warn)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {activeDeltaCents === 0
                    ? fi
                      ? 'Ei muutosta'
                      : 'Unchanged'
                    : `${activeDeltaCents > 0 ? '+' : ''}${formatDecimal(
                        activeDeltaCents,
                        1,
                        lang
                      )} ${centsUnit}`}
                </span>
              )}
            </div>

            <div className="relative">
              <input
                id="report-price-input"
                name="price"
                type="text"
                inputMode="decimal"
                placeholder={fi ? '1,749' : '1.749'}
                value={draftPrices[activeFuel]}
                onChange={(e) => handlePriceInputChange(activeFuel, e.target.value)}
                className="w-full px-3.5 pr-12 h-12 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] font-telemetry text-2xl font-extrabold"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[var(--text-muted)] pointer-events-none">
                €/L
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[-5, -1, 1, 5].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => handleNudge(delta)}
                  className="h-8 rounded-lg text-xs font-bold font-telemetry bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                >
                  {delta > 0 ? `+${delta}` : delta} {centsUnit}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Anti-Troll Firewall Check */}
        {liveAssessment && (
          <div
            aria-live="polite"
            className={`px-3 py-2.5 rounded-xl border text-xs space-y-1 ${
              liveAssessment.status === 'suspected_troll'
                ? 'bg-[var(--signal-danger-bg)] border-[var(--signal-danger-border)]'
                : liveAssessment.status === 'caution'
                ? 'bg-[var(--signal-warn-bg)] border-[var(--signal-warn-border)]'
                : 'bg-[var(--signal-best-bg)] border-[var(--signal-best-border)]'
            }`}
          >
            <div className="flex items-center justify-between font-bold gap-2">
              <span className="inline-flex items-center gap-1.5">
                {liveAssessment.status === 'suspected_troll' ? (
                  <>
                    <ShieldAlert className="w-4 h-4 text-[var(--signal-danger)] shrink-0" />
                    <span className="text-[var(--signal-danger)]">
                      {fi
                        ? 'Epäilyttävä hinta — menee karanteeniin'
                        : 'Suspicious outlier — will be quarantined'}
                    </span>
                  </>
                ) : liveAssessment.status === 'caution' ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-[var(--signal-warn)] shrink-0" />
                    <span className="text-[var(--signal-warn)]">
                      {fi ? 'Vaatii toisen autoilijan vahvistuksen' : 'Marked caution until confirmed'}
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 text-[var(--signal-best)] shrink-0" />
                    <span className="text-[var(--signal-best)]">
                      {fi
                        ? 'Näyttää oikealta — julkaistaan heti'
                        : 'Looks legitimate — instant publish'}
                    </span>
                  </>
                )}
              </span>
              <span className="font-telemetry shrink-0">{liveAssessment.score}/100</span>
            </div>

            {liveAssessment.status !== 'verified' &&
              liveAssessment.reasons.map((r) => (
                <p key={r} className="text-[11px] text-[var(--text-secondary)]">
                  • {r}
                </p>
              ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="px-4 h-11 rounded-xl text-sm font-semibold border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            {fi ? 'Peruuta' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={
              isScanning ||
              (isSignedIn &&
                (validUpdates.length === 0 ||
                  reporterStanding.level === 'restricted' ||
                  (reporterStanding.level === 'photo_only' && !photoVerified)))
            }
            className="px-5 h-11 rounded-xl text-sm font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer disabled:opacity-45"
          >
            {!isSignedIn
              ? fi
                ? 'Kirjaudu julkaistaksesi'
                : 'Sign in to publish'
              : reporterStanding.level === 'restricted'
              ? fi
                ? 'Ilmoittaminen estetty'
                : 'Reporting restricted'
              : reporterStanding.level === 'photo_only' && !photoVerified
              ? fi
                ? 'Skannaa tolppa ensin'
                : 'Scan pylon photo first'
              : validUpdates.length > 1
              ? fi
                ? `Julkaise ${validUpdates.length} hintaa`
                : `Publish ${validUpdates.length} prices`
              : fi
              ? 'Julkaise hinta'
              : 'Publish price'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
