import { describe, expect, it } from 'vitest';
import { parseVoicePrices } from './voicePrice';

describe('parseVoicePrices', () => {
  it('parses natural Finnish multi-fuel dictation with commas', () => {
    const res = parseVoicePrices('ysiviis 1,899 ysikasi 2,019 diesel 2,149');
    expect(res.prices).toEqual({
      '95E10': 1.899,
      '98E5': 2.019,
      diesel: 2.149,
    });
    expect(res.matchedFuels).toEqual(['95E10', '98E5', 'diesel']);
  });

  it('parses spoken Finnish digit words', () => {
    const res = parseVoicePrices(
      'ysiviis yks pilkku kasi ysi ysi, diiseli kaks pilkku nolla neljä ysi'
    );
    expect(res.prices).toEqual({
      '95E10': 1.899,
      diesel: 2.049,
    });
  });

  it('parses 4-digit prices without decimal separators', () => {
    const res = parseVoicePrices('95 1899 98 1999 re85 1399');
    expect(res.prices).toEqual({
      '95E10': 1.899,
      '98E5': 1.999,
      RE85: 1.399,
    });
  });

  it('parses English voice input', () => {
    const res = parseVoicePrices('95 one point eight nine nine diesel two point zero five');
    expect(res.prices).toEqual({
      '95E10': 1.899,
      diesel: 2.05,
    });
  });

  it('fills fallback fuel when no fuel keyword is spoken', () => {
    const res = parseVoicePrices('yks pilkku ysi kaks neljä', '95E10');
    expect(res.prices).toEqual({ '95E10': 1.924 });
    expect(res.matchedFuels).toEqual(['95E10']);
  });

  it('rejects out-of-range bogus numbers', () => {
    const res = parseVoicePrices('95 0,25 diesel 9,99');
    expect(res.prices).toEqual({});
    expect(res.matchedFuels).toEqual([]);
  });

  it('parses HVO / Neste MY biodiesel spoken prices without colliding with regular diesel', () => {
    const res = parseVoicePrices(
      'neste my kaksi pilkku nolla yhdeksän yhdeksän, diesel yksi pilkku kasi neljä ysi'
    );
    expect(res.prices.HVO).toBe(2.099);
    expect(res.prices.diesel).toBe(1.849);
  });

  it('parses natural spoken Finnish euro + cent phrases like "diesel kaksi euroa viisitoista senttiä"', () => {
    expect(parseVoicePrices('diesel kaksi euroa viisitoista senttiä').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel kaksi euroa ja viisitoista senttiä').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel kaksi pilkku viisitoista').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel kaksi euroa viisi senttiä').prices.diesel).toBe(2.05);
    expect(parseVoicePrices('ysiviis yksi euro kahdeksankymmentäyhdeksän senttiä').prices['95E10']).toBe(1.89);
    expect(parseVoicePrices('diesel 2,15 €').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel kaksi euroa').prices.diesel).toBe(2.0);
    expect(parseVoicePrices('pölö 1,45').prices.LPO).toBe(1.45);
    expect(parseVoicePrices('95 one euro eighty nine cents').prices['95E10']).toBe(1.89);
  });
});
