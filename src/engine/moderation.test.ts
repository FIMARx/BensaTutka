import { describe, expect, it } from 'vitest';
import {
  getReporterStanding,
  issueReporterStrike,
  type ReporterModerationRecord,
} from './moderation';

describe('Reporter Strike & Progressive Restriction Engine', () => {
  it('progresses from good -> warning (1) -> photo_only (2) -> 24h restricted (3)', () => {
    const now = new Date('2026-12-21T01:00:00Z');
    let ledger: Record<string, ReporterModerationRecord> = {};

    expect(getReporterStanding(undefined, 'en', now).level).toBe('good');

    const s1 = issueReporterStrike(ledger, 'Troll_99', 'Downvoted 3 times', now);
    ledger = s1.nextLedger;
    const st1 = getReporterStanding(s1.record, 'en', now);
    expect(st1.level).toBe('warning');
    expect(st1.canReportManual).toBe(true);

    const s2 = issueReporterStrike(ledger, 'Troll_99', 'Submitted 1.111 € fake price', now);
    ledger = s2.nextLedger;
    const st2 = getReporterStanding(s2.record, 'en', now);
    expect(st2.level).toBe('photo_only');
    expect(st2.canReportManual).toBe(false);
    expect(st2.canReportPhotoOcr).toBe(true);

    const s3 = issueReporterStrike(ledger, 'Troll_99', 'Repeated false report', now);
    const st3 = getReporterStanding(s3.record, 'en', now);
    expect(st3.level).toBe('restricted');
    expect(st3.canReportManual).toBe(false);
    expect(st3.canReportPhotoOcr).toBe(false);
    expect(st3.remainingMinutes).toBeGreaterThan(1400);

    // Localized Finnish copy check
    const st3Fi = getReporterStanding(s3.record, 'fi', now);
    expect(st3Fi.title).toContain('Ilmoituskielto');
  });
});
