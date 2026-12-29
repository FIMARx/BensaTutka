import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  UNNAMED_CAR,
  describeCarProblem,
  isUnnamed,
  readCarForm,
  type CarForm,
  type CarProblem,
} from '../engine/garageForms';
import { useModalDialog } from '../hooks/useModalDialog';
import type { Language } from '../i18n/translations';
import {
  FUEL_LABELS,
  fuelShortLabel,
  type CarProfile,
  type EvChargeType,
  type FuelType,
} from '../types/fuel';
import { CarBrandBadge } from './CarBrandBadge';

export type CarDetails = Pick<
  CarProfile,
  | 'name'
  | 'make'
  | 'model'
  | 'fuelType'
  | 'evChargeType'
  | 'consumptionPer100km'
  | 'tankLiters'
  | 'typicalFillLiters'
>;

const PRESETS: Array<CarForm & { label: string; fuelType: FuelType }> = [
  { label: 'Corolla Hybrid', make: 'Toyota', model: 'Corolla 1.8 Hybrid', fuelType: '95E10', consumption: '4.6', tank: '43', fill: '36' },
  { label: 'Octavia TDI', make: 'Škoda', model: 'Octavia 2.0 TDI', fuelType: 'diesel', consumption: '5.2', tank: '50', fill: '43' },
  { label: 'Volvo XC60', make: 'Volvo', model: 'XC60 B5 AWD', fuelType: '95E10', consumption: '7.4', tank: '71', fill: '58' },
  { label: 'BMW 3-series', make: 'BMW', model: '330i', fuelType: '98E5', consumption: '8.5', tank: '59', fill: '50' },
  { label: 'VW Transporter', make: 'Volkswagen', model: 'Transporter 2.0 TDI', fuelType: 'diesel', consumption: '8.2', tank: '70', fill: '60' },
  { label: 'Audi S4', make: 'Audi', model: 'S4 Quattro', fuelType: '98E5', consumption: '10.4', tank: '58', fill: '48' },
  { label: 'Tesla Model Y', make: 'Tesla', model: 'Model Y LR', fuelType: 'EV', consumption: '17.5', tank: '75', fill: '50' },
];

const NEW_CAR: CarForm = { make: '', model: '', consumption: '7.5', tank: '55', fill: '45' };

interface CarDialogProps {
  /** The car to change, or null for a new one */
  car: CarProfile | null;
  lang: Language;
  onSave: (details: CarDetails) => void;
  onClose: () => void;
}

/** Open for as long as it is mounted. */
export const CarDialog: React.FC<CarDialogProps> = ({ car, lang, onSave, onClose }) => {
  const fi = lang === 'fi';
  const dialogRef = useModalDialog(true, onClose);
  const canStayUnnamed = car !== null && isUnnamed(car);
  const [fuelType, setFuelType] = useState<FuelType>(car?.fuelType ?? '95E10');
  const [evChargeType, setEvChargeType] = useState<EvChargeType>(car?.evChargeType ?? 'DC');
  const [form, setForm] = useState<CarForm>(() => {
    const decimal = (text: string) => (fi ? text.replace('.', ',') : text);
    if (!car) return { ...NEW_CAR, consumption: decimal(NEW_CAR.consumption) };
    return {
      make: canStayUnnamed ? '' : car.make,
      model: canStayUnnamed ? '' : car.model,
      consumption: decimal(String(car.consumptionPer100km)),
      tank: String(car.tankLiters),
      fill: String(car.typicalFillLiters),
    };
  });
  const [problem, setProblem] = useState<CarProblem | null>(null);

  const isEv = fuelType === 'EV';

  const handleFuelChange = (nextFuel: FuelType) => {
    setFuelType(nextFuel);
    setProblem(null);
    const normCons = form.consumption.replace(',', '.').trim();
    if (nextFuel === 'EV' && fuelType !== 'EV' && normCons === '7.5' && form.tank === '55' && form.fill === '45') {
      setForm({ ...form, consumption: fi ? '18,0' : '18.0', tank: '64', fill: '45' });
    } else if (nextFuel !== 'EV' && fuelType === 'EV' && (normCons === '18.0' || normCons === '18') && form.tank === '64' && form.fill === '45') {
      setForm({ ...form, consumption: fi ? '7,5' : '7.5', tank: '55', fill: '45' });
    }
  };

  const change = (key: keyof CarForm, value: string) => {
    setForm({ ...form, [key]: value });
    setProblem(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const hasNoName = !form.make.trim() && !form.model.trim();
    const read = readCarForm(canStayUnnamed && hasNoName ? { ...form, ...UNNAMED_CAR } : form);
    if (!read.ok) {
      setProblem(read.problem);
      const field = read.problem !== 'name' ? read.problem : form.make.trim() ? 'model' : 'make';
      document.getElementById(`car-form-${field}`)?.focus();
      return;
    }
    const { ok: _, ...details } = read;
    onSave({
      ...details,
      name: `${read.make} ${read.model}`,
      fuelType,
      evChargeType: isEv ? evChargeType : undefined,
    });
    dialogRef.current?.close();
  };

  const field = (key: keyof CarForm, label: string, placeholder?: string) => {
    const isText = key === 'make' || key === 'model';
    const isWrong = isText ? problem === 'name' && !form[key].trim() : problem === key;
    return (
      <div>
        <label
          htmlFor={`car-form-${key}`}
          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
        >
          {label}
        </label>
        <input
          id={`car-form-${key}`}
          type="text"
          inputMode={isText ? 'text' : key === 'consumption' ? 'decimal' : 'numeric'}
          autoComplete="off"
          maxLength={isText ? 40 : 6}
          placeholder={placeholder}
          value={form[key]}
          aria-invalid={isWrong}
          aria-describedby={isWrong ? 'car-form-problem' : undefined}
          onChange={(e) => change(key, e.target.value)}
          className={`w-full px-3 h-11 rounded-lg bg-[var(--bg-elevated)] border ${
            isWrong ? 'border-[var(--signal-danger)]' : 'border-[var(--border-strong)]'
          } ${isText ? 'text-sm' : 'font-telemetry font-bold'}`}
        />
      </div>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="bt-dialog"
      aria-labelledby="car-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <CarBrandBadge make={form.make} size="sm" />
          <h1 id="car-dialog-title" className="text-base font-bold truncate">
            {car ? (fi ? 'Muokkaa autoa' : 'Edit car') : fi ? 'Lisää auto' : 'Add a car'}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label={fi ? 'Sulje lomake' : 'Close car form'}
          className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate className="p-4 space-y-3.5 overflow-y-auto">
        {!car && (
          <div className="space-y-1.5">
            <div className="text-[12px] font-semibold text-[var(--text-muted)]">
              {fi ? 'Suosittuja malleja (pikavalinta)' : 'Popular cars (quick fill)'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map(({ label, fuelType: presetFuel, ...preset }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setForm({
                      ...preset,
                      consumption: fi ? preset.consumption.replace('.', ',') : preset.consumption,
                    });
                    setFuelType(presetFuel);
                    setProblem(null);
                  }}
                  className="px-2.5 h-7 rounded-lg text-[12px] font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          {field('make', fi ? 'Merkki' : 'Make', fi ? 'esim. Škoda' : 'e.g. Audi')}
          {field('model', fi ? 'Malli' : 'Model', fi ? 'esim. Octavia TDI' : 'e.g. S4 B8')}
        </div>

        <fieldset className="border-0 p-0">
          <legend className="text-xs font-medium text-[var(--text-secondary)] mb-1.5">
            {fi ? 'Käyttövoima' : 'Fuel or EV type'}
          </legend>
          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            {(Object.keys(FUEL_LABELS) as FuelType[]).map((f) => (
              <label
                key={f}
                className={`relative flex items-center justify-center h-9 rounded-md text-xs font-semibold cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-[var(--accent-primary)] ${
                  fuelType === f
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <input
                  type="radio"
                  name="carFuelType"
                  value={f}
                  checked={fuelType === f}
                  onChange={() => handleFuelChange(f)}
                  className="visually-hidden"
                />
                <span>{fuelShortLabel(f, lang)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {isEv && (
          <fieldset className="border-0 p-0 space-y-1.5">
            <legend className="text-xs font-medium text-[var(--text-secondary)]">
              {fi ? 'Oletuslataus kartalla' : 'Default map charging'}
            </legend>
            <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              {(
                [
                  { id: 'DC', label: fi ? 'DC-pikalataus' : 'DC fast' },
                  { id: 'AC', label: fi ? 'AC-lataus' : 'AC charging' },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.id}
                  className={`relative flex items-center justify-center h-9 rounded-md text-xs font-semibold cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-[var(--accent-primary)] ${
                    evChargeType === opt.id
                      ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-[var(--shadow-sm)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="carEvChargeType"
                    value={opt.id}
                    checked={evChargeType === opt.id}
                    onChange={() => setEvChargeType(opt.id)}
                    className="visually-hidden"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
            <p className="text-[12px] text-[var(--text-muted)]">
              {fi
                ? 'Kartta ja vertailu näyttävät oletuksena valitun lataustavan hinnan.'
                : 'Map and rankings default to this charging price.'}
            </p>
          </fieldset>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {field('consumption', isEv ? 'kWh/100 km' : 'L/100 km')}
          {field('tank', isEv ? (fi ? 'Akku (kWh)' : 'Battery (kWh)') : fi ? 'Tankki (L)' : 'Tank (L)')}
          {field('fill', isEv ? (fi ? 'Lataus (kWh)' : 'Charge (kWh)') : fi ? 'Tankkaus (L)' : 'Fill (L)')}
        </div>

        {problem && (
          <p id="car-form-problem" role="alert" className="text-xs text-[var(--signal-danger)]">
            {describeCarProblem(problem, lang, fuelType)}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="px-4 h-11 rounded-lg text-sm font-semibold border border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            {fi ? 'Peruuta' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="px-5 h-11 rounded-lg text-sm font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
          >
            {car ? (fi ? 'Tallenna muutokset' : 'Save changes') : fi ? 'Lisää autotalliin' : 'Add to garage'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
