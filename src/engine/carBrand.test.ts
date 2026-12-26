import { describe, expect, it } from 'vitest';
import { resolveCarBrand } from './carBrand';

describe('resolveCarBrand', () => {
  it('recognizes popular car makes and common aliases / diacritics', () => {
    expect(resolveCarBrand('Seat')).toMatchObject({ id: 'seat', monogram: 'S' });
    expect(resolveCarBrand('VW')).toMatchObject({ id: 'volkswagen', monogram: 'VW' });
    expect(resolveCarBrand('Volkswagen')).toMatchObject({ id: 'volkswagen' });
    expect(resolveCarBrand('Škoda')).toMatchObject({ id: 'skoda' });
    expect(resolveCarBrand('Skoda')).toMatchObject({ id: 'skoda' });
    expect(resolveCarBrand('Mercedes-Benz')).toMatchObject({ id: 'mercedes' });
    expect(resolveCarBrand('MB')).toMatchObject({ id: 'mercedes' });
    expect(resolveCarBrand('BMW')).toMatchObject({ id: 'bmw' });
    expect(resolveCarBrand('Audi')).toMatchObject({ id: 'audi' });
    expect(resolveCarBrand('Volvo')).toMatchObject({ id: 'volvo' });
    expect(resolveCarBrand('Toyota')).toMatchObject({ id: 'toyota' });
    expect(resolveCarBrand('Citroën')).toMatchObject({ id: 'citroen' });
  });

  it('returns generic car icon for empty or default unnamed cars', () => {
    expect(resolveCarBrand('').id).toBe('generic');
    expect(resolveCarBrand('My').id).toBe('generic');
    expect(resolveCarBrand('Oma').id).toBe('generic');
  });

  it('generates a deterministic monogram badge for any custom brand name', () => {
    const a = resolveCarBrand('Lada');
    const b = resolveCarBrand('lada');
    expect(a.id).toBe('custom');
    expect(a.monogram).toBe('LA');
    expect(a.accentHex).toBe(b.accentHex);

    expect(resolveCarBrand('Alfa').monogram).toBe('AL');
    expect(resolveCarBrand('Aston Martin').monogram).toBe('AM');
  });
});
