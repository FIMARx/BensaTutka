import type { Language } from '../i18n/translations';

export type ReporterStandingLevel = 'good' | 'restricted';

/** The signed-in driver's own record, as the server keeps it. */
export interface ReporterModerationRecord {
  strikes: number;
  falseReports: number;
  restrictedUntilIso?: string;
}

export interface ReporterStandingSummary {
  level: ReporterStandingLevel;
  strikes: number;
  falseReports: number;
  canReportManual: boolean;
  canReportPhotoOcr: boolean;
  remainingMinutes: number;
  title: string;
  message: string;
}

export function getReporterStanding(
  record: ReporterModerationRecord | undefined,
  lang: Language,
  now = new Date()
): ReporterStandingSummary {
  const fi = lang === 'fi';
  const restrictedUntilMs = record?.restrictedUntilIso
    ? new Date(record.restrictedUntilIso).getTime()
    : 0;
  const remainingMs = Math.max(0, restrictedUntilMs - now.getTime());

  if (!record || remainingMs <= 0) {
    return {
      level: 'good',
      strikes: 0,
      falseReports: record?.falseReports ?? 0,
      canReportManual: true,
      canReportPhotoOcr: true,
      remainingMinutes: 0,
      title: fi ? 'Hyvä maine' : 'Good standing',
      message: '',
    };
  }

  const remainingMinutes = Math.ceil(remainingMs / 60_000);
  const hrs = Math.floor(remainingMinutes / 60);
  const mins = remainingMinutes % 60;
  const timeStr = fi
    ? hrs > 0
      ? `${hrs} t ${mins} min`
      : `${mins} min`
    : hrs > 0
    ? `${hrs}h ${mins}m`
    : `${mins}m`;

  return {
    level: 'restricted',
    strikes: 0,
    falseReports: record.falseReports,
    canReportManual: false,
    canReportPhotoOcr: false,
    remainingMinutes,
    title: fi ? 'Ilmoitustauko' : 'Reporting paused',
    message: fi
      ? `Hintojen ilmoittaminen on tauolla ${timeStr} ajaksi toistuvien virheellisten ilmoitusten vuoksi.`
      : `Reporting is paused for ${timeStr} due to repeated wrong price reports.`,
  };
}
