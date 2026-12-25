import { describe, expect, it } from 'vitest';
import { fetchAllRows } from './paging';

/** A table of `total` numbered rows that, like the real API, never returns more than `cap` at once. */
function table(total: number, cap = 1000) {
  const asked: Array<[number, number]> = [];
  const page = async (from: number, to: number) => {
    asked.push([from, to]);
    const end = Math.min(to + 1, total, from + cap);
    return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null };
  };
  return { asked, page };
}

describe('fetchAllRows', () => {
  it('reads past the 1000-row limit and stops at the first short page', async () => {
    const { asked, page } = table(2300);
    const rows = await fetchAllRows(page, { maxRows: 10_000 });
    expect(rows).toHaveLength(2300);
    expect(new Set(rows).size).toBe(2300);
    expect(asked).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it('never asks beyond maxRows', async () => {
    const { asked, page } = table(5000);
    expect(await fetchAllRows(page, { maxRows: 1500 })).toHaveLength(1500);
    expect(asked).toEqual([[0, 999], [1000, 1499]]);
  });

  it('fails when any page fails, instead of returning part of the rows', async () => {
    const { page } = table(2300);
    const failing = async (from: number, to: number) =>
      from === 1000 ? { data: null, error: { message: 'connection lost' } } : page(from, to);
    await expect(fetchAllRows(failing, { maxRows: 10_000 })).rejects.toThrow('connection lost');
  });
});
