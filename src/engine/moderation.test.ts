import { describe, expect, it } from 'vitest';
import { getReporterStanding } from './moderation';

const now = new Date('2026-12-21T01:00:00Z');

describe('getReporterStanding', () => {
  it('starts in good standing and ignores old strike counts', () => {
    expect(getReporterStanding(undefined, 'en', now).level).toBe('good');
    expect(getReporterStanding({ strikes: 2, falseReports: 2 }, 'en', now)).toMatchObject({
      level: 'good',
      canReportManual: true,
      canReportPhotoOcr: true,
    });
  });

  it('pauses reporting whenever restrictedUntilIso is in the future, even with 0 strikes', () => {
    const paused = { strikes: 0, falseReports: 0, restrictedUntilIso: '2026-12-22T00:30:00Z' };
    expect(getReporterStanding(paused, 'en', now)).toMatchObject({
      level: 'restricted',
      canReportManual: false,
      canReportPhotoOcr: false,
      remainingMinutes: 1410,
    });
    expect(getReporterStanding(paused, 'fi', now).title).toContain('Ilmoitustauko');
    expect(getReporterStanding(paused, 'en', now).title).not.toMatch(/strike|1\/3|3\/3/i);
  });

  it('returns to good standing once the pause has run out', () => {
    const served = { strikes: 0, falseReports: 0, restrictedUntilIso: '2026-12-21T00:59:00Z' };
    expect(getReporterStanding(served, 'en', now)).toMatchObject({
      level: 'good',
      canReportManual: true,
      canReportPhotoOcr: true,
      remainingMinutes: 0,
    });
  });
});
