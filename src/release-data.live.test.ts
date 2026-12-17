import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoReleases, loadReleases, type DatabaseRelease } from "./release-data";

const { current, past, filters } = vi.hoisted(() => ({
  current: vi.fn(),
  past: vi.fn(),
  filters: [] as string[],
}));

// Each query resolves when awaited. A limit marks it as the one for past releases.
vi.mock("./supabase-client", () => {
  const builder = () => {
    let isPast = false;
    const query = {
      select: () => query,
      eq: () => query,
      or: (filter: string) => (filters.push(filter), query),
      lt: () => query,
      neq: () => query,
      order: () => query,
      limit: () => ((isPast = true), query),
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
        Promise.resolve()
          .then(() => (isPast ? past() : current()))
          .then(resolve, reject),
    };
    return query;
  };
  return { supabase: { from: builder } };
});

const row: DatabaseRelease = {
  id: "7d1f3c0e-0000-4000-8000-000000000001",
  release_at: "2027-01-15T15:00:00Z",
  retail_price: 185,
  currency: "USD",
  status: "confirmed",
  release_timezone: "America/New_York",
  launch_type: "online",
  last_verified_at: "2027-01-10T12:00:00Z",
  published_at: "2027-01-10T13:00:00Z",
  products: {
    name: "Live Test Shoe",
    colorway: null,
    image_url: null,
    brands: { name: "Nike" },
  },
  retailer_launches: [],
  release_sources: [],
};

const demoFallback = {
  releases: demoReleases,
  error: "Live releases could not be loaded, so these are examples.",
  provenance: "demo",
};

describe("loadReleases with Supabase configured", () => {
  beforeEach(() => {
    current.mockReset();
    past.mockReset().mockResolvedValue({ data: [], error: null });
    filters.length = 0;
  });

  it("labels the result and every release as live when Supabase returns rows", async () => {
    current.mockResolvedValue({ data: [row], error: null });

    const result = await loadReleases();

    expect(result.provenance).toBe("live");
    expect(result.error).toBeNull();
    expect(result.releases.map(({ id, provenance }) => ({ id, provenance }))).toEqual([
      { id: row.id, provenance: "live" },
    ]);
  });

  it("shows an empty live catalog as live and empty, never as demo releases", async () => {
    current.mockResolvedValue({ data: [], error: null });

    expect(await loadReleases()).toEqual({ releases: [], error: null, provenance: "live" });
  });

  it("falls back to the labeled demo catalog when Supabase returns an error", async () => {
    current.mockResolvedValue({ data: null, error: { message: "permission denied" } });

    expect(await loadReleases()).toEqual(demoFallback);
  });

  it("falls back to the labeled demo catalog when the request throws", async () => {
    current.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await loadReleases()).toEqual(demoFallback);
  });

  it("falls back entirely to demo when a live row cannot be mapped", async () => {
    current.mockResolvedValue({
      data: [row, { ...row, id: "bad-row", release_timezone: "Not/AZone" }],
      error: null,
    });

    expect(await loadReleases()).toEqual(demoFallback);
  });

  it("asks for upcoming and past releases separately, so old ones cannot crowd out new ones", async () => {
    current.mockResolvedValue({ data: [row], error: null });
    past.mockResolvedValue({ data: [{ ...row, id: "old" }], error: null });

    const { releases } = await loadReleases();

    expect(releases.map(({ id }) => id)).toEqual([row.id, "old"]);
    expect(filters[0]).toMatch(/release_at\.is\.null,status\.eq\.postponed$/);
  });

  it("falls back entirely to demo when only the past releases fail", async () => {
    current.mockResolvedValue({ data: [row], error: null });
    past.mockResolvedValue({ data: null, error: { message: "timeout" } });

    expect(await loadReleases()).toEqual(demoFallback);
  });

  it("labels every demo release as demo", () => {
    expect(new Set(demoReleases.map((release) => release.provenance))).toEqual(new Set(["demo"]));
  });
});
