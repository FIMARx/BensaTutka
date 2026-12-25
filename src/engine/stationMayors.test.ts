import { describe, expect, it } from 'vitest';
import { pickStationMayors } from './stationMayors';

const report = (station_id: string, reporter_id: string | null) => ({ station_id, reporter_id });

describe('pickStationMayors', () => {
  it('gives the crown to the driver with the most reports at a station', () => {
    const mayors = pickStationMayors([
      report('s1', 'ann'),
      report('s1', 'bo'),
      report('s1', 'bo'),
      report('s2', 'ann'),
    ]);
    expect(mayors).toEqual({
      s1: { reporterId: 'bo', updates: 2 },
      s2: { reporterId: 'ann', updates: 1 },
    });
  });

  it('keeps the crown where it is on a tie', () => {
    const tie = [report('s1', 'ann'), report('s1', 'bo')];
    expect(pickStationMayors(tie).s1.reporterId).toBe('ann');
    const takenOver = [...tie, report('s1', 'bo'), report('s1', 'ann')];
    expect(pickStationMayors(takenOver).s1).toEqual({ reporterId: 'bo', updates: 2 });
  });

  it('ignores reports whose account has been deleted', () => {
    expect(pickStationMayors([report('s1', null), report('s1', null)])).toEqual({});
  });
});
