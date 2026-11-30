import { describe, expect, it } from "vitest";
import { TtlCache } from "../src/rakuten/cache.js";

describe("TtlCache", () => {
  it("expires entries and evicts the oldest", () => {
    let now = 1_000;
    const cache = new TtlCache<string>(2, () => now);
    cache.set("a", "alpha", 50);
    cache.set("b", "beta", 50);
    expect(cache.get("a")).toBe("alpha");
    cache.set("c", "gamma", 50);
    expect(cache.get("b")).toBeUndefined();
    now = 1_060;
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("c")).toBeUndefined();
  });

  it("does not store a non-positive ttl", () => {
    const cache = new TtlCache<string>(4, () => 0);
    cache.set("a", "alpha", 0);
    expect(cache.size).toBe(0);
  });
});
