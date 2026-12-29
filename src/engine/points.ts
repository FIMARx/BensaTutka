import type { Language } from '../i18n/translations';
import type { EarnedPoint } from './priceCheck';

export interface XpEventRow {
  id: number;
  reason: string;
  points: number;
  stationId: string | null;
  fuelType: string | null;
  detail: string | null;
  createdAt: string;
  confirmedAt: string | null;
  revokedAt: string | null;
}

export type XpEventStatus = 'counted' | 'waiting' | 'lapsed' | 'revoked';

export type WeeklyTaskKind =
  | 'visits'
  | 'stations'
  | 'old_prices'
  | 'whole_signs'
  | 'towns'
  | 'chains';

export interface WeeklyTask {
  taskKey: string;
  kind: WeeklyTaskKind;
  goal: number;
  points: number;
  progress: number;
  done: boolean;
}

export interface PointLine {
  key: string;
  label: string;
  points: number;
}

const CONFIRM_WINDOW_MS = 24 * 3_600_000;

export function xpEventStatus(row: XpEventRow, nowMs = Date.now()): XpEventStatus {
  if (row.revokedAt) return 'revoked';
  if (row.confirmedAt) return 'counted';
  const createdMs = Date.parse(row.createdAt);
  if (Number.isFinite(createdMs) && nowMs - createdMs < CONFIRM_WINDOW_MS) return 'waiting';
  return 'lapsed';
}

export function describePointReason(
  reason: string,
  lang: Language,
  opts: { detail?: string | null; count?: number; fuelType?: string | null } = {}
): string {
  const fi = lang === 'fi';
  const count = opts.count ?? 1;
  const detail = opts.detail?.trim() || null;

  switch (reason) {
    case 'price':
      return fi ? 'Hinta asemalla' : 'Price at the station';
    case 'further_fuel':
      if (count === 1) return fi ? 'Toinen polttoaine' : 'Another fuel';
      if (count === 2) return fi ? 'Kaksi muuta polttoainetta' : 'Two more fuels';
      if (count === 3) return fi ? 'Kolme muuta polttoainetta' : 'Three more fuels';
      return fi ? `${count} muuta polttoainetta` : `${count} more fuels`;
    case 'still_right':
      return fi ? 'Hinnat edelleen oikein' : 'Prices still right';
    case 'price_age':
      return fi ? 'Vanha tai puuttuva hinta' : 'Old or missing price';
    case 'photo':
      return fi ? 'Kuva hintataulusta' : 'Photo of the sign';
    case 'wrong_price':
      return fi ? 'Väärän hinnan ilmoitus' : 'Reported wrong price';
    case 'wrong_proved':
      return fi ? 'Väärä hinta vahvistettu' : 'Wrong price confirmed';
    case 'confirmed':
      return fi ? 'Toinen kuski vahvisti hintasi' : 'Another driver confirmed your price';
    case 'new_town':
      return detail
        ? fi
          ? `Uusi kunta: ${detail}`
          : `New town: ${detail}`
        : fi
        ? 'Uusi kunta'
        : 'New town';
    case 'fillup':
      return opts.fuelType === 'EV'
        ? fi
          ? 'Lataus kirjattu'
          : 'Charge logged'
        : fi
        ? 'Tankkaus kirjattu'
        : 'Fill-up logged';
    case 'weeks_in_row':
      return detail
        ? fi
          ? `${detail} viikkoa putkeen`
          : `${detail} weeks in a row`
        : fi
        ? 'Viikkoputki'
        : 'Weekly streak';
    case 'weekly_task':
      return fi ? 'Viikkotehtävä valmis' : 'Weekly task completed';
    case 'carried_over':
      return fi ? 'Aiemmat pisteet' : 'Earlier points';
    default:
      return fi ? 'Pisteitä' : 'Points';
  }
}

/** Adds up equal non-waiting reasons in order of appearance for the post-check summary. */
export function summarizeEarned(earned: EarnedPoint[], lang: Language): PointLine[] {
  const groups = new Map<string, { reason: string; points: number; count: number; detail: string | null }>();
  for (const item of earned) {
    if (item.waiting || item.points <= 0) continue;
    const existing = groups.get(item.reason);
    if (existing) {
      existing.points += item.points;
      existing.count += 1;
    } else {
      groups.set(item.reason, {
        reason: item.reason,
        points: item.points,
        count: 1,
        detail: item.detail,
      });
    }
  }

  return Array.from(groups.values()).map((g) => ({
    key: g.reason,
    label: describePointReason(g.reason, lang, { detail: g.detail, count: g.count }),
    points: g.points,
  }));
}

export function describeWeeklyTask(
  task: Pick<WeeklyTask, 'kind' | 'goal'>,
  lang: Language
): string {
  const fi = lang === 'fi';
  switch (task.kind) {
    case 'visits':
      return fi
        ? `Tarkista hinnat ${task.goal} kertaa`
        : `Check prices ${task.goal} times`;
    case 'stations':
      return fi
        ? `Tarkista ${task.goal} eri asemaa`
        : `Check ${task.goal} different stations`;
    case 'old_prices':
      return fi
        ? `Tarkista ${task.goal} yli päivän vanhaa hintaa`
        : `Check ${task.goal} prices older than a day`;
    case 'whole_signs':
      return fi
        ? `Tarkista koko hintataulu ${task.goal} kertaa`
        : `Check a full price sign ${task.goal} times`;
    case 'towns':
      return fi
        ? `Tarkista hintoja ${task.goal} kunnassa`
        : `Check prices in ${task.goal} towns`;
    case 'chains':
      return fi
        ? `Tarkista ${task.goal} eri ketjun asemaa`
        : `Check ${task.goal} different chains`;
  }
}
