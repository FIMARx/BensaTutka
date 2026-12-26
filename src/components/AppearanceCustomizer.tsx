import React, { useState } from 'react';
import { ArrowCounterClockwise, Eyedropper, PaintBrush, Sparkle } from '@phosphor-icons/react';
import {
  ACCENT_HEX,
  DEFAULT_APPEARANCE,
  sanitizeFontName,
  sanitizeHex,
  type AccentPresetId,
  type AppearancePrefs,
  type CornerStyleId,
  type FontPresetId,
  type SurfaceMoodId,
} from '../engine/appearance';
import type { Language } from '../i18n/translations';
import { HsvColorPicker } from './HsvColorPicker';

interface AppearanceCustomizerProps {
  value: AppearancePrefs;
  onChange: (next: AppearancePrefs) => void;
  lang: Language;
}

const QUICK_VIBES: Array<{
  id: string;
  labelFi: string;
  labelEn: string;
  swatch: string;
  prefs: Partial<AppearancePrefs>;
}> = [
  {
    id: 'nordic',
    labelFi: 'Oranssi (vakio)',
    labelEn: 'Nordic Orange',
    swatch: '#FF6B1A',
    prefs: { accent: 'orange', surface: 'default', corners: 'default', font: 'bensatutka' },
  },
  {
    id: 'sakura',
    labelFi: 'Pinkki',
    labelEn: 'Sakura Pink',
    swatch: '#EC4899',
    prefs: { accent: 'pink', surface: 'sakura', corners: 'round' },
  },
  {
    id: 'midnight',
    labelFi: 'Sininen yö',
    labelEn: 'Midnight Blue',
    swatch: '#3B82F6',
    prefs: { accent: 'blue', surface: 'midnight', corners: 'default' },
  },
  {
    id: 'amoled',
    labelFi: 'AMOLED',
    labelEn: 'AMOLED Black',
    swatch: '#10B981',
    prefs: { accent: 'emerald', surface: 'amoled', corners: 'sharp' },
  },
  {
    id: 'lavender',
    labelFi: 'Violetti',
    labelEn: 'Violet Dusk',
    swatch: '#A855F7',
    prefs: { accent: 'purple', surface: 'lavender', corners: 'round' },
  },
  {
    id: 'forest',
    labelFi: 'Metsä',
    labelEn: 'Nordic Pine',
    swatch: '#06B6D4',
    prefs: { accent: 'cyan', surface: 'forest', corners: 'balanced' },
  },
];

const ACCENT_OPTIONS: Array<{ id: Exclude<AccentPresetId, 'custom'>; fi: string; en: string }> = [
  { id: 'orange', fi: 'Oranssi', en: 'Orange' },
  { id: 'pink', fi: 'Pinkki', en: 'Pink' },
  { id: 'blue', fi: 'Sininen', en: 'Blue' },
  { id: 'emerald', fi: 'Vihreä', en: 'Green' },
  { id: 'purple', fi: 'Violetti', en: 'Purple' },
  { id: 'red', fi: 'Punainen', en: 'Red' },
  { id: 'cyan', fi: 'Turkoosi', en: 'Cyan' },
  { id: 'amber', fi: 'Kulta', en: 'Amber' },
];

const SURFACE_OPTIONS: Array<{ id: SurfaceMoodId; fi: string; en: string }> = [
  { id: 'default', fi: 'Vakio', en: 'Default' },
  { id: 'amoled', fi: 'AMOLED', en: 'AMOLED' },
  { id: 'midnight', fi: 'Sininen', en: 'Midnight' },
  { id: 'sakura', fi: 'Pinkki', en: 'Pink' },
  { id: 'forest', fi: 'Metsä', en: 'Forest' },
  { id: 'lavender', fi: 'Violetti', en: 'Violet' },
  { id: 'warm', fi: 'Lämmin', en: 'Warm' },
];

const FONT_OPTIONS: Array<{ id: FontPresetId; fi: string; en: string; previewFont?: string }> = [
  { id: 'bensatutka', fi: 'BensaTutka', en: 'BensaTutka', previewFont: "'DM Sans', sans-serif" },
  { id: 'system', fi: 'Normaali', en: 'Normal', previewFont: 'system-ui, sans-serif' },
  { id: 'rounded', fi: 'Pehmeä', en: 'Soft', previewFont: "ui-rounded, 'Trebuchet MS', sans-serif" },
  { id: 'serif', fi: 'Serif', en: 'Serif', previewFont: 'Georgia, serif' },
  { id: 'mono', fi: 'Mono', en: 'Mono', previewFont: 'ui-monospace, monospace' },
  { id: 'custom', fi: 'Oma fontti', en: 'Custom' },
];

const CORNER_OPTIONS: Array<{ id: CornerStyleId; fi: string; en: string; sampleRadius: string }> = [
  { id: 'sharp', fi: 'Terävä', en: 'Sharp', sampleRadius: '2px' },
  { id: 'balanced', fi: 'Hillitty', en: 'Subtle', sampleRadius: '6px' },
  { id: 'default', fi: 'Vakio', en: 'Default', sampleRadius: '10px' },
  { id: 'round', fi: 'Pyöreä', en: 'Round', sampleRadius: '16px' },
  { id: 'pill', fi: 'Pilleri', en: 'Pill', sampleRadius: '9999px' },
];

export const AppearanceCustomizer: React.FC<AppearanceCustomizerProps> = ({
  value,
  onChange,
  lang,
}) => {
  const fi = lang === 'fi';
  const [pickerOpen, setPickerOpen] = useState(false);
  const [beforePicker, setBeforePicker] = useState<AppearancePrefs | null>(null);
  const isCustomModified =
    value.accent !== DEFAULT_APPEARANCE.accent ||
    value.surface !== DEFAULT_APPEARANCE.surface ||
    value.font !== DEFAULT_APPEARANCE.font ||
    value.corners !== DEFAULT_APPEARANCE.corners;

  return (
    <div className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <PaintBrush size={15} weight="duotone" className="text-[var(--accent-text)]" />
          <h4 className="text-xs font-bold text-[var(--text-primary)]">
            {fi ? 'Mukauta ulkoasua' : 'Customize appearance'}
          </h4>
        </div>
        {isCustomModified && (
          <button
            type="button"
            onClick={() => {
              setPickerOpen(false);
              onChange(DEFAULT_APPEARANCE);
            }}
            className="inline-flex items-center gap-1 min-h-[44px] px-1 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowCounterClockwise size={13} weight="bold" />
            <span>{fi ? 'Palauta' : 'Reset'}</span>
          </button>
        )}
      </div>

      {/* 1-Tap Theme Vibes */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
          <Sparkle size={13} weight="duotone" className="text-[var(--accent-text)]" />
          <span>{fi ? 'Valmiit teemat' : 'Quick themes'}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {QUICK_VIBES.map((vibe) => (
            <button
              key={vibe.id}
              type="button"
              onClick={() => onChange({ ...value, ...vibe.prefs })}
              className="flex items-center gap-2 px-2.5 min-h-[44px] rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] text-left cursor-pointer transition-colors"
            >
              <span
                aria-hidden="true"
                className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                style={{ backgroundColor: vibe.swatch }}
              />
              <span className="truncate">{fi ? vibe.labelFi : vibe.labelEn}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Accent Color Swatches + Custom Color Picker */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          {fi ? 'Korostusväri' : 'Accent color'}
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {ACCENT_OPTIONS.map((opt) => {
            const active = value.accent === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...value, accent: opt.id })}
                className={`flex items-center gap-1.5 px-2 min-h-[44px] rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: ACCENT_HEX[opt.id] }}
                />
                <span className="truncate">{fi ? opt.fi : opt.en}</span>
              </button>
            );
          })}
        </div>

        {/* Custom In-App HSV Color Picker (replaces native OS color dialog) */}
        <div className="pt-1 space-y-2">
          <button
            type="button"
            aria-expanded={pickerOpen}
            onClick={() => {
              if (!pickerOpen) {
                setBeforePicker(value);
                setPickerOpen(true);
              } else {
                setPickerOpen(false);
              }
            }}
            className={`w-full flex items-center justify-between gap-2 px-3 min-h-[44px] rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              value.accent === 'custom' || pickerOpen
                ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                style={{ backgroundColor: sanitizeHex(value.customHex) }}
              />
              <span className="truncate">{fi ? 'Oma väri (värivalitsin)' : 'Custom color picker'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-telemetry text-xs text-[var(--text-muted)] shrink-0">
              <span>{sanitizeHex(value.customHex).toUpperCase()}</span>
              <Eyedropper size={14} weight="duotone" className="text-[var(--accent-text)]" />
            </span>
          </button>

          {pickerOpen && (
            <HsvColorPicker
              value={sanitizeHex(value.customHex)}
              lang={lang}
              onLiveChange={(hex) =>
                onChange({ ...value, accent: 'custom', customHex: sanitizeHex(hex) })
              }
              onCommit={(hex) => {
                onChange({ ...value, accent: 'custom', customHex: sanitizeHex(hex) });
                setPickerOpen(false);
                setBeforePicker(null);
              }}
              onCancel={() => {
                if (beforePicker) onChange(beforePicker);
                setPickerOpen(false);
                setBeforePicker(null);
              }}
            />
          )}
        </div>
      </div>

      {/* Surface Tint / Mood */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          {fi ? 'Taustasävy' : 'Surface palette'}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SURFACE_OPTIONS.map((opt) => {
            const active = value.surface === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...value, surface: opt.id })}
                className={`px-3 min-h-[44px] rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {fi ? opt.fi : opt.en}
              </button>
            );
          })}
        </div>
      </div>

      {/* Font Family + Custom Font */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          {fi ? 'Fontti' : 'Font'}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {FONT_OPTIONS.map((opt) => {
            const active = value.font === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...value, font: opt.id })}
                style={opt.previewFont ? { fontFamily: opt.previewFont } : undefined}
                className={`px-2 min-h-[44px] rounded-lg border text-xs font-semibold truncate cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {fi ? opt.fi : opt.en}
              </button>
            );
          })}
        </div>

        {value.font === 'custom' && (
          <div className="space-y-1 pt-1">
            <label htmlFor="bt-custom-font" className="text-xs text-[var(--text-muted)] block">
              {fi
                ? 'Kirjoita laitteellesi asennetun fontin nimi (esim. Inter, Verdana, JetBrains Mono)'
                : 'Type any font installed on your device (e.g. Inter, Verdana, JetBrains Mono)'}
            </label>
            <input
              id="bt-custom-font"
              type="text"
              maxLength={48}
              value={value.customFont}
              onChange={(e) =>
                onChange({ ...value, font: 'custom', customFont: sanitizeFontName(e.target.value) })
              }
              placeholder="Inter"
              className="w-full h-11 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-base text-[var(--text-primary)]"
            />
          </div>
        )}
      </div>

      {/* Button & Card Corners */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          {fi ? 'Kulmien pyöristys' : 'Button & card corners'}
        </div>
        <div className="grid grid-cols-5 gap-1">
          {CORNER_OPTIONS.map((opt) => {
            const active = value.corners === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...value, corners: opt.id })}
                style={{ borderRadius: opt.sampleRadius }}
                className={`px-1 min-h-[44px] border text-xs font-semibold truncate cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {fi ? opt.fi : opt.en}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
