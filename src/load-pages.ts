export type Page<T> = { data: T[] | null; error: string | null };

/** Reads pages until one comes back short, so no row is left out. Stops at `maxPages`. */
export async function loadAllPages<T>(
  fetchPage: (from: number, to: number) => Promise<Page<T>>,
  pageSize: number,
  maxPages = 100,
): Promise<Page<T>> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const result = await fetchPage(from, from + pageSize - 1);
    if (result.error) return { data: null, error: result.error };
    const data = result.data ?? [];
    rows.push(...data);
    if (data.length < pageSize) return { data: rows, error: null };
  }
  return { data: null, error: `There are more than ${maxPages * pageSize} releases to load.` };
}
