import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Loader2, Upload } from 'lucide-react';
import { canReadCanvas } from '../engine/canvasTrust';
import {
  PhotoReaderUnavailableError,
  scanPylonImageWithOcr,
  type OcrProgressUpdate,
} from '../engine/pylonOcr';
import type { Language } from '../i18n/translations';
import type { FuelType } from '../types/fuel';

interface PhotoScannerProps {
  lang: Language;
  /** null when no photo is being read. The form keeps this, because it cannot be sent meanwhile. */
  progress: OcrProgressUpdate | null;
  onProgress: (progress: OcrProgressUpdate | null) => void;
  onRead: (prices: Partial<Record<FuelType, number>>) => void;
}

const describeProgress = ({ stage, progress }: OcrProgressUpdate, fi: boolean): string => {
  switch (stage) {
    case 'loading':
      return fi ? `Ladataan kuvanlukijaa… ${progress} %` : `Loading the photo reader… ${progress}%`;
    case 'preprocessing':
      return fi ? 'Valmistellaan kuvaa…' : 'Preparing the photo…';
    case 'retrying_led':
      return fi ? 'Kokeillaan valotaulun lukua…' : 'Trying it as a glowing sign…';
    case 'recognizing':
      return fi ? `Luetaan hintoja… ${progress} %` : `Reading the prices… ${progress}%`;
  }
};

/** Takes or picks a photo of the price sign and reads the prices from it, all in the browser. */
export const PhotoScanner: React.FC<PhotoScannerProps> = ({ lang, progress, onProgress, onRead }) => {
  const fi = lang === 'fi';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  /** Only the newest request may change what is shown: a new one or closing ends the older ones. */
  const requestRef = useRef(0);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string; rawText: string } | null>(null);
  const [showRawText, setShowRawText] = useState(false);

  useEffect(
    () => () => {
      requestRef.current += 1;
    },
    []
  );

  // Also turns the camera off when the dialog closes
  useEffect(() => {
    if (!stream) return;
    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      void video.play().catch(() => {});
    }
    return () => stream.getTracks().forEach((track) => track.stop());
  }, [stream]);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setPhotoUrl(null);
    };
  }, [photo]);

  const shouldUseNativeCameraApp = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent ?? '';
    return /BensaTutkaAndroid|Android|iPhone|iPad|iPod/i.test(ua);
  };

  const pickPhoto = (withCamera: boolean) => {
    const input = fileInputRef.current;
    if (!input) return;
    // On a phone "capture" opens the camera app and leaves out the pictures already taken
    if (withCamera) input.setAttribute('capture', 'environment');
    else input.removeAttribute('capture');
    input.click();
  };

  const startCamera = async () => {
    setCameraNote(null);
    if (shouldUseNativeCameraApp()) {
      pickPhoto(true);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNote(
        fi
          ? 'Kamera ei ole käytettävissä tässä selaimessa. Valitse kuva laitteeltasi.'
          : 'The camera is not available in this browser. Pick a photo from your device.'
      );
      pickPhoto(true);
      return;
    }
    if (!canReadCanvas()) {
      setCameraNote(
        fi
          ? 'Selaimesi yksityisyyssuoja estää kameran kuvan lukemisen. Ota tai valitse kuva laitteellasi.'
          : 'Your browser’s privacy protection keeps websites from reading the camera picture. Take or pick a photo with your device.'
      );
      pickPhoto(true);
      return;
    }

    const request = ++requestRef.current;
    setStartingCamera(true);
    try {
      const started = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      if (request === requestRef.current) setStream(started);
      else started.getTracks().forEach((track) => track.stop());
    } catch {
      if (request !== requestRef.current) return;
      setCameraNote(
        fi
          ? 'Kameraa ei löytynyt tai lupaa ei annettu. Valitse kuva laitteeltasi.'
          : 'No camera was found or permission was not given. Pick a photo from your device.'
      );
      pickPhoto(false);
    } finally {
      setStartingCamera(false);
    }
  };

  const readPhoto = async (blob: Blob) => {
    const request = ++requestRef.current;
    const isCurrent = () => request === requestRef.current;
    setStream(null);
    setCameraNote(null);
    setPhoto(blob);
    setResult(null);
    setShowRawText(false);
    onProgress({ stage: 'preprocessing', progress: 10 });
    try {
      const { prices, confidence, rawText } = await scanPylonImageWithOcr(blob, (update) => {
        if (isCurrent()) onProgress(update);
      });
      if (!isCurrent()) return;
      const count = Object.keys(prices).length;
      setResult({
        ok: count > 0,
        text:
          count === 0
            ? fi
              ? 'Hintoja ei tunnistettu. Kuvaa hintataulu lähempää tai kirjoita hinnat käsin.'
              : 'No prices were recognized. Take the photo closer to the sign or type the prices.'
            : fi
            ? `Kuvasta luettiin ${count} ${count === 1 ? 'hinta' : 'hintaa'} (varmuus ${confidence} %). Tarkista luvut.`
            : `Read ${count} ${count === 1 ? 'price' : 'prices'} from the photo (${confidence}% certain). Check the numbers.`,
        rawText,
      });
      if (count > 0) onRead(prices);
    } catch (error) {
      if (!isCurrent()) return;
      setResult({
        ok: false,
        text:
          error instanceof PhotoReaderUnavailableError
            ? fi
              ? 'Kuvanlukijaa ei voitu ladata. Tarkista yhteytesi ja yritä uudelleen tai kirjoita hinnat käsin.'
              : 'The photo reader could not be loaded. Check your connection and try again, or type the prices.'
            : fi
            ? 'Kuvaa ei voitu lukea. Kokeile toista kuvaa tai kirjoita hinnat käsin.'
            : 'The photo could not be read. Try another photo or type the prices.',
        rawText: '',
      });
    }
    onProgress(null);
  };

  const stopReading = () => {
    requestRef.current += 1;
    setPhoto(null);
    onProgress(null);
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => blob && void readPhoto(blob), 'image/jpeg', 0.92);
  };

  return (
    <div className="space-y-2.5 pb-3.5 border-b border-[var(--border-subtle)]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        className="visually-hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void readPhoto(file);
          e.target.value = '';
        }}
      />

      <div className="grid min-[400px]:flex items-center gap-2">
        <button
          type="button"
          onClick={() => (stream ? setStream(null) : void startCamera())}
          disabled={progress !== null || startingCamera}
          className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60"
        >
          <Camera className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          <span>
            {stream ? (fi ? 'Sulje kamera' : 'Close camera') : fi ? 'Kuvaa hintataulu' : 'Snap the price sign'}
          </span>
          {!stream && <span className="text-[12px] font-semibold text-[var(--signal-best)]">+5</span>}
        </button>

        <button
          type="button"
          onClick={() => pickPhoto(false)}
          disabled={progress !== null}
          className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer transition-colors shrink-0 whitespace-nowrap disabled:opacity-60"
        >
          <Upload className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          <span>{fi ? 'Valitse kuva' : 'Pick a photo'}</span>
        </button>
      </div>

      {stream && (
        <div className="relative rounded-xl overflow-hidden bg-black border border-[var(--border-strong)]">
          <video ref={videoRef} autoPlay playsInline muted className="w-full h-52 object-cover block" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-4 h-44 rounded-lg border-2 border-dashed border-[var(--accent-primary)]/85 flex items-end justify-center pb-2"
          >
            <span className="px-2 py-0.5 rounded bg-black/70 text-[12px] font-semibold text-white">
              {fi ? 'Kohdista hintataulu kehykseen' : 'Fit the price sign inside the frame'}
            </span>
          </div>
          <div className="p-2.5 bg-[var(--bg-surface)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setStream(null)}
              className="px-3 h-9 rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              {fi ? 'Peruuta' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={captureFrame}
              className="inline-flex items-center gap-1.5 px-4 h-9 rounded-lg text-xs font-bold bg-[var(--accent-primary)] hover:brightness-110 text-[var(--on-accent)] cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{fi ? 'Ota kuva ja lue hinnat' : 'Take photo & read prices'}</span>
            </button>
          </div>
        </div>
      )}

      {cameraNote && (
        <p role="status" className="text-[12px] text-[var(--signal-warn)] font-medium">
          {cameraNote}
        </p>
      )}

      {progress && (
        <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-text)] shrink-0" />
            <span className="flex-1">{describeProgress(progress, fi)}</span>
            <button
              type="button"
              onClick={stopReading}
              className="text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline cursor-pointer"
            >
              {fi ? 'Keskeytä' : 'Stop'}
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-200"
              style={{ width: `${Math.max(12, progress.progress)}%` }}
            />
          </div>
        </div>
      )}

      {photoUrl && !stream && (
        <div className="flex items-start gap-2.5 p-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
          <img
            src={photoUrl}
            alt={fi ? 'Kuva hintataulusta' : 'Photo of the price sign'}
            width={64}
            height={64}
            decoding="async"
            className="w-16 h-16 object-cover rounded-lg border border-[var(--border-subtle)] shrink-0 bg-black"
          />
          {result && (
            <div className="flex-1 min-w-0 space-y-1">
              <div
                role="status"
                className={`flex items-start gap-1.5 text-xs font-semibold ${
                  result.ok ? 'text-[var(--signal-best)]' : 'text-[var(--signal-warn)]'
                }`}
              >
                {result.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                )}
                <span>{result.text}</span>
              </div>
              {result.rawText && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    aria-expanded={showRawText}
                    className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline cursor-pointer"
                  >
                    {showRawText
                      ? fi
                        ? 'Piilota luettu teksti'
                        : 'Hide the text that was read'
                      : fi
                      ? 'Näytä luettu teksti'
                      : 'Show the text that was read'}
                  </button>
                  {showRawText && (
                    <pre className="mt-1 p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12px] font-telemetry text-[var(--text-secondary)] whitespace-pre-wrap max-h-24 overflow-y-auto">
                      {result.rawText}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
