import type { Language } from '../i18n/translations';

export type ReporterStandingLevel = 'good' | 'warning' | 'photo_only' | 'restricted';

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
  if (!record || record.strikes <= 0) {
    return {
      level: 'good',
      strikes: 0,
      falseReports: 0,
      canReportManual: true,
      canReportPhotoOcr: true,
      remainingMinutes: 0,
      title: fi ? 'Hyvä maine' : 'Good standing',
      message: '',
    };
  }

  const restrictedUntilMs = record.restrictedUntilIso
    ? new Date(record.restrictedUntilIso).getTime()
    : 0;
  const remainingMs = Math.max(0, restrictedUntilMs - now.getTime());
  const remainingMinutes = Math.ceil(remainingMs / 60_000);

  if (record.strikes >= 3 && remainingMs > 0) {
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
      strikes: record.strikes,
      falseReports: record.falseReports,
      canReportManual: false,
      canReportPhotoOcr: false,
      remainingMinutes,
      title: fi
        ? `Ilmoituskielto (${record.strikes}/3 varoitusta)`
        : `Reporting restricted (${record.strikes}/3 strikes)`,
      message: fi
        ? `Toistuvien virheellisten hintailmoitusten vuoksi ilmoittaminen on estetty ${timeStr} ajaksi.`
        : `Temporarily restricted for ${timeStr} due to repeated false price reports.`,
    };
  }

  if (record.strikes >= 2) {
    return {
      level: 'photo_only',
      strikes: record.strikes,
      falseReports: record.falseReports,
      canReportManual: false,
      canReportPhotoOcr: true,
      remainingMinutes: 0,
      title: fi
        ? `Rajoitettu: vain kuva-OCR (${record.strikes}/3)`
        : `Restricted: Photo OCR only (${record.strikes}/3)`,
      message: fi
        ? 'Useat hintasi merkittiin vääriksi. Voit ilmoittaa hintoja nyt vain kuvaamalla tolpan kameralla.'
        : 'Multiple reports were flagged false. Manual entry is locked — scan a pylon photo to report.',
    };
  }

  return {
    level: 'warning',
    strikes: record.strikes,
    falseReports: record.falseReports,
    canReportManual: true,
    canReportPhotoOcr: true,
    remainingMinutes: 0,
    title: fi
      ? `Varoitus virheellisestä hinnasta (1/3)`
      : `False report warning (1/3 strikes)`,
    message: fi
      ? 'Ilmoittamasi hinta äänestettiin vääräksi. Toistuvat väärät hinnat rajoittavat ilmoitusoikeuttasi.'
      : 'A price you reported was flagged inaccurate. Repeated false reports will restrict reporting.',
  };
}
