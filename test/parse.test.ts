import { describe, expect, it } from "vitest";
import { parseCatalog } from "../src/rakuten/parse.js";
import { RakutenError } from "../src/rakuten/errors.js";
import { fixture } from "./helpers.js";

describe("parseCatalog", () => {
  it("reads the first SSR-equivalent page", () => {
    const page = parseCatalog(fixture("topic-page1.json"));
    expect(page.stores).toHaveLength(2);
    expect(page.stores[0]).toMatchObject({
      merchant_id: "25033",
      name: "Coveron (formerly NordProtect)",
      cash_back: "100% Cash Back",
      previous_cash_back: "was 20%",
      url: "https://www.rakuten.com/shop/nordprotect",
      slug: "nordprotect",
      reward: { amount: 100, type: "Percentage", tiered: false, up_to: false },
    });
    expect(page.stores[0]?.logo).toContain("static.rakuten.com");
    expect(page.pageInfo.hasNextPage).toBe(true);
    expect(page.pageInfo.endCursor).toBe("dG9waWMxNjg2Ny0zNi0zNQ==");
    expect(page.categories.find((category) => category.name === "Clothing")).toEqual({
      id: "2",
      name: "Clothing",
    });
    expect(page.categories.find((category) => category.name === "All")?.id).toBe("");
  });

  it("reads a fixed-dollar reward", () => {
    const page = parseCatalog(fixture("topic-fixed.json"));
    expect(page.stores[0]).toMatchObject({
      name: "Amazon Business",
      cash_back: "$50 Cash Back",
      previous_cash_back: "was $10",
      reward: { amount: 50, type: "Fixed", tiered: true, up_to: false, text: "$50.00 Cash Back" },
    });
  });

  it("reads a term search page", () => {
    const page = parseCatalog(fixture("topic-term-ray.json"));
    expect(page.stores.map((store) => store.name)).toEqual([
      "Ray-Ban",
      "Caliray",
      "Raymour & Flanigan",
      "Felix Gray",
    ]);
    expect(page.pageInfo.hasNextPage).toBe(false);
    expect(page.stores[0]?.reward?.up_to).toBe(true);
  });

  it("rejects a body with no topic", () => {
    expect(() => parseCatalog({ data: { viewer: {} } })).toThrow(RakutenError);
  });
});
