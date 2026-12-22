import { describe, expect, it, vi } from "vitest";
import { handleUnsubscribe } from "./handler";

const token = "6b268f63-a779-4d73-8b83-cc573b30beb9";
const at = (method: string, query = `?token=${token}`) =>
  new Request(`https://x.supabase.co/functions/v1/unsubscribe${query}`, { method });

describe("one-click unsubscribe", () => {
  it("unsubscribes on POST", async () => {
    const run = vi.fn(async () => ({ error: null }));
    const response = await handleUnsubscribe(at("POST"), run);
    expect(response.status).toBe(200);
    expect(run).toHaveBeenCalledWith(token);
  });

  it("never unsubscribes when a link is only opened", async () => {
    const run = vi.fn(async () => ({ error: null }));
    expect((await handleUnsubscribe(at("GET"), run)).status).toBe(405);
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a malformed token, and reports a database failure", async () => {
    const run = vi.fn(async () => ({ error: null }));
    expect((await handleUnsubscribe(at("POST", "?token=nope"), run)).status).toBe(400);
    expect(run).not.toHaveBeenCalled();
    const failing = vi.fn(async () => ({ error: new Error("down") }));
    expect((await handleUnsubscribe(at("POST"), failing)).status).toBe(503);
  });
});
