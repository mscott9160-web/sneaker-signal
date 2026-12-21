import { describe, expect, it } from "vitest";
import { chunk, deliveryKey, fetchAll, fetchByIds } from "./paging";

describe("reminder paging", () => {
  it("keeps reading until a page is short", async () => {
    const rows = Array.from({ length: 5 }, (_, index) => index);
    const calls: number[][] = [];
    const result = await fetchAll(async (from, to) => {
      calls.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    }, 2);
    expect(result).toEqual({ data: rows, error: null });
    expect(calls).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
  });

  it("asks once more when the last page is exactly full, and stops on an error", async () => {
    let calls = 0;
    const full = await fetchAll(async (from) => {
      calls++;
      return { data: from === 0 ? [1, 2] : [], error: null };
    }, 2);
    expect(full.data).toEqual([1, 2]);
    expect(calls).toBe(2);
    const failed = await fetchAll(async () => ({ data: null, error: new Error("down") }));
    expect(failed.data).toEqual([]);
    expect(failed.error).toBeInstanceOf(Error);
  });

  it("looks ids up in groups and fails the whole read on any error", async () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    const ids = Array.from({ length: 450 }, (_, index) => `id${index}`);
    const groups: number[] = [];
    const ok = await fetchByIds(ids, async (group) => {
      groups.push(group.length);
      return { data: group, error: null };
    });
    expect(groups).toEqual([200, 200, 50]);
    expect(ok.data).toHaveLength(450);
    const bad = await fetchByIds(ids, async (group) => ({
      data: group,
      error: group[0] === "id200" ? "down" : null,
    }));
    expect(bad).toEqual({ data: [], error: "down" });
  });

  it("matches a stored delivery whatever the timestamp format", () => {
    expect(deliveryKey("u", "r", 24, "2026-09-12T14:00:00+00:00")).toBe(
      deliveryKey("u", "r", 24, "2026-09-12T14:00:00.000Z"),
    );
  });
});
