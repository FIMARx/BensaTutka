import { describe, expect, it } from 'vitest';
import { describeDrivingWeather } from './weather';

describe('Driving weather & winter-mode hint', () => {
  it('recommends Winter Mode in freezing or snowy weather', () => {
    const cold = describeDrivingWeather({ temp: -12.4, code: 0, wind: 3, isDay: true }, 'fi');
    expect(cold?.temp).toBe(-12);
    expect(cold?.suggestWinter).toBe(true);
    expect(cold?.suggestSummer).toBe(false);
    expect(cold?.tip).toContain('talvikeli');

    const snow = describeDrivingWeather({ temp: 1.2, code: 73, wind: 5, isDay: true }, 'en');
    expect(snow?.kind).toBe('snow');
    expect(snow?.suggestWinter).toBe(true);
  });

  it('recommends Summer Mode in mild dry weather', () => {
    const warm = describeDrivingWeather({ temp: 14.6, code: 0, wind: 4, isDay: true }, 'en');
    expect(warm?.temp).toBe(15);
    expect(warm?.suggestWinter).toBe(false);
    expect(warm?.suggestSummer).toBe(true);
  });
});
