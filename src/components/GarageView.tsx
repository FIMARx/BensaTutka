import React, { useEffect, useState } from 'react';
import { Check, Cloud, CloudRain, CloudSnow, Pencil, Plus, Snowflake, Sun, Trash2 } from 'lucide-react';
import {
  FUEL_LABELS,
  fuelShortLabel,
  type CarProfile,
  type EvChargeType,
  type FillUpLog,
  type FuelType,
} from '../types/fuel';
import { getEffectiveConsumption } from '../engine/fuelMath';
import { CAR_LIMITS, carTitle } from '../engine/garageForms';
import { describeDrivingWeather, type LiveWeather } from '../engine/weather';
import { useSecondTap } from '../hooks/useSecondTap';
import { formatDecimal, formatEur, type Language } from '../i18n/translations';
import { CarBrandBadge } from './CarBrandBadge';
import { CarDialog, type CarDetails } from './CarDialog';
import { FillUpSection } from './FillUpSection';
import { ToggleSwitch } from './ToggleSwitch';

interface GarageViewProps {
  cars: CarProfile[];
  activeCarId: string;
  /** What the active car's fuel usually costs; 0 when nobody has reported a price for it */
  usualPrice: number;
  /** Whether the time spent driving counts when stations are compared */
  countsTime: boolean;
  onToggleCountsTime?: () => void;
  isSignedIn: boolean;
  fillUpLogs: FillUpLog[];
  userLocation?: { lat: number; lng: number };
  lang: Language;
  onSelectCar: (id: string) => void;
  onUpdateCar: (car: CarProfile) => void;
  onAddCar: (car: CarProfile) => void;
  onDeleteCar: (id: string) => void;
  onAddFillUpLog: (entry: Omit<FillUpLog, 'id' | 'loggedAt'>) => void;
  onDeleteFillUpLog: (id: string) => Promise<void>;
}

export const GarageView: React.FC<GarageViewProps> = ({
  cars,
  activeCarId,
  usualPrice,
  countsTime,
  onToggleCountsTime,
  isSignedIn,
  fillUpLogs,
  userLocation,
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
  const [tappedId, setTappedId] = useSecondTap();
  /** Id of the car being edited, 'new' for one being added */
  const [dialogFor, setDialogFor] = useState<string | null>(null);
  const [liveWeather, setLiveWeather] = useState<LiveWeather | null>(null);
  const editedCar = cars.find((c) => c.id === dialogFor) ?? null;

  useEffect(() => {
    let active = true;
    const lat = userLocation?.lat ?? 60.2;
    const lng = userLocation?.lng ?? 24.9;
    fetch(`/api/weather?lat=${lat.toFixed(1)}&lng=${lng.toFixed(1)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: (LiveWeather & { ok?: boolean }) | null) => {
        if (active && data?.ok && typeof data.temp === 'number') {
          setLiveWeather({ temp: data.temp, code: data.code, wind: data.wind, isDay: data.isDay });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userLocation?.lat, userLocation?.lng]);

  const weatherSummary = describeDrivingWeather(liveWeather, lang);

  const handleSave = (details: CarDetails) => {
    if (editedCar) onUpdateCar({ ...editedCar, ...details });
    else onAddCar({ ...details, id: `car-${Date.now()}`, hourlyTimeValueEur: 12, winterMode: false });
  };

  // Live Car Telemetry & Break-Even Economics
  const isEv = activeCar.fuelType === 'EV';
  const unit = isEv ? 'kWh' : 'L';
  const hasPrice = usualPrice > 0;
  const effectiveCons = getEffectiveConsumption(activeCar);
  const estFillCostEur = activeCar.typicalFillLiters * usualPrice;
  const fullRangeKm = Math.round((activeCar.tankLiters / effectiveCons) * 100);
  const fillRangeKm = Math.round((activeCar.typicalFillLiters / effectiveCons) * 100);
  const isFullTankFill = activeCar.typicalFillLiters >= activeCar.tankLiters;
  const costPer100KmEur = effectiveCons * usualPrice;

  // 10 km round-trip detour break-even math
  const detour10FuelEur = (10 / 100) * effectiveCons * usualPrice;
  const detour10TimeEur = countsTime ? (10 / 54) * activeCar.hourlyTimeValueEur : 0;
  const detour10TotalEur = detour10FuelEur + detour10TimeEur;
  const breakEvenCentsPerLiter = (detour10TotalEur / activeCar.typicalFillLiters) * 100;

  const halfFillLiters = Math.max(CAR_LIMITS.fill, Math.round(activeCar.tankLiters * 0.5));
  const threeQuarterLiters = Math.max(CAR_LIMITS.fill, Math.round(activeCar.tankLiters * (isEv ? 0.6 : 0.75)));
  const fillPresets = isEv
    ? [
        { label: '20→80%', liters: threeQuarterLiters },
        { label: '½', liters: halfFillLiters },
        { label: '100%', liters: activeCar.tankLiters },
      ]
    : [
        { label: '½', liters: halfFillLiters },
        { label: '¾', liters: threeQuarterLiters },
        { label: fi ? 'Täysi' : 'Full', liters: activeCar.tankLiters },
      ];

  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {/* Live Driving Weather & Smart Winter Mode Hint */}
      {weatherSummary && (
        <section className="px-4 py-3 bg-[var(--bg-elevated)] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 text-[var(--accent-text)] shrink-0" aria-hidden="true">
              {weatherSummary.kind === 'snow' ? (
                <CloudSnow className="w-5 h-5" />
              ) : weatherSummary.kind === 'rain' || weatherSummary.kind === 'storm' ? (
                <CloudRain className="w-5 h-5" />
              ) : weatherSummary.kind === 'clear' ? (
                <Sun className="w-5 h-5" />
              ) : (
                <Cloud className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <span className="font-telemetry">
                  {weatherSummary.temp > 0 ? `+${weatherSummary.temp}` : weatherSummary.temp} °C
                </span>
                <span>· {weatherSummary.label}</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-snug">
                {weatherSummary.tip}
              </p>
            </div>
          </div>

          {weatherSummary.suggestWinter && !activeCar.winterMode && (
            <button
              type="button"
              onClick={() => onUpdateCar({ ...activeCar, winterMode: true })}
              className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--accent-primary-soft)] border border-[var(--accent-primary)] text-[var(--accent-text)] shrink-0 cursor-pointer"
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>{fi ? 'Talvi +12 %' : 'Winter +12%'}</span>
            </button>
          )}
          {weatherSummary.suggestSummer && activeCar.winterMode && (
            <button
              type="button"
              onClick={() => onUpdateCar({ ...activeCar, winterMode: false })}
              className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-xl text-xs font-bold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] shrink-0 cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>{fi ? 'Kesäkeli' : 'Summer'}</span>
            </button>
          )}
        </section>
      )}

      {/* Header + Vehicles List */}
      <section className="pt-4">
        <div className="px-4 pb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight">
              {fi ? 'Oma autotalli' : 'My garage'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {fi
                ? 'Asettaa käyttövoiman ja todellisen kiertotiekulutuksen.'
                : 'Sets your fuel or EV type and real detour energy use.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDialogFor('new')}
            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg text-xs font-bold bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-fg)] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{fi ? 'Lisää auto' : 'Add car'}</span>
          </button>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
          {cars.map((car) => {
            const isActive = car.id === activeCar.id;
            const title = carTitle(car, lang);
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
                    setTappedId(null);
                    onSelectCar(car.id);
                  }}
                  className="flex-1 flex items-center gap-3 text-left cursor-pointer min-w-0"
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isActive
                        ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--on-accent)]'
                        : 'border-[var(--border-strong)]'
                    }`}
                  >
                    {isActive && <Check className="w-3 h-3" />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold truncate">{title}</span>
                      {car.winterMode && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[12px] font-semibold text-[var(--signal-sky)] shrink-0">
                          <Snowflake className="w-2.5 h-2.5" />
                          <span>{fi ? 'Talvi' : 'Winter'}</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] font-telemetry truncate">
                      {fuelShortLabel(car.fuelType, lang)}
                      {car.fuelType === 'EV' ? ` (${car.evChargeType ?? 'DC'})` : ''} ·{' '}
                      {formatDecimal(carCons, 1, lang)}{' '}
                      {car.fuelType === 'EV' ? 'kWh/100 km' : 'L/100 km'} ·{' '}
                      {car.typicalFillLiters} {car.fuelType === 'EV' ? 'kWh' : 'L'}{' '}
                      {car.fuelType === 'EV'
                        ? fi
                          ? 'lataus'
                          : 'charge'
                        : fi
                        ? 'tankkaus'
                        : 'fill'}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <CarBrandBadge make={car.make} size="sm" />
                  <button
                    type="button"
                    onClick={() => setDialogFor(car.id)}
                    aria-label={`${fi ? 'Muokkaa' : 'Edit'}: ${title}`}
                    title={fi ? 'Muokkaa autoa' : 'Edit car'}
                    className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {cars.length > 1 &&
                    (tappedId === car.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTappedId(null);
                          onDeleteCar(car.id);
                        }}
                        className="px-2.5 h-7 rounded-lg text-[12px] font-bold bg-[var(--signal-danger-bg)] text-[var(--signal-danger)] border border-[var(--signal-danger-border)] cursor-pointer whitespace-nowrap"
                      >
                        {fi ? 'Poista?' : 'Remove?'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTappedId(car.id)}
                        aria-label={`${fi ? 'Poista' : 'Remove'}: ${title}`}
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
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            {isEv
              ? fi
                ? 'Käyttövoima ja kulutus'
                : 'Energy & calibration'
              : fi
              ? 'Polttoaine ja kulutus'
              : 'Fuel & calibration'}
          </h3>

          {/* 1-Tap Editable Fuel Grade */}
          <div
            role="group"
            aria-label={fi ? 'Käyttövoima' : 'Fuel or EV type'}
            className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
          >
            {(Object.keys(FUEL_LABELS) as FuelType[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={activeCar.fuelType === f}
                onClick={() => onUpdateCar({ ...activeCar, fuelType: f })}
                className={`h-8 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  activeCar.fuelType === f
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {fuelShortLabel(f, lang)}
              </button>
            ))}
          </div>

          {isEv && (
            <div className="pt-1 space-y-1.5">
              <div className="text-xs text-[var(--text-secondary)]">
                {fi ? 'Oletuslataus kartalla' : 'Default map charging'}
              </div>
              <div
                role="group"
                aria-label={fi ? 'Oletuslataus kartalla' : 'Default map charging'}
                className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
              >
                {(
                  [
                    { id: 'DC', label: fi ? 'DC-pikalataus' : 'DC fast' },
                    { id: 'AC', label: fi ? 'AC-lataus' : 'AC charging' },
                  ] as Array<{ id: EvChargeType; label: string }>
                ).map((opt) => {
                  const selected = (activeCar.evChargeType ?? 'DC') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onUpdateCar({ ...activeCar, evChargeType: opt.id })}
                      className={`h-8 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-[var(--shadow-sm)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Typical fill-up / charge with 1-tap presets */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label htmlFor="car-fill" className="text-[var(--text-secondary)]">
              {isEv
                ? fi
                  ? 'Tyypillinen lataus'
                  : 'Typical charge'
                : fi
                ? 'Tyypillinen tankkaus'
                : 'Typical fill-up'}
            </label>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex gap-1">
                {fillPresets.map((preset) => {
                  const selected = activeCar.typicalFillLiters === preset.liters;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onUpdateCar({ ...activeCar, typicalFillLiters: preset.liters })}
                      className={`px-2 h-6 rounded-md text-[12px] font-semibold border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] border-[var(--accent-primary)]/50'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <span className="font-telemetry font-bold whitespace-nowrap">
                {activeCar.typicalFillLiters} / {activeCar.tankLiters} {unit}
              </span>
            </div>
          </div>
          <input
            id="car-fill"
            type="range"
            min={CAR_LIMITS.fill}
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
            <div className="flex items-center gap-1.5 font-telemetry font-bold whitespace-nowrap">
              {activeCar.winterMode ? (
                <>
                  <span className="text-[var(--text-muted)] font-semibold">
                    {formatDecimal(activeCar.consumptionPer100km, 1, lang)} →
                  </span>
                  <span>
                    {formatDecimal(effectiveCons, 1, lang)} {unit}/100 km
                  </span>
                  <span className="text-[12px] font-semibold text-[var(--signal-sky)]">
                    {fi ? '(+12 %)' : '(+12%)'}
                  </span>
                </>
              ) : (
                <span>
                  {formatDecimal(effectiveCons, 1, lang)} {unit}/100 km
                </span>
              )}
            </div>
          </div>

          <input
            id="car-cons"
            type="range"
            min={CAR_LIMITS.consumption[0]}
            max={CAR_LIMITS.consumption[1]}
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
                  ? 'bg-[var(--bg-surface)] text-[var(--signal-sky)] shadow-[var(--shadow-sm)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>{fi ? 'Talvi (+12 %)' : 'Winter (+12%)'}</span>
            </button>
          </div>
        </div>

        {/* Driving time value with direct ON/OFF switch */}
        <div className="rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] px-3 py-2.5 space-y-2">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {fi ? 'Huomioi ajoajan arvo' : 'Count driving time'}
                </span>
                {countsTime && (
                  <span className="font-telemetry text-xs font-bold text-[var(--accent-text)]">
                    {fi ? `${activeCar.hourlyTimeValueEur} €/h` : `€${activeCar.hourlyTimeValueEur}/h`}
                  </span>
                )}
              </div>
              <div className="text-[12px] text-[var(--text-muted)]">
                {countsTime
                  ? fi
                    ? 'Lisää kiertotien ajoajan hinnan asemien vertailuun'
                    : 'Adds your detour driving time cost when ranking stations'
                  : isEv
                  ? fi
                    ? 'Pois päältä — vertaillaan vain latauksen ja ajon euroja'
                    : 'Off — compares only charging cost + detour energy'
                  : fi
                  ? 'Pois päältä — vertaillaan vain tankkauksen ja ajon euroja'
                  : 'Off — compares only fuel bill + detour fuel burn'}
              </div>
            </div>
            {onToggleCountsTime && (
              <ToggleSwitch checked={countsTime} onChange={() => onToggleCountsTime()} />
            )}
          </label>

          {countsTime && (
            <div className="pt-0.5">
              <input
                id="car-time"
                aria-label={fi ? 'Ajoajan arvo (€/h)' : 'Driving time value (€/h)'}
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
            </div>
          )}
        </div>
      </section>

      {/* Live Car Telemetry & Detour Break-Even Readout */}
      <section className="px-4 py-4 space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            {fi ? 'Ajolaskuri nyt' : 'Live car economics'}
          </h3>
          <span className="text-[12px] font-telemetry text-[var(--text-muted)]">
            {fuelShortLabel(activeCar.fuelType, lang)}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[12px] text-[var(--text-muted)]">
              {isEv ? (fi ? 'Lataus nyt' : 'Charge now') : fi ? 'Tankkaus nyt' : 'Fill-up now'}
            </div>
            <div className="font-telemetry text-[15px] font-extrabold text-[var(--text-primary)] mt-0.5">
              {hasPrice ? `~${formatEur(estFillCostEur, lang)}` : '—'}
            </div>
            <div className="text-[12px] font-telemetry text-[var(--text-muted)] mt-0.5">
              {activeCar.typicalFillLiters} {unit}
            </div>
          </div>

          <div className="px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[12px] text-[var(--text-muted)]">
              {fi ? 'Toimintamatka' : isEv ? 'Battery range' : 'Tank range'}
            </div>
            <div className="font-telemetry text-[15px] font-extrabold text-[var(--text-primary)] mt-0.5">
              ~{fullRangeKm} km
            </div>
            <div className="text-[12px] font-telemetry text-[var(--text-muted)] mt-0.5 truncate">
              {isFullTankFill
                ? fi
                  ? `Täysi (${activeCar.tankLiters} ${unit})`
                  : `Full (${activeCar.tankLiters} ${unit})`
                : `${fillRangeKm} km / ${activeCar.typicalFillLiters} ${unit}`}
            </div>
          </div>

          <div className="px-2.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            <div className="text-[12px] text-[var(--text-muted)]">
              {fi ? 'Kulu / 100 km' : 'Cost / 100 km'}
            </div>
            <div className="font-telemetry text-[15px] font-extrabold text-[var(--text-primary)] mt-0.5">
              {hasPrice ? formatEur(costPer100KmEur, lang) : '—'}
            </div>
            <div className="text-[12px] font-telemetry text-[var(--text-muted)] mt-0.5">
              {formatDecimal(effectiveCons, 1, lang)} {unit}/100
            </div>
          </div>
        </div>

        <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] leading-relaxed">
          {!hasPrice ? (
            fi ? (
              'Ilmoita lähiaseman hinta, niin näet 10 km:n kiertotien kannattavuusrajan.'
            ) : (
              'Report a nearby price to calculate your exact 10 km round-trip detour break-even.'
            )
          ) : fi ? (
            <>
              10 km kiertotie maksaa{' '}
              <strong className="font-telemetry text-[var(--text-primary)]">
                {formatEur(detour10TotalEur, lang)}
              </strong>{' '}
              ({detour10TimeEur > 0 ? (isEv ? 'energia + aika' : 'polttoaine + aika') : isEv ? 'energia' : 'polttoaine'}) —{' '}
              {isEv ? 'latausaseman' : 'aseman'} on oltava vähintään{' '}
              <strong className="font-telemetry text-[var(--accent-text)]">
                {formatDecimal(breakEvenCentsPerLiter, 1, lang)} snt/{unit} halvempi
              </strong>{' '}
              kannattaakseen.
            </>
          ) : (
            <>
              A 10 km round-trip detour costs{' '}
              <strong className="font-telemetry text-[var(--text-primary)]">
                {formatEur(detour10TotalEur, lang)}
              </strong>{' '}
              ({detour10TimeEur > 0 ? (isEv ? 'energy + time' : 'fuel + time') : isEv ? 'energy' : 'fuel burn'}) — a{' '}
              {isEv ? 'charger' : 'pump'} needs to be at least{' '}
              <strong className="font-telemetry text-[var(--accent-text)]">
                {formatDecimal(breakEvenCentsPerLiter, 1, lang)} c/{unit} cheaper
              </strong>{' '}
              to beat {isEv ? 'charging' : 'filling'} nearby.
            </>
          )}
        </div>
      </section>

      <FillUpSection
        car={activeCar}
        logs={fillUpLogs}
        hasManyCars={cars.length > 1}
        usualPrice={usualPrice}
        isSignedIn={isSignedIn}
        lang={lang}
        onAdd={onAddFillUpLog}
        onDelete={onDeleteFillUpLog}
        onChangeConsumption={(litersPer100km) =>
          onUpdateCar({ ...activeCar, consumptionPer100km: litersPer100km })
        }
      />

      {dialogFor && (
        <CarDialog car={editedCar} lang={lang} onSave={handleSave} onClose={() => setDialogFor(null)} />
      )}
    </div>
  );
};
