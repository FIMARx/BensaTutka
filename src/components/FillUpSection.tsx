import React, { useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { baseConsumption, lastOdometer, measureConsumption } from '../engine/consumption';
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
  const [stationName, setStationName] = useState('');
  const [form, setForm] = useState({
    liters: String(car.typicalFillLiters),
    price: usualPrice > 0 ? formatPriceNum(usualPrice, lang) : '',
    odometer: '',
  });
  const [problem, setProblem] = useState<FillUpProblem | null>(null);
  const wrongField = problem === 'odometer-too-low' ? 'odometer' : problem;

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
    { key: 'liters', label: fi ? 'Litrat (L)' : 'Liters (L)', placeholder: '' },
    { key: 'price', label: '€/L', placeholder: fi ? 'esim. 2,049' : 'e.g. 2.049' },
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
        placeholder={fi ? 'Aseman nimi (esim. St1 Kruununhaka)' : 'Station name (e.g. St1 Kruununhaka)'}
        maxLength={60}
        value={stationName}
        onChange={(e) => setStationName(e.target.value)}
        className="w-full px-3 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs"
      />
      <div className="grid grid-cols-3 gap-2">
        {fields.map(({ key, label, placeholder }) => (
          <div key={key}>
            <label htmlFor={`fill-${key}`} className="block text-[11px] text-[var(--text-muted)] mb-1">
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
      {problem ? (
        <p id="fill-problem" role="alert" className="text-[11.5px] text-[var(--signal-danger)]">
          {describeFillUpProblem(problem, lastOdometerKm, lang)}
        </p>
      ) : (
        <p className="text-[11px] text-[var(--text-muted)] leading-snug">
          {fi
            ? 'Kulutus lasketaan mittarilukemien väliltä. Tankkaa täyteen, kun kirjaat lukeman.'
            : 'Consumption is measured between odometer readings. Fill the tank full when you enter one.'}
        </p>
      )}
      <button
        type="submit"
        className="w-full h-9 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
      >
        {fi ? 'Tallenna tankkaus' : 'Save fill-up'}
        {isSignedIn && ' (+15 XP)'}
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
  const [isAdding, setIsAdding] = useState(false);
  const [showsAll, setShowsAll] = useState(false);
  const [tappedId, setTappedId] = useSecondTap();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const carLogs = logs.filter((log) => log.carId === car.id);
  const shownLogs = showsAll ? carLogs : carLogs.slice(0, SHOWN_AT_FIRST);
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
            {fi ? 'Tankkausloki & säästöt' : 'Fill-up log & savings'}
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">
            {fi
              ? `Kirjaa tankkaukset${isSignedIn ? ' (+15 XP)' : ''} ja mittaa todellinen kulutus`
              : `Log fills${isSignedIn ? ' (+15 XP)' : ''} and track real fuel economy`}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={isAdding}
          onClick={() => setIsAdding((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] cursor-pointer shrink-0"
        >
          {!isAdding && <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
          <span>{isAdding ? (fi ? 'Sulje' : 'Close') : fi ? 'Kirjaa' : 'Log fill'}</span>
        </button>
      </div>

      <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-0.5">
        <div className="pr-3">
          <div className="text-[11px] text-[var(--text-muted)]">
            {hasManyCars ? (fi ? 'Säästö, kaikki autot' : 'Saved, all cars') : fi ? 'Säästetty yht.' : 'Total saved'}
          </div>
          <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5">
            {formatEur(totalSaved, lang)}
          </div>
        </div>
        <div className="px-3">
          <div className="text-[11px] text-[var(--text-muted)]">{fi ? '30 pv kulut' : '30d spend'}</div>
          <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
            {formatEur(monthlySpend, lang)}
          </div>
        </div>
        <div className="pl-3">
          <div className="text-[11px] text-[var(--text-muted)]">{fi ? 'Mitattu kulutus' : 'Measured'}</div>
          <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
            {measured !== null ? `${formatDecimal(measured, 1, lang)} L/100` : '—'}
          </div>
        </div>
      </div>

      {isOff && (
        <button
          type="button"
          onClick={() => onChangeConsumption(baseConsumption(measured, Boolean(car.winterMode)))}
          className="w-full px-3 py-2 rounded-lg bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/35 text-xs font-semibold text-[var(--accent-primary)] hover:brightness-110 transition cursor-pointer text-left"
        >
          {fi
            ? `Ota mitattu kulutus käyttöön: ${carTitle(car, lang)}, ${formatDecimal(measured, 1, lang)} L/100 km →`
            : `Use the measured consumption for ${carTitle(car, lang)}: ${formatDecimal(measured, 1, lang)} L/100 km →`}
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
                <div className="text-[11px] text-[var(--text-muted)] font-telemetry">
                  {formatDecimal(log.liters, 1, lang)} L × {formatPriceNum(log.pricePerLiter, lang)} €
                  {log.odometerKm ? ` · ${log.odometerKm.toLocaleString(fi ? 'fi-FI' : 'en-US')} km` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className="font-telemetry font-bold text-[var(--text-primary)]">
                    {formatEur(log.totalEur, lang)}
                  </div>
                  {log.savedVsMedianEur > 0.05 && (
                    <div className="font-telemetry text-[11px] font-bold text-[var(--signal-best)]">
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
                      : `Delete fill-up: ${log.stationName}`
                  }
                  className={`inline-flex items-center justify-center h-7 rounded-lg cursor-pointer ${
                    tappedId === log.id
                      ? 'px-2.5 text-[11px] font-bold bg-[var(--signal-danger-bg)] text-[var(--signal-danger)] border border-[var(--signal-danger-border)]'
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
              className="w-full px-3 py-2 text-[11px] font-semibold text-[var(--accent-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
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
          <p className="text-[11px] text-[var(--text-muted)]">
            {fi
              ? 'Ei kirjattuja tankkauksia vielä — napauta "Kirjaa" tai "Tankkasin" aseman tiedoista.'
              : 'No logged fill-ups yet — tap "Log fill" above or "Log fill-up" on any station.'}
          </p>
        )
      )}
    </section>
  );
};
