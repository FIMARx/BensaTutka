import { describe, expect, it } from 'vitest';
import { describeServerError } from './serverMessages';

// Every refusal in submit_price_report, vote_station_price and toggle_station_perk,
// plus the ones this app adds for itself.
const CODES = [
  'auth_required',
  'email_not_verified',
  'profile_missing',
  'station_not_found',
  'restricted',
  'photo_only',
  'rate_limited',
  'troll_rejected',
  'no_updates',
  'price_not_found',
  'already_voted',
  'own_report',
  'no_answer',
  'server_error',
];

describe('describeServerError', () => {
  it('has its own sentence for every refusal, in both languages', () => {
    for (const lang of ['fi', 'en'] as const) {
      const texts = CODES.map((code) => describeServerError(code, lang));
      expect(new Set(texts).size).toBe(CODES.length);
    }
    expect(describeServerError('rate_limited', 'fi')).not.toBe(describeServerError('rate_limited', 'en'));
  });

  it('never shows a raw code', () => {
    expect(describeServerError('something_new', 'en')).toBe(describeServerError('server_error', 'en'));
    expect(describeServerError('toString', 'en')).toBe(describeServerError('server_error', 'en'));
  });
});
