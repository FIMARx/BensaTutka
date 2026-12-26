import { describe, expect, it } from 'vitest';
import { latestRelease, unseenRelease } from './whatsNew';

describe('Whats New release tracker', () => {
  it('returns the latest release until dismissed with matching id', () => {
    const latest = latestRelease();
    expect(latest).not.toBeNull();
    expect(unseenRelease(null)?.id).toBe(latest?.id);
    expect(unseenRelease('2026-11-01')?.id).toBe(latest?.id);
    expect(unseenRelease(latest!.id)).toBeNull();
  });
});
