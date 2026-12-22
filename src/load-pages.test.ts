import { describe, expect, it } from "vitest";
import { loadAllPages } from "./load-pages";

const table = Array.from({ length: 450 }, (_, i) => i);
const fromTable = (rows: number[]) => async (from: number, to: number) => ({
  data: rows.slice(from, to + 1),
  error: null,
});

describe("loading every page", () => {
  it("returns every row, past the first page", async () => {
    const result = await loadAllPages(fromTable(table), 200);
    expect(result).toEqual({ data: table, error: null });
  });

  it("asks once more when the last page is exactly full", async () => {
    const asked: number[] = [];
    const rows = table.slice(0, 400);
    const result = await loadAllPages(async (from, to) => {
      asked.push(from);
      return fromTable(rows)(from, to);
    }, 200);
    expect(result.data).toHaveLength(400);
    expect(asked).toEqual([0, 200, 400]);
  });

  it("returns an empty list when there is nothing", async () => {
    expect(await loadAllPages(fromTable([]), 200)).toEqual({ data: [], error: null });
  });

  it("stops with the error when a page fails", async () => {
    const result = await loadAllPages(
      async (from) =>
        from === 200 ? { data: null, error: "timeout" } : fromTable(table)(from, from + 199),
      200,
    );
    expect(result).toEqual({ data: null, error: "timeout" });
  });

  it("refuses to load forever", async () => {
    const full = async () => ({ data: Array(10).fill(0), error: null });
    const result = await loadAllPages(full, 10, 3);
    expect(result).toEqual({ data: null, error: "There are more than 30 releases to load." });
  });
});
