import { describe, expect, it } from 'vitest';
import { getReporterStanding } from './moderation';

const now = new Date('2026-12-21T01:00:00Z');

describe('getReporterStanding', () => {
  it('starts in good standing', () => {
    expect(getReporterStanding(undefined, 'en', now).level).toBe('good');
  });

  it('goes from a warning to photos only to a 24 hour ban', () => {
    const first = getReporterStanding({ strikes: 1, falseReports: 1 }, 'en', now);
    expect(first).toMatchObject({ level: 'warning', canReportManual: true });

    const second = getReporterStanding({ strikes: 2, falseReports: 2 }, 'en', now);
    expect(second).toMatchObject({ level: 'photo_only', canReportManual: false, canReportPhotoOcr: true });

    const third = { strikes: 3, falseReports: 3, restrictedUntilIso: '2026-12-22T00:30:00Z' };
    expect(getReporterStanding(third, 'en', now)).toMatchObject({
      level: 'restricted',
      canReportPhotoOcr: false,
      remainingMinutes: 1410,
    });
    expect(getReporterStanding(third, 'fi', now).title).toContain('Ilmoituskielto');
  });

  it('goes back to photos only when the ban has run out, as the server does', () => {
    const served = { strikes: 3, falseReports: 3, restrictedUntilIso: '2026-12-21T00:59:00Z' };
    expect(getReporterStanding(served, 'en', now).level).toBe('photo_only');
  });
});
