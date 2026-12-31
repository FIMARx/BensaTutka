import { describe, expect, it } from 'vitest';
import {
  appendSpeechSegment,
  collectSpeechCandidates,
  parseVoicePrices,
  parseVoicePricesBest,
} from './voicePrice';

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
    expect(parseVoicePrices('sähkö nolla kolme viisi').prices.EV).toBe(0.35);
    expect(parseVoicePrices('fast charge 38 cents').prices.EV).toBe(0.38);
    expect(parseVoicePrices('sähkö 29,9 senttiä').prices.EV).toBe(0.299);
    expect(parseVoicePrices('mpö 1,45').prices.LPO).toBe(1.45);
    expect(parseVoicePrices('mpö:n 1,45').prices.LPO).toBe(1.45);
    expect(parseVoicePrices('moottoripolttoöljy yksi euro neljäkymmentä').prices.LPO).toBe(1.4);
    expect(parseVoicePrices('red diesel 1.39').prices.LPO).toBe(1.39);
  });

  it('reads literal Finnish pylon labels (95E, 98E, DI, D, Futura D, Neste MY D, V-Power)', () => {
    expect(parseVoicePrices('95E 1,969 98E 1,879 DI 1,829').prices).toEqual({
      '95E10': 1.969,
      '98E5': 1.879,
      diesel: 1.829,
    });
    expect(parseVoicePrices('95e 2,538 98e 1,618 d 2,438 mpö 1,998').prices).toEqual({
      '95E10': 2.538,
      '98E5': 1.618,
      diesel: 2.438,
      LPO: 1.998,
    });
    expect(
      parseVoicePrices('Futura 95 1,794 Futura 98 1,904 Futura D 1,694 Neste MY D 1,874').prices
    ).toEqual({
      '95E10': 1.794,
      '98E5': 1.904,
      diesel: 1.694,
      HVO: 1.874,
    });
    expect(parseVoicePrices('95: 1,899, 98: 1,999, D: 1,799').prices).toEqual({
      '95E10': 1.899,
      '98E5': 1.999,
      diesel: 1.799,
    });
    expect(parseVoicePrices('95-bensa 1,859 98-bensa 1,959 diesel-hinta 1,759').prices).toEqual({
      '95E10': 1.859,
      '98E5': 1.959,
      diesel: 1.759,
    });
  });

  it('prevents compound fuel collisions (98 bensa, Neste MY diesel, red diesel, RE85 bensa, 95 ja 98)', () => {
    expect(parseVoicePrices('98 bensa 1,999').prices).toEqual({ '98E5': 1.999 });
    expect(parseVoicePrices('ysikasi bensiini 1,999').prices).toEqual({ '98E5': 1.999 });
    expect(parseVoicePrices('98 petrol 1.999').prices).toEqual({ '98E5': 1.999 });
    expect(parseVoicePrices('neste my diesel 2,099').prices).toEqual({ HVO: 2.099 });
    expect(parseVoicePrices('uusiutuva diesel 2,049 diesel 1,799').prices).toEqual({
      HVO: 2.049,
      diesel: 1.799,
    });
    expect(parseVoicePrices('punaista dieseliä 1,459').prices).toEqual({ LPO: 1.459 });
    expect(parseVoicePrices('re85 bensa 1,359').prices).toEqual({ RE85: 1.359 });
    expect(parseVoicePrices('95 kaksi euroa ja 98 kaksi kymmenen').prices).toEqual({
      '95E10': 2.0,
      '98E5': 2.1,
    });
    expect(parseVoicePrices('95 kaksi ja 98 kaksi viisitoista').prices).toEqual({
      '95E10': 2.0,
      '98E5': 2.15,
    });
  });

  it('parses Finnish 3-digit fractional hundreds, thousands, spaced euro+cents, and STT decimal splits', () => {
    expect(
      parseVoicePrices('ysiviis yksi pilkku kahdeksansataayhdeksänkymmentäyhdeksän').prices['95E10']
    ).toBe(1.899);
    expect(parseVoicePrices('ysiviis yks pilkku seittemänsataa nelkytysi').prices['95E10']).toBe(
      1.749
    );
    expect(parseVoicePrices('bensa tuhat kahdeksansataa yhdeksänkymmentäyhdeksän').prices['95E10']).toBe(
      1.899
    );
    expect(parseVoicePrices('diesel kaksituhatta neljäkymmentäneljä').prices.diesel).toBe(2.044);
    expect(parseVoicePrices('diesel kaksi euroa nolla viisi').prices.diesel).toBe(2.05);
    expect(parseVoicePrices('diesel kaksi euroa yksi viisi').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('diesel yksi euro kahdeksan yhdeksän yhdeksän').prices.diesel).toBe(
      1.899
    );
    expect(parseVoicePrices('ysiviis 1 euro 89,9 senttiä').prices['95E10']).toBe(1.899);
    expect(parseVoicePrices('ysiviis 1,89 9').prices['95E10']).toBe(1.899);
    expect(parseVoicePrices('ysiviis 1,8 99').prices['95E10']).toBe(1.899);
    expect(parseVoicePrices('ysiviis 1,89,9').prices['95E10']).toBe(1.899);
    expect(parseVoicePrices('ysiviis 1 89 9').prices['95E10']).toBe(1.899);
    expect(parseVoicePrices('e kymmenen 1,899 e viisi 1,999').prices).toEqual({
      '95E10': 1.899,
      '98E5': 1.999,
    });
  });

  it('handles English pairs, contextual STT homophones, dialects, and driver self-corrections', () => {
    expect(parseVoicePrices('95 eighteen ninety nine').prices['95E10']).toBe(1.899);
    expect(parseVoicePrices('diesel two o nine').prices.diesel).toBe(2.09);
    expect(parseVoicePrices('95 one eighty nine point nine').prices['95E10']).toBe(1.899);
    expect(parseVoicePrices('95 won point eight nine').prices['95E10']).toBe(1.89);
    expect(parseVoicePrices('diesel for 2.15').prices.diesel).toBe(2.15);
    expect(parseVoicePrices('gas to 1.89').prices['95E10']).toBe(1.89);
    expect(parseVoicePrices('bensa yks pilkku kasikuus ysi').prices['95E10']).toBe(1.869);
    expect(parseVoicePrices('diesel kaks pilkku nollaneljä').prices.diesel).toBe(2.04);
    expect(parseVoicePrices('diesel 1,89 eiku 1,98').prices.diesel).toBe(1.98);
    expect(parseVoicePrices('95 1.85 sorry 1.95').prices['95E10']).toBe(1.95);
    expect(parseVoicePrices('diesel 2.05 wait no 1.95').prices.diesel).toBe(1.95);
  });

  it('rejects calendar years, time ranges, and foreign SEK/NOK currency dictation', () => {
    expect(parseVoicePrices('vuonna 2026 bensa on kallista').prices).toEqual({});
    expect(parseVoicePrices('neste express klo 21-06', '95E10').prices).toEqual({});
    expect(parseVoicePrices('diesel 14,99 kruunua').prices).toEqual({});
    expect(parseVoicePrices('95 14,69 kr diesel 16,34 kr').prices).toEqual({});
    expect(parseVoicePrices('diesel kolme euroa viisikymmentä senttiä').prices).toEqual({});
    expect(parseVoicePrices('diesel kolme euroa neljäkymmentäyhdeksän senttiä').prices.diesel).toBe(
      3.49
    );
  });

  it('deduplicates Android Chrome repeating/overlapping STT segments and prefers higher precision alternatives', () => {
    expect(appendSpeechSegment('diesel kaksi euroa', 'diesel kaksi euroa viisitoista')).toBe(
      'diesel kaksi euroa viisitoista'
    );
    expect(appendSpeechSegment('diesel kaksi euroa', 'euroa viisitoista senttiä')).toBe(
      'diesel kaksi euroa viisitoista senttiä'
    );

    const mockResults = [
      Object.assign([{ transcript: 'ysiviis 1,89' }], { isFinal: true }),
      Object.assign(
        [
          { transcript: 'ysiviis 1,89 diesel 1,79' },
          { transcript: 'ysiviis 1,899 diesel 1,799' },
        ],
        { isFinal: true }
      ),
    ];
    const { combinedTop, candidates } = collectSpeechCandidates(mockResults);
    expect(combinedTop).toBe('ysiviis 1,89 diesel 1,79');
    const best = parseVoicePricesBest(candidates, '95E10');
    expect(best.prices).toEqual({ '95E10': 1.899, diesel: 1.799 });
  });
});
