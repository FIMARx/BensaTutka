import { describe, expect, it } from 'vitest';
import { detectDeviceNavPlatform } from './externalGeo';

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
