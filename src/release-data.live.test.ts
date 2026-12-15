import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoReleases, loadReleases, type DatabaseRelease } from "./release-data";

const { order } = vi.hoisted(() => ({ order: vi.fn() }));

vi.mock("./supabase-client", () => {
  const query = { select: () => query, eq: () => query, order };
  return { supabase: { from: () => query } };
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
  error: "Live releases are unavailable. Showing the demo catalog.",
  provenance: "demo",
};

describe("loadReleases with Supabase configured", () => {
  beforeEach(() => {
    order.mockReset();
  });

  it("labels the result and every release as live when Supabase returns rows", async () => {
    order.mockResolvedValue({ data: [row], error: null });

    const result = await loadReleases();

    expect(result.provenance).toBe("live");
    expect(result.error).toBeNull();
    expect(result.releases.map(({ id, provenance }) => ({ id, provenance }))).toEqual([
      { id: row.id, provenance: "live" },
    ]);
  });

  it("shows an empty live catalog as live and empty, never as demo releases", async () => {
    order.mockResolvedValue({ data: [], error: null });

    expect(await loadReleases()).toEqual({ releases: [], error: null, provenance: "live" });
  });

  it("falls back to the labeled demo catalog when Supabase returns an error", async () => {
    order.mockResolvedValue({ data: null, error: { message: "permission denied" } });

    expect(await loadReleases()).toEqual(demoFallback);
  });

  it("falls back to the labeled demo catalog when the request throws", async () => {
    order.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await loadReleases()).toEqual(demoFallback);
  });

  it("falls back entirely to demo when a live row cannot be mapped", async () => {
    order.mockResolvedValue({
      data: [row, { ...row, id: "bad-row", release_timezone: "Not/AZone" }],
      error: null,
    });

    expect(await loadReleases()).toEqual(demoFallback);
  });

  it("labels every demo release as demo", () => {
    expect(new Set(demoReleases.map((release) => release.provenance))).toEqual(new Set(["demo"]));
  });
});
