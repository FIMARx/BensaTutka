import type { Language } from '../i18n/translations';
import type { CarProfile, FuelType } from '../types/fuel';

/** A number typed with a decimal comma or point. Spaces between thousands are allowed. */
function readNumber(text: string): number | null {
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d*)?$/.test(normalized) ? Number(normalized) : null;
}

const within = (value: number | null, least: number, most: number): value is number =>
  value !== null && value >= least && value <= most;

export interface FillUpForm {
  liters: string;
  price: string;
  odometer: string;
}

export type FillUpProblem = 'liters' | 'price' | 'odometer' | 'odometer-too-low';

export type FillUpReading =
  | { ok: true; liters: number; pricePerLiter: number; odometerKm: number | undefined }
  | { ok: false; problem: FillUpProblem };

export function readFillUpForm(form: FillUpForm, lastOdometerKm: number | null): FillUpReading {
  const liters = readNumber(form.liters);
  if (!within(liters, 1, 200)) return { ok: false, problem: 'liters' };
  const price = readNumber(form.price);
  if (!within(price, 0.05, 4.5)) return { ok: false, problem: 'price' };
  const reading = { ok: true as const, liters, pricePerLiter: Number(price.toFixed(3)) };
  if (!form.odometer.trim()) return { ...reading, odometerKm: undefined };

  const km = readNumber(form.odometer);
  if (!within(km, 1, 2_000_000)) return { ok: false, problem: 'odometer' };
  const odometerKm = Math.round(km);
  if (lastOdometerKm !== null && odometerKm < lastOdometerKm) {
    return { ok: false, problem: 'odometer-too-low' };
  }
  return { ...reading, odometerKm };
}

export function describeFillUpProblem(
  problem: FillUpProblem,
  lastOdometerKm: number | null,
  lang: Language,
  fuelType?: FuelType
): string {
  const fi = lang === 'fi';
  const ev = fuelType === 'EV';
  switch (problem) {
    case 'liters':
      return ev
        ? fi
          ? 'Energian pitää olla 1–200 kWh.'
          : 'Energy must be between 1 and 200 kWh.'
        : fi
        ? 'Litrojen pitää olla 1–200.'
        : 'Liters must be between 1 and 200.';
    case 'price':
      return ev
        ? fi
          ? 'Kirjoita kWh-hinta euroina, esimerkiksi 0,350.'
          : 'Enter the price per kWh in euros, for example 0.350.'
        : fi
        ? 'Kirjoita litrahinta euroina, esimerkiksi 2,049.'
        : 'Enter the price per liter in euros, for example 2.049.';
    case 'odometer':
      return fi
        ? 'Kirjoita mittarilukema kilometreinä tai jätä kenttä tyhjäksi.'
        : 'Enter the odometer reading in kilometers, or leave the field empty.';
    case 'odometer-too-low': {
      const last = (lastOdometerKm ?? 0).toLocaleString(fi ? 'fi-FI' : 'en-US');
      return fi
        ? `Lukema on pienempi kuin edellinen (${last} km).`
        : `The reading is lower than the previous one (${last} km).`;
    }
  }
}

export const CAR_LIMITS = { consumption: [2, 30], tank: [20, 140], fill: 10 } as const;

export interface CarForm {
  make: string;
  model: string;
  consumption: string;
  tank: string;
  fill: string;
}

export type CarProblem = 'name' | 'consumption' | 'tank' | 'fill';

export type CarReading =
  | ({ ok: true } & Pick<
      CarProfile,
      'make' | 'model' | 'consumptionPer100km' | 'tankLiters' | 'typicalFillLiters'
    >)
  | { ok: false; problem: CarProblem };

export function readCarForm(form: CarForm): CarReading {
  const make = form.make.trim();
  const model = form.model.trim();
  if (!make || !model) return { ok: false, problem: 'name' };
  const consumption = readNumber(form.consumption);
  if (!within(consumption, ...CAR_LIMITS.consumption)) return { ok: false, problem: 'consumption' };
  const tank = readNumber(form.tank);
  if (!within(tank, ...CAR_LIMITS.tank)) return { ok: false, problem: 'tank' };
  const fill = readNumber(form.fill);
  if (!within(fill, CAR_LIMITS.fill, tank)) return { ok: false, problem: 'fill' };
  return {
    ok: true,
    make,
    model,
    consumptionPer100km: consumption,
    tankLiters: Math.round(tank),
    typicalFillLiters: Math.round(fill),
  };
}

export function describeCarProblem(problem: CarProblem, lang: Language, fuelType?: FuelType): string {
  const fi = lang === 'fi';
  const ev = fuelType === 'EV';
  const [leastUse, mostUse] = CAR_LIMITS.consumption;
  const [leastTank, mostTank] = CAR_LIMITS.tank;
  switch (problem) {
    case 'name':
      return fi ? 'Kirjoita auton merkki ja malli.' : 'Enter the make and the model of the car.';
    case 'consumption':
      return ev
        ? fi
          ? `Kulutuksen pitää olla ${leastUse}–${mostUse} kWh/100 km.`
          : `Consumption must be ${leastUse}–${mostUse} kWh/100 km.`
        : fi
        ? `Kulutuksen pitää olla ${leastUse}–${mostUse} L/100 km.`
        : `Consumption must be ${leastUse}–${mostUse} L/100 km.`;
    case 'tank':
      return ev
        ? fi
          ? `Akun koon pitää olla ${leastTank}–${mostTank} kWh.`
          : `The battery size must be ${leastTank}–${mostTank} kWh.`
        : fi
        ? `Tankin koon pitää olla ${leastTank}–${mostTank} L.`
        : `The tank size must be ${leastTank}–${mostTank} L.`;
    case 'fill':
      return ev
        ? fi
          ? `Latauksen pitää olla vähintään ${CAR_LIMITS.fill} kWh ja enintään akun koko.`
          : `The charge must be at least ${CAR_LIMITS.fill} kWh and fit in the battery.`
        : fi
        ? `Tankkauksen pitää olla vähintään ${CAR_LIMITS.fill} L ja enintään tankin koko.`
        : `The fill-up must be at least ${CAR_LIMITS.fill} L and fit in the tank.`;
  }
}

/** The name everybody's first car has until its driver changes it. */
export const UNNAMED_CAR = { make: 'My', model: 'Car' };

export const isUnnamed = (car: CarProfile) =>
  car.make === UNNAMED_CAR.make && car.model === UNNAMED_CAR.model;

export function carTitle(car: CarProfile, lang: Language): string {
  return isUnnamed(car) && lang === 'fi' ? 'Oma auto' : `${car.make} ${car.model}`;
}
