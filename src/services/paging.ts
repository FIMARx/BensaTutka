interface Page<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * The API cuts every answer at 1000 rows without saying so, so longer lists are read page by page.
 * The query needs a stable order, or rows can be skipped between pages.
 */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<Page<T>>,
  { pageSize = 1000, maxRows }: { pageSize?: number; maxRows: number }
): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < maxRows) {
    const from = rows.length;
    const to = Math.min(from + pageSize, maxRows) - 1;
    const { data, error } = await page(from, to);
    if (error) throw new Error(error.message);
    if (data) rows.push(...data);
    if (!data || data.length <= to - from) break;
  }
  return rows;
}
