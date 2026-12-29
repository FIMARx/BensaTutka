import { describe, expect, it } from 'vitest';
import { parseVoicePrices, parseVoicePricesBest } from './voicePrice';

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

  it('understands non-native accented Finnish, split compounds, and phonetic mishearings', () => {
    // Non-native pauses splitting Finnish compounds + single-t / short-u / d->t accent shifts
    expect(parseVoicePrices('tiiseli kaksi euroa viisi toista sentia').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel yksi euro kusi kymentä fiisi senttiä').prices.diesel).toBe(1.65);
    expect(parseVoicePrices('diiseliä kaksi pilku viisitoist').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('ysiviisi yksi euro kadeksan kymmentä ydeksän').prices['95E10']).toBe(1.89);
    expect(parseVoicePrices('bensaa kaksi ja puoli').prices['95E10']).toBe(2.5);
    expect(parseVoicePrices('löpöä yksi euro neljäkymmentäviisi').prices.LPO).toBe(1.45);
    // Hundreds spoken in cents
    expect(parseVoicePrices('diesel kaksisataa viisitoista senttiä').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('bensa satakahdeksankymmentäyhdeksän').prices['95E10']).toBe(1.89);
    // STT clock-time or compact euro formatting
    expect(parseVoicePrices('diesel 2:15').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel 2e15').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel 2,1 €').prices.diesel).toBe(2.1);
  });

  it('never mistakes .95 or .98 cents for 95E10/98E5 fuel names, and handles spoken 95/98 fuels', () => {
    expect(parseVoicePrices('diesel 1,95').prices).toEqual({ diesel: 1.95 });
    expect(parseVoicePrices('diesel 1,98 €').prices).toEqual({ diesel: 1.98 });
    expect(parseVoicePrices('diesel yksi euro yhdeksänkymmentäviisi senttiä').prices).toEqual({
      diesel: 1.95,
    });
    expect(
      parseVoicePrices('yhdeksänkymmentäviisi yksi euro yhdeksänkymmentäviisi senttiä').prices
    ).toEqual({ '95E10': 1.95 });
    expect(parseVoicePrices('ninety five one ninety five').prices).toEqual({ '95E10': 1.95 });
    expect(parseVoicePrices('98 1,98').prices).toEqual({ '98E5': 1.98 });
  });

  it('handles price-before-fuel phrasing and picks the best STT alternative', () => {
    expect(parseVoicePrices('kaksi euroa viisitoista senttiä diesel').prices).toEqual({
      diesel: 2.15,
    });
    expect(parseVoicePrices('1,899 ysiviis 2,15 diesel').prices).toEqual({
      '95E10': 1.899,
      diesel: 2.15,
    });
    const best = parseVoicePricesBest(
      ['these are two fifteen', 'diesel kaksi euroa viisitoista senttiä'],
      '95E10'
    );
    expect(best.prices).toEqual({ diesel: 2.15 });
    expect(best.chosenTranscript).toBe('diesel kaksi euroa viisitoista senttiä');
  });

  it('parses EV charging (€/kWh) and MPÖ (motor fuel oil) voice input in Finnish and English', () => {
    expect(parseVoicePrices('sähkö 0,35').prices.EV).toBe(0.35);
    expect(parseVoicePrices('lataus 35 senttiä').prices.EV).toBe(0.35);
    expect(parseVoicePrices('ev charging 0.39').prices.EV).toBe(0.39);
    expect(parseVoicePrices('mpö 1,45').prices.LPO).toBe(1.45);
    expect(parseVoicePrices('moottoripolttoöljy yksi euro neljäkymmentä').prices.LPO).toBe(1.4);
    expect(parseVoicePrices('red diesel 1.39').prices.LPO).toBe(1.39);
  });
});
