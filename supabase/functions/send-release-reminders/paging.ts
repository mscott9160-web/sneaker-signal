/** The API returns at most 1,000 rows per request, so reminder reads go page by page. */
export const PAGE_SIZE = 1000;

/** A long id list would make the request address too long, so lookups go in groups. */
export const ID_CHUNK_SIZE = 200;

type Page<T> = { data: T[] | null; error: unknown };

/** Reads every page. `fetchPage(from, to)` must apply a stable order and `.range(from, to)`. */
export async function fetchAll<T>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T>>,
  pageSize = PAGE_SIZE,
): Promise<{ data: T[]; error: unknown }> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { data: [], error };
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return { data: rows, error: null };
  }
}

export function chunk<T>(items: T[], size = ID_CHUNK_SIZE): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < items.length; start += size)
    groups.push(items.slice(start, start + size));
  return groups;
}

/** Runs a lookup for each group of ids and joins the results. Any error fails the whole read. */
export async function fetchByIds<T>(
  ids: string[],
  fetchGroup: (group: string[]) => Promise<{ data: T[]; error: unknown }>,
): Promise<{ data: T[]; error: unknown }> {
  const rows: T[] = [];
  for (const group of chunk(ids)) {
    const { data, error } = await fetchGroup(group);
    if (error) return { data: [], error };
    rows.push(...data);
  }
  return { data: rows, error: null };
}

/** One key per planned reminder, matching the delivery table's unique key. */
export function deliveryKey(
  userId: string,
  releaseId: string,
  hours: number,
  scheduledFor: string,
) {
  return `${userId}|${releaseId}|${hours}|${new Date(scheduledFor).toISOString()}`;
}
