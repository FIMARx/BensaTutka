export interface StationMayor {
  reporterId: string;
  updates: number;
}

/**
 * Who holds each station's crown. Reports must come oldest first: the crown changes hands only
 * when somebody passes the holder's count, so a tie leaves it where it is.
 */
export function pickStationMayors(
  reports: Array<{ station_id: string; reporter_id: string | null }>
): Record<string, StationMayor> {
  const counts = new Map<string, number>();
  const mayors: Record<string, StationMayor> = {};
  for (const { station_id, reporter_id } of reports) {
    if (!reporter_id) continue;
    const key = `${station_id} ${reporter_id}`;
    const updates = (counts.get(key) ?? 0) + 1;
    counts.set(key, updates);
    if (updates > (mayors[station_id]?.updates ?? 0)) {
      mayors[station_id] = { reporterId: reporter_id, updates };
    }
  }
  return mayors;
}
