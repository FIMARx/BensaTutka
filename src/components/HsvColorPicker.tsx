import React, { useRef, useState } from 'react';
import { Check, X } from '@phosphor-icons/react';
import { hexToHsv, hsvToHex, isValidHex6, type HsvColor } from '../engine/colorPicker';
import type { Language } from '../i18n/translations';

interface HsvColorPickerProps {
  value: string;
  onLiveChange: (hex: string) => void;
  onCommit: (hex: string) => void;
  onCancel: () => void;
  lang: Language;
}

/** In-app Saturation × Brightness + Hue picker (replaces the dated OS native color dialog). */
export const HsvColorPicker: React.FC<HsvColorPickerProps> = ({
  value,
  onLiveChange,
  onCommit,
  onCancel,
  lang,
}) => {
  const fi = lang === 'fi';
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(value));
  const [hexDraft, setHexDraft] = useState<string>(() => hsvToHex(hexToHsv(value)));
  const padRef = useRef<HTMLDivElement | null>(null);

  const currentHex = hsvToHex(hsv);
  const pureHueHex = hsvToHex({ h: hsv.h, s: 1, v: 1 });

  const applyHsv = (next: HsvColor) => {
    setHsv(next);
    const hex = hsvToHex(next);
    setHexDraft(hex);
    onLiveChange(hex);
  };

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const v = Math.min(1, Math.max(0, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    applyHsv({ h: hsv.h, s, v });
  };

  return (
    <div
      role="group"
      aria-label={fi ? 'Oman värin valitsin' : 'Custom color picker'}
      className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-md)] space-y-3"
    >
      {/* 2D Saturation × Brightness field */}
      <div
        ref={padRef}
        role="slider"
        tabIndex={0}
        aria-label={fi ? 'Kylläisyys ja kirkkaus' : 'Saturation and brightness'}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1 || e.pointerType === 'touch') {
            updateFromPointer(e.clientX, e.clientY);
          }
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.04;
          if (e.key === 'ArrowRight') { e.preventDefault(); applyHsv({ ...hsv, s: Math.min(1, hsv.s + step) }); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); applyHsv({ ...hsv, s: Math.max(0, hsv.s - step) }); }
          if (e.key === 'ArrowUp') { e.preventDefault(); applyHsv({ ...hsv, v: Math.min(1, hsv.v + step) }); }
          if (e.key === 'ArrowDown') { e.preventDefault(); applyHsv({ ...hsv, v: Math.max(0, hsv.v - step) }); }
        }}
        className="relative w-full h-36 rounded-lg overflow-hidden cursor-crosshair touch-none border border-black/15"
        style={{
          backgroundColor: pureHueHex,
          backgroundImage:
            'linear-gradient(to top, #000000, rgba(0,0,0,0)), linear-gradient(to right, #ffffff, rgba(255,255,255,0))',
        }}
      >
        <span
          aria-hidden="true"
          className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.65)] pointer-events-none"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: currentHex,
          }}
        />
      </div>

      {/* Hue spectrum slider */}
      <div className="space-y-1">
        <label htmlFor="bt-hsv-hue" className="sr-only">
          {fi ? 'Värisävy' : 'Hue'}
        </label>
        <input
          id="bt-hsv-hue"
          type="range"
          min={0}
          max={359}
          step={1}
          value={Math.round(hsv.h)}
          onChange={(e) => applyHsv({ ...hsv, h: Number(e.target.value) })}
          className="w-full h-4 rounded-full appearance-none cursor-pointer"
          style={{
            background:
              'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
          }}
        />
      </div>

      {/* Preview swatch + Hex input + Cancel / Done */}
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="w-10 h-11 rounded-lg border border-black/20 shrink-0"
          style={{ backgroundColor: currentHex }}
        />
        <input
          type="text"
          aria-label={fi ? 'Hex-värikoodi' : 'Hex color code'}
          value={hexDraft}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            const raw = e.target.value;
            setHexDraft(raw);
            const normalized = raw.startsWith('#') ? raw : `#${raw}`;
            if (isValidHex6(normalized)) {
              const next = hexToHsv(normalized);
              setHsv(next);
              onLiveChange(normalized.toUpperCase());
            }
          }}
          className="flex-1 min-w-0 h-11 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] font-telemetry text-base text-[var(--text-primary)] uppercase"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 px-3 min-h-[44px] rounded-lg text-xs font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
        >
          <X size={14} weight="bold" />
          <span>{fi ? 'Peruuta' : 'Cancel'}</span>
        </button>
        <button
          type="button"
          onClick={() => onCommit(currentHex)}
          className="inline-flex items-center gap-1 px-3.5 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
        >
          <Check size={14} weight="bold" />
          <span>{fi ? 'Valmis' : 'Done'}</span>
        </button>
      </div>
    </div>
  );
};
