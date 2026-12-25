import { describe, expect, it } from 'vitest';
import { describeAuthError, isValidHandle } from './authMessages';

describe('sign-in errors', () => {
  it('explains a lost connection in every browser', () => {
    for (const raw of [
      'Failed to fetch', // Chrome
      'NetworkError when attempting to fetch resource.', // Firefox
      'Load failed', // Safari
      'The operation was aborted.',
      'signal timed out',
      '{}', // what the client library makes of a gateway error
    ]) {
      expect(describeAuthError(raw, 'fi')).toBe('Yhteys ei toimi juuri nyt. Tarkista verkkoyhteytesi ja yritä uudelleen.');
      expect(describeAuthError(raw, 'en')).toMatch(/connection/i);
    }
  });

  it('explains the errors that a driver can fix', () => {
    const fi = (raw: string) => describeAuthError(raw, 'fi');
    expect(fi('Invalid login credentials')).toBe('Virheellinen sähköposti tai salasana.');
    expect(fi('User already registered')).toMatch(/on jo tili/);
    expect(fi('Password should be at least 8 characters.')).toMatch(/liian lyhyt/);
    expect(fi('Password is known to be weak and easy to guess, please choose a different one.')).toMatch(/liian helppo/);
    expect(fi('New password should be different from the old password.')).toMatch(/eri kuin nykyinen/);
    expect(fi('Unable to validate email address: invalid format')).toMatch(/muoto/);
    expect(fi('Email rate limit exceeded')).toMatch(/odota/);
    expect(fi('For security purposes, you can only request this after 51 seconds.')).toMatch(/odota/);
    expect(fi('captcha protection: request disallowed (timeout-or-duplicate)')).toMatch(/Bottitarkistus/);
    expect(fi('Auth session missing!')).toMatch(/uusi palautuslinkki/);
  });

  it('shows an unknown error with its own text, so that it can be reported', () => {
    expect(describeAuthError('Database error saving new user', 'fi')).toBe(
      'Toiminto epäonnistui. Yritä hetken päästä uudelleen. (Database error saving new user)'
    );
    expect(describeAuthError('Something odd', 'en')).toBe('That did not work. Please try again in a moment. (Something odd)');
    expect(describeAuthError(undefined, 'en')).toBe('That did not work. Please try again in a moment.');
  });
});

describe('driver handles', () => {
  it('accepts what the server keeps unchanged', () => {
    expect(isValidHandle('Mikko_E90')).toBe(true);
    expect(isValidHandle('a-1')).toBe(true);
    expect(isValidHandle('x'.repeat(20))).toBe(true);
  });

  it('refuses what the server would cut or strip', () => {
    for (const handle of ['', 'a', 'x'.repeat(21), 'Mikko Mäkinen', 'Äijä', 'me@home']) {
      expect(isValidHandle(handle)).toBe(false);
    }
  });
});
