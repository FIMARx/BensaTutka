import React, { useMemo, useRef, useState } from 'react';
import { Download, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { baseConsumption, lastOdometer, measureConsumption } from '../engine/consumption';
import {
  computeLogbookAnalytics,
  exportFillUpsToCsv,
  parseImportedFillUps,
} from '../engine/fillupCsv';
import { getEffectiveConsumption } from '../engine/fuelMath';
import {
  carTitle,
  describeFillUpProblem,
  readFillUpForm,
  type FillUpProblem,
} from '../engine/garageForms';
import { useSecondTap } from '../hooks/useSecondTap';
import { formatDecimal, formatEur, formatPriceNum, type Language } from '../i18n/translations';
import type { CarProfile, FillUpLog } from '../types/fuel';

type NewFillUp = Omit<FillUpLog, 'id' | 'loggedAt'>;

const SHOWN_AT_FIRST = 5;
const MONTH_MS = 30 * 86_400_000;

const to2 = (n: number) => Number(n.toFixed(2));

interface FillUpFormProps {
  car: CarProfile;
  usualPrice: number;
  lastOdometerKm: number | null;
  isSignedIn: boolean;
  lang: Language;
  onSave: (entry: NewFillUp) => void;
}

const FillUpForm: React.FC<FillUpFormProps> = ({
  car,
  usualPrice,
  lastOdometerKm,
  isSignedIn,
  lang,
  onSave,
}) => {
  const fi = lang === 'fi';
  const isEv = car.fuelType === 'EV';
  const [stationName, setStationName] = useState('');
  const [form, setForm] = useState({
    liters: String(car.typicalFillLiters),
    price: usualPrice > 0 ? formatPriceNum(usualPrice, lang) : '',
    odometer: '',
  });
  const [totalDraft, setTotalDraft] = useState('');
  const [problem, setProblem] = useState<FillUpProblem | null>(null);
  const wrongField = problem === 'odometer-too-low' ? 'odometer' : problem;

  const handleTotalChange = (raw: string) => {
    setTotalDraft(raw);
    const total = Number(raw.replace(',', '.'));
    const unit = Number(form.price.replace(',', '.'));
    if (Number.isFinite(total) && total > 0 && Number.isFinite(unit) && unit >= 0.05) {
      const calcLiters = Number((total / unit).toFixed(2));
      if (calcLiters > 0 && calcLiters <= 250) {
        setForm((prev) => ({
          ...prev,
          liters: formatDecimal(calcLiters, 2, lang),
        }));
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const read = readFillUpForm(form, lastOdometerKm);
    if (!read.ok) {
      setProblem(read.problem);
      document.getElementById(`fill-${read.problem === 'odometer-too-low' ? 'odometer' : read.problem}`)?.focus();
      return;
    }
    const { liters, pricePerLiter, odometerKm } = read;
    onSave({
      carId: car.id,
      stationName: stationName.trim() || (fi ? 'Paikallinen asema' : 'Local station'),
      fuelType: car.fuelType,
      liters,
      pricePerLiter,
      totalEur: to2(liters * pricePerLiter),
      savedVsMedianEur: usualPrice > 0 ? to2(Math.max(0, (usualPrice - pricePerLiter) * liters)) : 0,
      odometerKm,
    });
  };

  const fields = [
    { key: 'liters', label: isEv ? (fi ? 'Energia (kWh)' : 'Energy (kWh)') : fi ? 'Litrat (L)' : 'Liters (L)', placeholder: '' },
    {
      key: 'price',
      label: isEv ? '€/kWh' : '€/L',
      placeholder: isEv ? (fi ? 'esim. 0,350' : 'e.g. 0.350') : fi ? 'esim. 2,049' : 'e.g. 2.049',
    },
    { key: 'odometer', label: fi ? 'Mittari (km)' : 'Odo (km)', placeholder: fi ? 'valinn.' : 'opt.' },
  ] as const;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2.5"
    >
      <input
        type="text"
        aria-label={fi ? 'Aseman nimi' : 'Station name'}
        placeholder={
          isEv
            ? fi
              ? 'Latausasema (esim. K-Lataus Merituuli)'
              : 'Charger name (e.g. K-Lataus Merituuli)'
            : fi
            ? 'Aseman nimi (esim. St1 Kruununhaka)'
            : 'Station name (e.g. St1 Kruununhaka)'
        }
        maxLength={60}
        value={stationName}
        onChange={(e) => setStationName(e.target.value)}
        className="w-full px-3 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs"
      />
      <div className="grid grid-cols-3 gap-2">
        {fields.map(({ key, label, placeholder }) => (
          <div key={key}>
            <label htmlFor={`fill-${key}`} className="block text-[12px] text-[var(--text-muted)] mb-1">
              {label}
            </label>
            <input
              id={`fill-${key}`}
              type="text"
              inputMode={key === 'odometer' ? 'numeric' : 'decimal'}
              autoComplete="off"
              placeholder={placeholder}
              value={form[key]}
              aria-invalid={wrongField === key}
              aria-describedby={wrongField === key ? 'fill-problem' : undefined}
              onChange={(e) => {
                setForm({ ...form, [key]: e.target.value });
                setProblem(null);
              }}
              className={`w-full px-2.5 h-9 rounded-lg bg-[var(--bg-surface)] border font-telemetry text-xs font-bold ${
                wrongField === key ? 'border-[var(--signal-danger)]' : 'border-[var(--border-subtle)]'
              }`}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="fill-total-eur" className="text-[12px] text-[var(--text-muted)] shrink-0">
          {fi ? 'Tai summa (€):' : 'Or total (€):'}
        </label>
        <input
          id="fill-total-eur"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={
            isEv
              ? fi
                ? 'esim. 18,50 → laskee kWh'
                : 'e.g. 18.50 → auto-kWh'
              : fi
              ? 'esim. 82,50 → laskee litrat'
              : 'e.g. 82.50 → auto-liters'
          }
          value={totalDraft}
          onChange={(e) => handleTotalChange(e.target.value)}
          className="flex-1 min-w-0 px-2.5 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-telemetry text-xs"
        />
      </div>
      {problem ? (
        <p id="fill-problem" role="alert" className="text-[12px] text-[var(--signal-danger)]">
          {describeFillUpProblem(problem, lastOdometerKm, lang, car.fuelType)}
        </p>
      ) : (
        <p className="text-[12px] text-[var(--text-muted)] leading-snug">
          {isEv
            ? fi
              ? 'Kulutus lasketaan mittarilukemien väliltä (kWh/100 km).'
              : 'Consumption is measured between odometer readings (kWh/100 km).'
            : fi
            ? 'Kulutus lasketaan mittarilukemien väliltä. Tankkaa täyteen, kun kirjaat lukeman.'
            : 'Consumption is measured between odometer readings. Fill the tank full when you enter one.'}
        </p>
      )}
      <button
        type="submit"
        className="w-full h-9 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
      >
        {isEv ? (fi ? 'Tallenna lataus' : 'Save charge') : fi ? 'Tallenna tankkaus' : 'Save fill-up'}
        {isSignedIn && ' (+5)'}
      </button>
    </form>
  );
};

interface FillUpSectionProps {
  car: CarProfile;
  /** Of every car in the garage, newest first */
  logs: FillUpLog[];
  hasManyCars: boolean;
  /** 0 when nobody has reported a price for this fuel */
  usualPrice: number;
  isSignedIn: boolean;
  lang: Language;
  onAdd: (entry: NewFillUp) => void;
  onDelete: (id: string) => Promise<void>;
  onChangeConsumption: (litersPer100km: number) => void;
}

/** The fill-up log of one car, what it has cost and the consumption measured from it. */
export const FillUpSection: React.FC<FillUpSectionProps> = ({
  car,
  logs,
  hasManyCars,
  usualPrice,
  isSignedIn,
  lang,
  onAdd,
  onDelete,
  onChangeConsumption,
}) => {
  const fi = lang === 'fi';
  const isEv = car.fuelType === 'EV';
  const unit = isEv ? 'kWh' : 'L';
  const [isAdding, setIsAdding] = useState(false);
  const [showsAll, setShowsAll] = useState(false);
  const [tappedId, setTappedId] = useSecondTap();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const carLogs = useMemo(() => logs.filter((log) => log.carId === car.id), [logs, car.id]);
  const analytics = useMemo(() => computeLogbookAnalytics(carLogs, lang), [carLogs, lang]);
  const shownLogs = showsAll ? carLogs : carLogs.slice(0, SHOWN_AT_FIRST);

  const handleExportCsv = () => {
    if (carLogs.length === 0) return;
    const csv = exportFillUpsToCsv(carLogs, lang);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const prefix = isEv ? (fi ? 'lataukset' : 'charges') : fi ? 'tankkaukset' : 'fillups';
    a.download = `bensatutka-${prefix}-${car.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'auto'}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedFillUps(text, car.id, car.fuelType, lang);
      if (parsed.length === 0) {
        setImportNotice(
          isEv
            ? fi
              ? 'Tiedostosta ei löytynyt luettavia latauksia. Tarkista CSV-sarakkeet.'
              : 'No valid charges found in that file. Check the CSV columns.'
            : fi
            ? 'Tiedostosta ei löytynyt luettavia tankkauksia. Tarkista CSV-sarakkeet.'
            : 'No valid fill-ups found in that file. Check the CSV columns.'
        );
        return;
      }
      for (const entry of parsed) {
        const { loggedAt: _loggedAt, ...rest } = entry;
        void _loggedAt;
        onAdd(rest);
      }
      const n = parsed.length;
      setImportNotice(
        fi
          ? `Tuotu ${n} ${isEv ? (n === 1 ? 'lataus' : 'latausta') : n === 1 ? 'tankkaus' : 'tankkausta'} autolle ${carTitle(car, lang)}.`
          : `Imported ${n} ${isEv ? (n === 1 ? 'charge' : 'charges') : n === 1 ? 'fill-up' : 'fill-ups'} for ${carTitle(car, lang)}.`
      );
    } catch {
      setImportNotice(fi ? 'CSV-tiedoston luku epäonnistui.' : 'Could not read CSV file.');
    }
  };
  const monthlySpend = carLogs
    .filter((log) => Date.now() - Date.parse(log.loggedAt) <= MONTH_MS)
    .reduce((sum, log) => sum + log.totalEur, 0);
  const totalSaved = logs.reduce((sum, log) => sum + Math.max(0, log.savedVsMedianEur), 0);
  const measured = measureConsumption(carLogs);
  const isOff = measured !== null && Math.abs(measured - getEffectiveConsumption(car)) >= 0.2;

  const handleDelete = async (id: string) => {
    if (tappedId !== id) {
      setTappedId(id);
      return;
    }
    setTappedId(null);
    setDeletingId(id);
    await onDelete(id);
    setDeletingId(null);
  };

  return (
    <section className="px-4 py-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            {isEv
              ? fi
                ? 'Latausloki ja säästöt'
                : 'Charging log & savings'
              : fi
              ? 'Tankkausloki ja säästöt'
              : 'Fill-up log & savings'}
          </h3>
          <p className="text-[12px] text-[var(--text-muted)]">
            {isEv
              ? fi
                ? `Kirjaa lataukset${isSignedIn ? ' (+5 / päivä)' : ''} ja seuraa todellista kulutusta`
                : `Log charges${isSignedIn ? ' (+5 / day)' : ''} and track real energy economy`
              : fi
              ? `Kirjaa tankkaukset${isSignedIn ? ' (+5 / päivä)' : ''} ja mittaa todellinen kulutus`
              : `Log fills${isSignedIn ? ' (+5 / day)' : ''} and track real fuel economy`}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={importRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={(e) => void handleImportCsv(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            title={
              isEv
                ? fi
                  ? 'Tuo lataukset CSV-tiedostosta'
                  : 'Import charging CSV'
                : fi
                ? 'Tuo CSV (esim. Tankkaus.com)'
                : 'Import fill-up CSV'
            }
            aria-label={
              isEv
                ? fi
                  ? 'Tuo lataukset CSV-tiedostosta'
                  : 'Import charges from CSV'
                : fi
                ? 'Tuo tankkaukset CSV-tiedostosta'
                : 'Import fill-ups from CSV'
            }
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
          >
            <Upload className="w-4 h-4" />
          </button>
          {carLogs.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              title={fi ? 'Vie CSV-tiedostoon' : 'Export to CSV'}
              aria-label={
                isEv
                  ? fi
                    ? 'Vie lataukset CSV-tiedostoon'
                    : 'Export charges to CSV'
                  : fi
                  ? 'Vie tankkaukset CSV-tiedostoon'
                  : 'Export fill-ups to CSV'
              }
              className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            aria-expanded={isAdding}
            onClick={() => setIsAdding((v) => !v)}
            className="inline-flex items-center gap-1 px-3 min-h-[44px] rounded-lg text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] cursor-pointer"
          >
            {!isAdding && <Plus className="w-3.5 h-3.5 text-[var(--accent-text)]" />}
            <span>
              {isAdding
                ? fi
                  ? 'Sulje'
                  : 'Close'
                : fi
                ? 'Kirjaa'
                : isEv
                ? 'Log charge'
                : 'Log fill'}
            </span>
          </button>
        </div>
      </div>

      {importNotice && (
        <p role="status" className="text-[12px] font-medium text-[var(--accent-text)]">
          {importNotice}
        </p>
      )}

      <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-0.5">
        <div className="pr-3">
          <div className="text-[12px] text-[var(--text-muted)]">
            {hasManyCars ? (fi ? 'Säästö, kaikki autot' : 'Saved, all cars') : fi ? 'Säästetty yht.' : 'Total saved'}
          </div>
          <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5">
            {formatEur(totalSaved, lang)}
          </div>
        </div>
        <div className="px-3">
          <div className="text-[12px] text-[var(--text-muted)]">{fi ? '30 pv kulut' : '30d spend'}</div>
          <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
            {formatEur(monthlySpend, lang)}
          </div>
        </div>
        <div className="pl-3">
          <div className="text-[12px] text-[var(--text-muted)]">{fi ? 'Mitattu kulutus' : 'Measured'}</div>
          <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
            {measured !== null ? `${formatDecimal(measured, 1, lang)} ${unit}/100` : '—'}
          </div>
        </div>
      </div>

      {carLogs.length >= 2 && (
        <div className="p-3 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] space-y-2.5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-[12px] text-[var(--text-muted)]">
                {fi ? 'Kulu / 100 km' : 'Cost / 100 km'}
              </div>
              <div className="font-telemetry text-xs font-bold text-[var(--text-primary)] mt-0.5">
                {analytics.eurPer100Km !== null ? formatEur(analytics.eurPer100Km, lang) : '—'}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[var(--text-muted)]">
                {isEv ? (fi ? 'Paras lataus' : 'Best charge') : fi ? 'Paras tankki' : 'Best tank'}
              </div>
              <div className="font-telemetry text-xs font-bold text-[var(--signal-best)] mt-0.5">
                {analytics.bestL100 !== null ? `${formatDecimal(analytics.bestL100, 1, lang)} ${unit}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[12px] text-[var(--text-muted)]">
                {fi ? 'Talvi / Kesä' : 'Winter / Summer'}
              </div>
              <div className="font-telemetry text-xs font-bold text-[var(--text-primary)] mt-0.5">
                {analytics.winterL100 !== null || analytics.summerL100 !== null
                  ? `${analytics.winterL100 !== null ? formatDecimal(analytics.winterL100, 1, lang) : '—'} / ${
                      analytics.summerL100 !== null ? formatDecimal(analytics.summerL100, 1, lang) : '—'
                    }`
                  : `${formatDecimal(analytics.totalLiters, 0, lang)} ${unit}`}
              </div>
            </div>
          </div>

          {analytics.monthly.length >= 2 && (
            <div className="space-y-1">
              <div className="text-[12px] text-[var(--text-muted)]">
                {fi
                  ? 'Kuukausikulut (€)'
                  : isEv
                  ? 'Monthly charging spend (€)'
                  : 'Monthly fuel spend (€)'}
              </div>
              {(() => {
                const maxEur = Math.max(1, ...analytics.monthly.map((m) => m.totalEur));
                return (
                  <div className="grid gap-1.5 items-end h-16" style={{ gridTemplateColumns: `repeat(${analytics.monthly.length}, minmax(0, 1fr))` }}>
                    {analytics.monthly.map((m) => {
                      const pct = Math.max(14, Math.round((m.totalEur / maxEur) * 100));
                      return (
                        <div key={m.monthKey} className="flex flex-col items-center gap-0.5 h-full justify-end">
                          <span className="font-telemetry text-[12px] text-[var(--text-secondary)]">
                            {Math.round(m.totalEur)}€
                          </span>
                          <div
                            className="w-full rounded-t-md bg-[var(--accent-primary)]/75"
                            style={{ height: `${Math.round(pct * 0.42)}px` }}
                          />
                          <span className="text-[12px] text-[var(--text-muted)]">{m.label}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {isOff && (
        <button
          type="button"
          onClick={() => onChangeConsumption(baseConsumption(measured, Boolean(car.winterMode)))}
          className="w-full px-3 py-2 rounded-lg bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/35 text-xs font-semibold text-[var(--accent-text)] hover:brightness-110 transition cursor-pointer text-left"
        >
          {fi
            ? `Ota mitattu kulutus käyttöön: ${carTitle(car, lang)}, ${formatDecimal(measured, 1, lang)} ${unit}/100 km →`
            : `Use the measured consumption for ${carTitle(car, lang)}: ${formatDecimal(measured, 1, lang)} ${unit}/100 km →`}
        </button>
      )}

      {isAdding && (
        <FillUpForm
          key={car.id}
          car={car}
          usualPrice={usualPrice}
          lastOdometerKm={lastOdometer(carLogs)}
          isSignedIn={isSignedIn}
          lang={lang}
          onSave={(entry) => {
            // It is stored on the device at once and sent from there
            onAdd(entry);
            setIsAdding(false);
          }}
        />
      )}

      {carLogs.length > 0 ? (
        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 overflow-hidden">
          {shownLogs.map((log) => (
            <div key={log.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-[var(--text-primary)] truncate">{log.stationName}</div>
                <div className="text-[12px] text-[var(--text-muted)] font-telemetry">
                  {formatDecimal(log.liters, 1, lang)} {log.fuelType === 'EV' ? 'kWh' : 'L'} ×{' '}
                  {formatPriceNum(log.pricePerLiter, lang)} €
                  {log.odometerKm ? ` · ${log.odometerKm.toLocaleString(fi ? 'fi-FI' : 'en-US')} km` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className="font-telemetry font-bold text-[var(--text-primary)]">
                    {formatEur(log.totalEur, lang)}
                  </div>
                  {log.savedVsMedianEur > 0.05 && (
                    <div className="font-telemetry text-[12px] font-bold text-[var(--signal-best)]">
                      -{formatEur(log.savedVsMedianEur, lang)}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={deletingId !== null}
                  onClick={() => void handleDelete(log.id)}
                  aria-label={
                    tappedId === log.id
                      ? fi
                        ? 'Vahvista poisto'
                        : 'Confirm deleting'
                      : fi
                      ? `Poista merkintä: ${log.stationName}`
                      : `${log.fuelType === 'EV' ? 'Delete charge' : 'Delete fill-up'}: ${log.stationName}`
                  }
                  className={`inline-flex items-center justify-center h-7 rounded-lg cursor-pointer ${
                    tappedId === log.id
                      ? 'px-2.5 text-[12px] font-bold bg-[var(--signal-danger-bg)] text-[var(--signal-danger)] border border-[var(--signal-danger-border)]'
                      : 'w-7 text-[var(--text-muted)] hover:text-[var(--signal-danger)]'
                  }`}
                >
                  {deletingId === log.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : tappedId === log.id ? (
                    fi ? 'Poista?' : 'Delete?'
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))}
          {carLogs.length > SHOWN_AT_FIRST && (
            <button
              type="button"
              onClick={() => setShowsAll((v) => !v)}
              className="w-full px-3 py-2 text-[12px] font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              {showsAll
                ? fi
                  ? 'Näytä vain uusimmat'
                  : 'Show only the newest'
                : fi
                ? `Näytä kaikki (${carLogs.length})`
                : `Show all (${carLogs.length})`}
            </button>
          )}
        </div>
      ) : (
        !isAdding && (
          <p className="text-[12px] text-[var(--text-muted)]">
            {isEv
              ? fi
                ? 'Latauksia ei ole vielä kirjattu — napauta "Kirjaa" tai "Kirjaa lataus" aseman tiedoista.'
                : 'No logged charges yet — tap "Log charge" above or on any charging station.'
              : fi
              ? 'Tankkauksia ei ole vielä kirjattu — napauta "Kirjaa" tai "Tankkasin" aseman tiedoista.'
              : 'No logged fill-ups yet — tap "Log fill" above or "Log fill-up" on any station.'}
          </p>
        )
      )}
    </section>
  );
};
