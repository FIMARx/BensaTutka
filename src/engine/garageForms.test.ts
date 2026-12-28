import { describe, expect, it } from 'vitest';
import { DEFAULT_CARS } from '../data/finlandStations';
import { carTitle, describeCarProblem, describeFillUpProblem, readCarForm, readFillUpForm } from './garageForms';

describe('readFillUpForm', () => {
  const read = (liters: string, price: string, odometer = '', last: number | null = null) =>
    readFillUpForm({ liters, price, odometer }, last);

  it('reads decimal commas and an odometer with spaces', () => {
    expect(read('42,37', '2,049', '125 300', 124_800)).toEqual({
      ok: true,
      liters: 42.37,
      pricePerLiter: 2.049,
      odometerKm: 125_300,
    });
  });

  it('does not need the odometer', () => {
    expect(read('42', '2.049')).toEqual({ ok: true, liters: 42, pricePerLiter: 2.049, odometerKm: undefined });
  });

  it('names what is wrong instead of saving something else', () => {
    expect(read('', '2.049')).toEqual({ ok: false, problem: 'liters' });
    expect(read('abc', '2.049')).toEqual({ ok: false, problem: 'liters' });
    expect(read('450', '2.049')).toEqual({ ok: false, problem: 'liters' });
    expect(read('42', '')).toEqual({ ok: false, problem: 'price' });
    expect(read('42', '0.000')).toEqual({ ok: false, problem: 'price' });
    expect(read('42', '91.7')).toEqual({ ok: false, problem: 'price' });
    expect(read('42', '2.049', '12k')).toEqual({ ok: false, problem: 'odometer' });
  });

  it('accepts EV charging prices per kWh and refuses invalid prices', () => {
    expect(read('45', '0,350')).toEqual({
      ok: true,
      liters: 45,
      pricePerLiter: 0.35,
      odometerKm: undefined,
    });
    expect(read('45', '0.01')).toEqual({ ok: false, problem: 'price' });
  });

  it('refuses an odometer that went backwards', () => {
    expect(read('42', '2.049', '124000', 124_800)).toEqual({ ok: false, problem: 'odometer-too-low' });
    expect(describeFillUpProblem('odometer-too-low', 124_800, 'fi')).toContain('124');
    expect(read('42', '2.049', '124800', 124_800).ok).toBe(true);
  });
});

describe('readCarForm', () => {
  const form = { make: ' Škoda ', model: 'Octavia', consumption: '5,2', tank: '50', fill: '43' };

  it('reads the fields', () => {
    expect(readCarForm(form)).toEqual({
      ok: true,
      make: 'Škoda',
      model: 'Octavia',
      consumptionPer100km: 5.2,
      tankLiters: 50,
      typicalFillLiters: 43,
    });
  });

  it('says which field is wrong', () => {
    expect(readCarForm({ ...form, make: ' ' })).toEqual({ ok: false, problem: 'name' });
    expect(readCarForm({ ...form, consumption: 'paljon' })).toEqual({ ok: false, problem: 'consumption' });
    expect(readCarForm({ ...form, consumption: '35' })).toEqual({ ok: false, problem: 'consumption' });
    expect(readCarForm({ ...form, tank: '' })).toEqual({ ok: false, problem: 'tank' });
    expect(readCarForm({ ...form, fill: '51' })).toEqual({ ok: false, problem: 'fill' });
    expect(describeCarProblem('fill', 'en')).toMatch(/tank/);
    expect(describeCarProblem('tank', 'en', 'EV')).toMatch(/battery/i);
    expect(describeCarProblem('consumption', 'fi', 'EV')).toMatch(/kWh\/100 km/);
  });
});

describe('carTitle', () => {
  it('translates the car everybody starts with, and only that', () => {
    expect(carTitle(DEFAULT_CARS[0], 'fi')).toBe('Oma auto');
    expect(carTitle(DEFAULT_CARS[0], 'en')).toBe('My Car');
    expect(carTitle({ ...DEFAULT_CARS[0], make: 'Volvo', model: 'V70' }, 'fi')).toBe('Volvo V70');
  });
});
