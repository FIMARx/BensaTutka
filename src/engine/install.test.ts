import { describe, expect, it } from 'vitest';
import { installKind } from './install';

const iphone = (os: string, browser = 'Version/17.0 Mobile/15E148 Safari/604.1') =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${browser}`;
const CHROME = 'CriOS/120.0.0.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

const phone = { isInstalled: false, canAsk: false, touchPoints: 5, userAgent: ANDROID };

describe('installKind', () => {
  it('offers a button once the browser can install the app', () => {
    expect(installKind(phone)).toBeNull();
    expect(installKind({ ...phone, canAsk: true })).toBe('button');
  });

  it('explains the two steps on iPhones and iPads', () => {
    expect(installKind({ ...phone, userAgent: iphone('17_0') })).toBe('iphone');
    expect(installKind({ ...phone, userAgent: iphone('15_4') })).toBe('iphone');
    // An iPad says that it is a Mac, but no Mac has a touch screen
    expect(installKind({ ...phone, userAgent: MAC })).toBe('iphone');
    expect(installKind({ ...phone, userAgent: MAC, touchPoints: 0 })).toBeNull();
  });

  it('says nothing where the steps do not exist: other browsers before iOS 16.4', () => {
    expect(installKind({ ...phone, userAgent: iphone('16_3_1', CHROME) })).toBeNull();
    expect(installKind({ ...phone, userAgent: iphone('16_4', CHROME) })).toBe('iphone');
    expect(installKind({ ...phone, userAgent: iphone('17_0', 'Mobile/15E148 [FBAN/FBIOS;FBAV/440.0]') })).toBeNull();
  });

  it('offers nothing in the installed app', () => {
    expect(installKind({ ...phone, canAsk: true, isInstalled: true })).toBeNull();
    expect(installKind({ ...phone, userAgent: iphone('17_0'), isInstalled: true })).toBeNull();
  });
});
