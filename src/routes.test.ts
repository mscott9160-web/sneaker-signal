import { describe, expect, it } from "vitest";
import vercel from "../vercel.json";
import { getRoute, routePaths } from "./routes";

describe("routes", () => {
  it("matches whole paths, with or without a trailing slash", () => {
    expect(getRoute("/")).toBe("home");
    expect(getRoute("/editor/")).toBe("editor");
    expect(getRoute("/settings/notifications")).toBe("notifications");
    expect(getRoute("/privacy")).toBe("privacy");
    expect(getRoute("/terms")).toBe("terms");
    expect(getRoute("/editorial")).toBe("home");
  });

  it("serves every page path in production", () => {
    const served = vercel.rewrites.map((rewrite) => rewrite.source);
    expect(["/", ...served].sort()).toEqual(Object.values(routePaths).sort());
  });
});
