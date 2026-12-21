import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Pencil,
  Plus,
  Snowflake,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  FUEL_LABELS,
  type CarProfile,
  type FillUpLog,
  type FuelType,
} from '../types/fuel';
import { getEffectiveConsumption } from '../engine/fuelMath';
import { formatDecimal, formatEur, formatPriceNum, type Language } from '../i18n/translations';

interface GarageViewProps {
  cars: CarProfile[];
  activeCarId: string;
  localMedianPump: number;
  fillUpLogs: FillUpLog[];
  lang: Language;
  onSelectCar: (id: string) => void;
  onUpdateCar: (car: CarProfile) => void;
  onAddCar: (car: CarProfile) => void;
  onDeleteCar: (id: string) => void;
  onAddFillUpLog: (entry: Omit<FillUpLog, 'id' | 'loggedAt'>) => void;
  onDeleteFillUpLog: (id: string) => void;
}

const FINLAND_CAR_PRESETS: Array<{
  label: string;
  make: string;
  model: string;
  fuelType: FuelType;
  consumption: string;
  tank: string;
  fill: string;
}> = [
  {
    label: 'Corolla Hybrid',
    make: 'Toyota',
    model: 'Corolla 1.8 Hybrid',
    fuelType: '95E10',
    consumption: '4.6',
    tank: '43',
    fill: '36',
  },
  {
    label: 'Octavia TDI',
    make: 'Škoda',
    model: 'Octavia 2.0 TDI',
    fuelType: 'diesel',
    consumption: '5.2',
    tank: '50',
    fill: '43',
  },
  {
    label: 'Volvo XC60',
    make: 'Volvo',
    model: 'XC60 B5 AWD',
    fuelType: '95E10',
    consumption: '7.4',
    tank: '71',
    fill: '58',
  },
  {
    label: 'BMW 3-series',
    make: 'BMW',
    model: '330i',
    fuelType: '98E5',
    consumption: '8.5',
    tank: '59',
    fill: '50',
  },
  {
    label: 'VW Transporter',
    make: 'Volkswagen',
    model: 'Transporter 2.0 TDI',
    fuelType: 'diesel',
    consumption: '8.2',
    tank: '70',
    fill: '60',
  },
  {
    label: 'Audi S4',
    make: 'Audi',
    model: 'S4 Quattro',
    fuelType: '98E5',
    consumption: '10.4',
    tank: '58',
    fill: '48',
  },
];

export const GarageView: React.FC<GarageViewProps> = ({
  cars,
  activeCarId,
  localMedianPump,
  fillUpLogs,
  lang,
  onSelectCar,
  onUpdateCar,
  onAddCar,
  onDeleteCar,
  onAddFillUpLog,
  onDeleteFillUpLog,
}) => {
  const fi = lang === 'fi';
  const activeCar = cars.find((c) => c.id === activeCarId) ?? cars[0];
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [editingCarId, setEditingCarId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showLogForm, setShowLogForm] = useState(false);
  const [logStationName, setLogStationName] = useState('');
  const [logLiters, setLogLiters] = useState('');
  const [logPrice, setLogPrice] = useState('');
  const [logOdometer, setLogOdometer] = useState('');

  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('98E5');
  const [consumption, setConsumption] = useState('7.5');
  const [tankLiters, setTankLiters] = useState('55');
  const [fillLiters, setFillLiters] = useState('45');

  // Auto-clear 2-tap delete confirmation after 3.5s
  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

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
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const openAddDialog = () => {
    setEditingCarId(null);
    setMake('');
    setModel('');
    setFuelType('98E5');
    setConsumption('7.5');
    setTankLiters('55');
    setFillLiters('45');
    dialogRef.current?.showModal();
  };

  const openEditDialog = (car: CarProfile) => {
    setEditingCarId(car.id);
    setMake(car.make);
    setModel(car.model);
    setFuelType(car.fuelType);
    setConsumption(car.consumptionPer100km.toFixed(1));
    setTankLiters(String(car.tankLiters));
    setFillLiters(String(car.typicalFillLiters));
    dialogRef.current?.showModal();
  };

  const applyPreset = (p: (typeof FINLAND_CAR_PRESETS)[number]) => {
    setMake(p.make);
    setModel(p.model);
    setFuelType(p.fuelType);
    setConsumption(p.consumption);
    setTankLiters(p.tank);
    setFillLiters(p.fill);
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!make.trim() || !model.trim()) return;
    const parsedCons = Math.max(
      2,
      Math.min(30, Number.parseFloat(consumption.replace(',', '.')) || 7.5)
    );
    const parsedTank = Math.max(20, Math.min(140, Number.parseInt(tankLiters, 10) || 55));
    const parsedFill = Math.max(10, Math.min(parsedTank, Number.parseInt(fillLiters, 10) || 45));

    if (editingCarId) {
      const existing = cars.find((c) => c.id === editingCarId);
      if (existing) {
        onUpdateCar({
          ...existing,
          name: `${make.trim()} ${model.trim()}`,
          make: make.trim(),
          model: model.trim(),
          fuelType,
          consumptionPer100km: parsedCons,
          tankLiters: parsedTank,
          typicalFillLiters: parsedFill,
        });
      }
    } else {
      const newCar: CarProfile = {
        id: `car-${Date.now()}`,
        name: `${make.trim()} ${model.trim()}`,
        make: make.trim(),
        model: model.trim(),
        fuelType,
        consumptionPer100km: parsedCons,
        tankLiters: parsedTank,
        typicalFillLiters: parsedFill,
        hourlyTimeValueEur: 12,
        winterMode: false,
      };
      onAddCar(newCar);
    }

    dialogRef.current?.close();
  };

  // Live Car Telemetry & Break-Even Economics
  const hasLiveMedian = localMedianPump > 0;
  const effectiveCons = getEffectiveConsumption(activeCar);
  const estFillCostEur = hasLiveMedian ? activeCar.typicalFillLiters * localMedianPump : 0;
  const fullRangeKm = Math.round((activeCar.tankLiters / effectiveCons) * 100);
  const fillRangeKm = Math.round((activeCar.typicalFillLiters / effectiveCons) * 100);
  const costPer100KmEur = hasLiveMedian ? effectiveCons * localMedianPump : 0;

  // 10 km round-trip detour break-even math
  const detour10FuelEur = hasLiveMedian ? (10 / 100) * effectiveCons * localMedianPump : 0;
  const detour10TimeEur = (10 / 54) * activeCar.hourlyTimeValueEur;
  const detour10TotalEur = detour10FuelEur + detour10TimeEur;
  const breakEvenCentsPerLiter = (detour10TotalEur / activeCar.typicalFillLiters) * 100;

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Header + Vehicles List */}
      <section className="pt-4">
        <div className="px-4 pb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight">
              {fi ? 'Oma autotalli' : 'My Garage'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {fi
                ? 'Asettaa polttoaineen ja todellisen kiertotiekulutuksen.'
                : 'Sets octane grade and real detour fuel burn.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openAddDialog}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{fi ? 'Lisää auto' : 'Add car'}</span>
          </button>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
          {cars.map((car) => {
            const isActive = car.id === activeCar.id;
            const isConfirming = confirmDeleteId === car.id;
            const carCons = getEffectiveConsumption(car);
            return (
              <div
                key={car.id}
                className={`flex items-center justify-between gap-2 px-4 py-3 transition-colors ${
                  isActive ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    onSelectCar(car.id);
                  }}
                  className="flex-1 flex items-center gap-3 text-left cursor-pointer min-w-0"
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isActive
                        ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                        : 'border-[var(--border-strong)]'
                    }`}
                  >
                    {isActive && <Check className="w-3 h-3" />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold truncate">
                        {car.make} {car.model}
                      </span>
                      {car.winterMode && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10px] font-semibold text-[#60A5FA] shrink-0">
                          <Snowflake className="w-2.5 h-2.5" />
                          <span>{fi ? 'Talvi' : 'Winter'}</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] font-telemetry truncate">
                      {FUEL_LABELS[car.fuelType].short} · {formatDecimal(carCons, 1, lang)} L/100 km ·{' '}
                      {car.typicalFillLiters} L {fi ? 'tankkaus' : 'fill'}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditDialog(car)}
                    aria-label={`${fi ? 'Muokkaa' : 'Edit'} ${car.make} ${car.model}`}
                    title={fi ? 'Muokkaa autoa' : 'Edit car'}
                    className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {cars.length > 1 &&
                    (isConfirming ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteCar(car.id);
                        }}
                        className="px-2.5 h-7 rounded-lg text-[11px] font-bold bg-[var(--signal-danger-bg)] text-[var(--signal-danger)] border border-[var(--signal-danger-border)] cursor-pointer whitespace-nowrap"
                      >
                        {fi ? 'Poista?' : 'Remove?'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(car.id)}
                        aria-label={`${fi ? 'Poista' : 'Remove'} ${car.make} ${car.model}`}
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--signal-danger)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Car Calibration + Fuel Grade + Season Mode */}
      <section className="px-4 py-4 space-y-4">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold truncate">
              {activeCar.make} {activeCar.model}
            </h3>
            <button
              type="button"
              onClick={() => openEditDialog(activeCar)}
              className="text-[11px] font-semibold text-[var(--accent-primary)] hover:underline cursor-pointer shrink-0"
            >
              {fi ? 'Muokkaa tietoja' : 'Edit specs'}
            </button>
          </div>

          {/* 1-Tap Editable Fuel Grade */}
          <div
            role="group"
            aria-label={fi ? 'Polttoaine' : 'Fuel grade'}
            className="grid grid-cols-4 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
          >
            {(Object.keys(FUEL_LABELS) as FuelType[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={activeCar.fuelType === f}
                onClick={() => onUpdateCar({ ...activeCar, fuelType: f })}
                className={`h-8 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  activeCar.fuelType === f
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {FUEL_LABELS[f].short}
              </button>
            ))}
          </div>
        </div>

        {/* Typical fill-up */}
        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="car-fill" className="text-[var(--text-secondary)]">
              {fi ? 'Tyypillinen tankkaus' : 'Typical fill-up'}
            </label>
            <span className="font-telemetry font-bold">
              {activeCar.typicalFillLiters} L / {activeCar.tankLiters} L
            </span>
          </div>
          <input
            id="car-fill"
            type="range"
            min={15}
            max={activeCar.tankLiters}
            step={1}
            value={activeCar.typicalFillLiters}
            onChange={(e) =>
              onUpdateCar({ ...activeCar, typicalFillLiters: Number(e.target.value) })
            }
            className="bt-slider"
          />
        </div>

        {/* Consumption + Summer / Winter (+12%) Finland Season Toggle */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="car-cons" className="text-[var(--text-secondary)]">
              {fi ? 'Kulutus' : 'Consumption'}
            </label>
            <div className="flex items-center gap-1.5 font-telemetry font-bold">
              <span>{formatDecimal(effectiveCons, 1, lang)} L/100 km</span>
              {activeCar.winterMode && (
                <span className="text-[10.5px] font-semibold text-[#60A5FA]">(+12%)</span>
              )}
            </div>
          </div>

          <input
            id="car-cons"
            type="range"
            min={3.5}
            max={18.0}
            step={0.1}
            value={activeCar.consumptionPer100km}
            onChange={(e) =>
              onUpdateCar({ ...activeCar, consumptionPer100km: Number(e.target.value) })
            }
            className="bt-slider"
          />

          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <button
              type="button"
              aria-pressed={!activeCar.winterMode}
              onClick={() => onUpdateCar({ ...activeCar, winterMode: false })}
              className={`inline-flex items-center justify-center gap-1.5 h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                !activeCar.winterMode
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sun className="w-3.5 h-3.5 text-[var(--signal-warn)]" />
              <span>{fi ? 'Kesäkelit' : 'Summer'}</span>
            </button>
            <button
              type="button"
              aria-pressed={Boolean(activeCar.winterMode)}
              onClick={() => onUpdateCar({ ...activeCar, winterMode: true })}
              className={`inline-flex items-center justify-center gap-1.5 h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeCar.winterMode
                  ? 'bg-[var(--bg-surface)] text-[#60A5FA] shadow-[var(--shadow-sm)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>{fi ? 'Talvi (+12 %)' : 'Winter (+12%)'}</span>
            </button>
          </div>
        </div>

        {/* Driving time value */}
        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="car-time" className="text-[var(--text-secondary)]">
              {fi ? 'Ajoajan arvo' : 'Driving time value'}
            </label>
            <span className="font-telemetry font-bold">
              {activeCar.hourlyTimeValueEur === 0
                ? fi
                  ? '0 €/h (vain bensa)'
                  : '€0/h (fuel only)'
                : fi
                ? `${activeCar.hourlyTimeValueEur} €/h`
                : `€${activeCar.hourlyTimeValueEur}/h`}
            </span>
          </div>
          <input
            id="car-time"
            type="range"
            min={0}
            max={35}
            step={1}
            value={activeCar.hourlyTimeValueEur}
            onChange={(e) =>
              onUpdateCar({ ...activeCar, hourlyTimeValueEur: Number(e.target.value) })
            }
            className="bt-slider"
          />
          <p className="text-[11px] text-[var(--text-muted)] mt-1">
            {fi
              ? 'Aseta 0 €/h, jos haluat vertailla vain polttoaine-euroja + kiertotien kulutusta.'
              : 'Set to €0/h to rank strictly by fuel euros + detour burn.'}
          </p>
        </div>
      </section>

      {/* Live Car Telemetry & Detour Break-Even Readout */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            {fi ? 'Autosi ajolaskuri nyt' : 'Live car economics'}
          </h3>
          <span className="text-[11px] font-telemetry text-[var(--text-muted)]">
            {FUEL_LABELS[activeCar.fuelType].short}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[10.5px] text-[var(--text-muted)]">
              {fi ? 'Tankkaus nyt' : 'Fill-up now'}
            </div>
            <div className="font-telemetry text-[15px] font-extrabold text-[var(--text-primary)] mt-0.5">
              {hasLiveMedian ? `~${formatEur(estFillCostEur, lang)}` : '—'}
            </div>
            <div className="text-[10px] font-telemetry text-[var(--text-muted)] mt-0.5">
              {activeCar.typicalFillLiters} L
            </div>
          </div>

          <div className="px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[10.5px] text-[var(--text-muted)]">
              {fi ? 'Toimintamatka' : 'Tank range'}
            </div>
            <div className="font-telemetry text-[15px] font-extrabold text-[var(--text-primary)] mt-0.5">
              ~{fullRangeKm} km
            </div>
            <div className="text-[10px] font-telemetry text-[var(--text-muted)] mt-0.5">
              {fillRangeKm} km / {activeCar.typicalFillLiters} L
            </div>
          </div>

          <div className="px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[10.5px] text-[var(--text-muted)]">
              {fi ? 'Kulu / 100 km' : 'Cost / 100 km'}
            </div>
            <div className="font-telemetry text-[15px] font-extrabold text-[var(--text-primary)] mt-0.5">
              {hasLiveMedian ? formatEur(costPer100KmEur, lang) : '—'}
            </div>
            <div className="text-[10px] font-telemetry text-[var(--text-muted)] mt-0.5">
              {formatDecimal(effectiveCons, 1, lang)} L/100
            </div>
          </div>
        </div>

        <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] leading-relaxed">
          {!hasLiveMedian ? (
            fi ? (
              'Ilmoita lähiaseman tolppahinta nähdäksesi 10 km kiertotien todellisen kannattavuusrajan.'
            ) : (
              'Report a nearby pump price to calculate your exact 10 km round-trip detour break-even.'
            )
          ) : fi ? (
            <>
              10 km kiertotie maksaa{' '}
              <strong className="font-telemetry text-[var(--text-primary)]">
                {formatEur(detour10TotalEur, lang)}
              </strong>{' '}
              ({activeCar.hourlyTimeValueEur > 0 ? 'polttoaine + aika' : 'polttoaine'}) — aseman
              on oltava vähintään{' '}
              <strong className="font-telemetry text-[var(--accent-primary)]">
                {formatDecimal(breakEvenCentsPerLiter, 1, lang)} snt/L halvempi
              </strong>{' '}
              kannattaakseen.
            </>
          ) : (
            <>
              A 10 km round-trip detour costs{' '}
              <strong className="font-telemetry text-[var(--text-primary)]">
                {formatEur(detour10TotalEur, lang)}
              </strong>{' '}
              ({activeCar.hourlyTimeValueEur > 0 ? 'fuel + time' : 'fuel burn'}) — a pump needs to
              be at least{' '}
              <strong className="font-telemetry text-[var(--accent-primary)]">
                {formatDecimal(breakEvenCentsPerLiter, 1, lang)} c/L cheaper
              </strong>{' '}
              to beat filling nearby.
            </>
          )}
        </div>
      </section>

      {/* Fill-Up Log, Real Consumption Calibration & Total Saved */}
      {(() => {
        const carLogs = fillUpLogs.filter((l) => l.carId === activeCar.id);
        const monthCutoff = Date.now() - 30 * 86_400_000;
        const monthlySpend = carLogs
          .filter((l) => new Date(l.loggedAt).getTime() >= monthCutoff)
          .reduce((s, l) => s + l.totalEur, 0);
        const totalSaved = fillUpLogs.reduce((s, l) => s + Math.max(0, l.savedVsMedianEur), 0);

        const odoLogs = carLogs
          .filter((l) => typeof l.odometerKm === 'number' && l.odometerKm > 0)
          .sort((a, b) => (a.odometerKm ?? 0) - (b.odometerKm ?? 0));

        let measuredL100: number | null = null;
        if (odoLogs.length >= 2) {
          const dist = (odoLogs[odoLogs.length - 1].odometerKm ?? 0) - (odoLogs[0].odometerKm ?? 0);
          const fuelUsed = odoLogs.slice(1).reduce((s, l) => s + l.liters, 0);
          if (dist >= 50 && fuelUsed > 0) {
            measuredL100 = Number(((fuelUsed / dist) * 100).toFixed(1));
          }
        }

        const handleOpenLogForm = () => {
          setLogStationName('');
          setLogLiters(String(activeCar.typicalFillLiters));
          setLogPrice(formatPriceNum(localMedianPump, lang));
          setLogOdometer('');
          setShowLogForm(true);
        };

        const handleSaveLog = (e: React.FormEvent) => {
          e.preventDefault();
          const litersNum = Number.parseFloat(logLiters.replace(',', '.'));
          const priceNum = Number.parseFloat(logPrice.replace(',', '.'));
          const odoNum = Number.parseFloat(logOdometer.replace(',', '.'));
          if (Number.isNaN(litersNum) || litersNum <= 1 || Number.isNaN(priceNum) || priceNum <= 0.5) {
            return;
          }
          const totalEur = Number((litersNum * priceNum).toFixed(2));
          const savedVsMedianEur = Number(
            Math.max(0, (localMedianPump - priceNum) * litersNum).toFixed(2)
          );
          onAddFillUpLog({
            carId: activeCar.id,
            stationName: logStationName.trim() || (fi ? 'Paikallinen asema' : 'Local station'),
            fuelType: activeCar.fuelType,
            liters: Number(litersNum.toFixed(1)),
            pricePerLiter: Number(priceNum.toFixed(3)),
            totalEur,
            savedVsMedianEur,
            odometerKm: !Number.isNaN(odoNum) && odoNum > 0 ? Math.round(odoNum) : undefined,
          });
          setShowLogForm(false);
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
                    ? 'Kirjaa tankkaukset (+15 XP) ja mittaa todellinen kulutus'
                    : 'Log fills (+15 XP) and track real fuel economy'}
                </p>
              </div>
              <button
                type="button"
                onClick={showLogForm ? () => setShowLogForm(false) : handleOpenLogForm}
                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-strong)] cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>{showLogForm ? (fi ? 'Sulje' : 'Close') : fi ? 'Kirjaa' : 'Log fill'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[var(--border-subtle)] pt-0.5">
              <div className="pr-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fi ? 'Säästetty yht.' : 'Total saved'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--signal-best)] mt-0.5">
                  {formatEur(totalSaved, lang)}
                </div>
              </div>
              <div className="px-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fi ? '30 pv kulut' : '30d spend'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
                  {formatEur(monthlySpend, lang)}
                </div>
              </div>
              <div className="pl-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {fi ? 'Mitattu kulutus' : 'Measured'}
                </div>
                <div className="font-telemetry text-sm font-bold text-[var(--text-primary)] mt-0.5">
                  {measuredL100 !== null ? `${formatDecimal(measuredL100, 1, lang)} L` : '—'}
                </div>
              </div>
            </div>

            {measuredL100 !== null && Math.abs(measuredL100 - activeCar.consumptionPer100km) >= 0.2 && (
              <button
                type="button"
                onClick={() => onUpdateCar({ ...activeCar, consumptionPer100km: measuredL100! })}
                className="w-full px-3 py-2 rounded-lg bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)]/35 text-xs font-semibold text-[var(--accent-primary)] hover:brightness-110 transition cursor-pointer text-left"
              >
                {fi
                  ? `Kalibroi ${activeCar.model} mitattuun ${formatDecimal(measuredL100, 1, lang)} L/100 km →`
                  : `Calibrate ${activeCar.model} to measured ${formatDecimal(measuredL100, 1, lang)} L/100 km →`}
              </button>
            )}

            {showLogForm && (
              <form
                onSubmit={handleSaveLog}
                className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2.5"
              >
                <input
                  type="text"
                  placeholder={fi ? 'Aseman nimi (esim. St1 Kruununhaka)' : 'Station name (e.g. St1 Kruununhaka)'}
                  value={logStationName}
                  onChange={(e) => setLogStationName(e.target.value)}
                  className="w-full px-3 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs"
                />
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-[var(--text-muted)] mb-1">
                      {fi ? 'Litrat (L)' : 'Liters (L)'}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={logLiters}
                      onChange={(e) => setLogLiters(e.target.value)}
                      className="w-full px-2.5 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-telemetry text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--text-muted)] mb-1">
                      €/L
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={logPrice}
                      onChange={(e) => setLogPrice(e.target.value)}
                      className="w-full px-2.5 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-telemetry text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[var(--text-muted)] mb-1">
                      {fi ? 'Mittari (km)' : 'Odo (km)'}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder={fi ? 'valinn.' : 'opt.'}
                      value={logOdometer}
                      onChange={(e) => setLogOdometer(e.target.value)}
                      className="w-full px-2.5 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-telemetry text-xs"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full h-9 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer"
                >
                  {fi ? 'Tallenna tankkaus (+15 XP)' : 'Save fill-up (+15 XP)'}
                </button>
              </form>
            )}

            {carLogs.length > 0 ? (
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 overflow-hidden">
                {carLogs.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text-primary)] truncate">
                        {entry.stationName}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-telemetry">
                        {formatDecimal(entry.liters, 1, lang)} L × {formatPriceNum(entry.pricePerLiter, lang)} €
                        {entry.odometerKm ? ` · ${entry.odometerKm.toLocaleString(fi ? 'fi-FI' : 'en-US')} km` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-telemetry font-bold text-[var(--text-primary)]">
                          {formatEur(entry.totalEur, lang)}
                        </div>
                        {entry.savedVsMedianEur > 0.05 && (
                          <div className="font-telemetry text-[10px] font-bold text-[var(--signal-best)]">
                            -{formatEur(entry.savedVsMedianEur, lang)}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteFillUpLog(entry.id)}
                        aria-label={fi ? 'Poista merkintä' : 'Delete fill-up'}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--signal-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              !showLogForm && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {fi
                    ? 'Ei kirjattuja tankkauksia vielä — napauta "Kirjaa" tai "Tankkasin" aseman tiedoista.'
                    : 'No logged fill-ups yet — tap "Log fill" above or "Log fill-up" on any station.'}
                </p>
              )
            )}
          </section>
        );
      })()}

      {/* Native <dialog> Add / Edit Vehicle Modal */}
      <dialog
        ref={dialogRef}
        className="bt-dialog"
        aria-labelledby="add-car-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--border-subtle)]">
          <h1 id="add-car-title" className="text-base font-bold">
            {editingCarId
              ? fi
                ? 'Muokkaa autoa'
                : 'Edit Vehicle'
              : fi
              ? 'Lisää auto'
              : 'Add Vehicle'}
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={fi ? 'Sulje lomake' : 'Close vehicle dialog'}
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSaveSubmit} className="p-4 space-y-3.5 overflow-y-auto">
          {/* 1-Tap Popular Finnish Car Presets (in Add mode) */}
          {!editingCarId && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                {fi ? 'Suositut mallit Suomessa (pikavalinta)' : 'Quick Finnish presets'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FINLAND_CAR_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="px-2.5 h-7 rounded-lg text-[11px] font-semibold bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="car-make"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                {fi ? 'Merkki' : 'Make'} <span aria-hidden="true">*</span>
              </label>
              <input
                id="car-make"
                name="make"
                type="text"
                required
                autoFocus
                placeholder={fi ? 'esim. Škoda' : 'e.g. Audi'}
                value={make}
                onChange={(e) => setMake(e.target.value)}
                className="w-full px-3 h-11 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="car-model"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                {fi ? 'Malli' : 'Model'} <span aria-hidden="true">*</span>
              </label>
              <input
                id="car-model"
                name="model"
                type="text"
                required
                placeholder={fi ? 'esim. Octavia TDI' : 'e.g. S4 B8'}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-3 h-11 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-sm"
              />
            </div>
          </div>

          <fieldset className="border-0 p-0 m-0">
            <legend className="text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              {fi ? 'Polttoaine' : 'Fuel grade'}
            </legend>
            <div className="grid grid-cols-4 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              {(Object.keys(FUEL_LABELS) as FuelType[]).map((f) => (
                <label
                  key={f}
                  className={`flex items-center justify-center h-9 rounded-md text-xs font-semibold cursor-pointer ${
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
                    onChange={() => setFuelType(f)}
                    className="visually-hidden"
                  />
                  <span>{FUEL_LABELS[f].short}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label
                htmlFor="car-cons-input"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                L/100 km
              </label>
              <input
                id="car-cons-input"
                type="text"
                inputMode="decimal"
                value={consumption}
                onChange={(e) => setConsumption(e.target.value)}
                className="w-full px-3 h-11 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] font-telemetry font-bold"
              />
            </div>
            <div>
              <label
                htmlFor="car-tank-input"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                {fi ? 'Tankki (L)' : 'Tank (L)'}
              </label>
              <input
                id="car-tank-input"
                type="number"
                min={20}
                max={140}
                value={tankLiters}
                onChange={(e) => setTankLiters(e.target.value)}
                className="w-full px-3 h-11 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] font-telemetry font-bold"
              />
            </div>
            <div>
              <label
                htmlFor="car-fill-input"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                {fi ? 'Tankkaus (L)' : 'Fill (L)'}
              </label>
              <input
                id="car-fill-input"
                type="number"
                min={10}
                max={140}
                value={fillLiters}
                onChange={(e) => setFillLiters(e.target.value)}
                className="w-full px-3 h-11 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] font-telemetry font-bold"
              />
            </div>
          </div>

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
              {editingCarId
                ? fi
                  ? 'Tallenna muutokset'
                  : 'Save changes'
                : fi
                ? 'Lisää autotalliin'
                : 'Add to garage'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
};
