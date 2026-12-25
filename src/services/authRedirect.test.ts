import { afterEach, expect, it, vi } from 'vitest';
import { getAuthRedirectUrl } from './bensatutkaDb';

afterEach(() => vi.unstubAllGlobals());

it('sends drivers from an email to the start page, whatever page they asked from', () => {
  vi.stubGlobal('window', { location: { origin: 'https://bensatutka.fi', pathname: '/asema/fi-n-1' } });
  expect(getAuthRedirectUrl()).toBe('https://bensatutka.fi/');
});
