import { describe, expect, it } from 'vitest';
import {
  detectDeviceNavPlatform,
  getGoogleMapsNavigationUrl,
  getNavLinkProps,
  getWazeNavigationUrl,
  isMobileDevice,
} from './externalGeo';

describe('detectDeviceNavPlatform', () => {
  it('detects iPhone, iPad, iPadOS desktop-mode, and macOS as Apple', () => {
    expect(
      detectDeviceNavPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'
      )
    ).toBe('apple');
    expect(
      detectDeviceNavPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        'MacIntel',
        5
      )
    ).toBe('apple');
    expect(
      detectDeviceNavPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      )
    ).toBe('apple');
  });

  it('detects Android phones and tablets as Android (never Apple)', () => {
    expect(
      detectDeviceNavPlatform(
        'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile'
      )
    ).toBe('android');
  });

  it('detects Windows and Linux desktops as other (uses Waze + Google Maps)', () => {
    expect(
      detectDeviceNavPlatform(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0'
      )
    ).toBe('other');
  });
});

describe('mobile native navigation handoff', () => {
  it('uses an Android intent with web fallback for Waze on Android', () => {
    const url = getWazeNavigationUrl(60.205491, 24.6559, 'android');
    expect(url).toContain('intent://?ll=60.205491,24.655900&navigate=yes#Intent;scheme=waze;package=com.waze;');
    expect(url).toContain('S.browser_fallback_url=https%3A%2F%2Fwaze.com%2Ful');
  });

  it('uses standard universal link for Waze on Apple and desktop', () => {
    expect(getWazeNavigationUrl(60.205491, 24.6559, 'apple')).toBe(
      'https://waze.com/ul?ll=60.205491,24.655900&navigate=yes'
    );
    expect(getWazeNavigationUrl(60.205491, 24.6559, 'other')).toBe(
      'https://waze.com/ul?ll=60.205491,24.655900&navigate=yes'
    );
  });

  it('uses an Android intent with web fallback for Google Maps on Android', () => {
    const url = getGoogleMapsNavigationUrl(60.205491, 24.6559, 'ABC Mikkelä', 'android');
    expect(url).toContain('intent://www.google.com/maps/dir/?api=1&destination=60.205491,24.655900');
    expect(url).toContain('package=com.google.android.apps.maps;');
    expect(url).toContain('S.browser_fallback_url=https%3A%2F%2Fwww.google.com%2Fmaps%2Fdir');

    const desktopUrl = getGoogleMapsNavigationUrl(60.205491, 24.6559, 'ABC Mikkelä', 'other');
    expect(desktopUrl.startsWith('https://www.google.com/maps/dir/?')).toBe(true);
  });

  it('omits target="_blank" on mobile and keeps it on desktop', () => {
    expect(
      isMobileDevice('Mozilla/5.0 (Linux; Android 14; SM-G998B) AppleWebKit/537.36 Mobile')
    ).toBe(true);
    expect(
      isMobileDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
    ).toBe(false);
    expect(getNavLinkProps(true)).toEqual({});
    expect(getNavLinkProps(false)).toEqual({ target: '_blank', rel: 'noopener noreferrer' });
  });
});
