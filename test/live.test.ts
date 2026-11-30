import { describe, expect, it } from "vitest";
import { RakutenClient } from "../src/rakuten/client.js";

const enabled = process.env.RAKUTEN_LIVE === "1";

describe.skipIf(!enabled)("live Rakuten catalog", () => {
  const client = new RakutenClient({ minIntervalMs: 1000 });

  it("searches, lists, and fetches one store", async () => {
    const search = await client.searchStores("nike", 5);
    expect(search.stores.some((store) => store.name === "Nike")).toBe(true);
    expect(search.stores[0]?.url).toContain("https://www.rakuten.com/shop/");

    const store = await client.getStore("https://www.rakuten.com/shop/nike");
    expect(store.name).toBe("Nike");
    expect(store.reward?.type).toBeTruthy();

    const top = await client.listTop(3);
    expect(top.stores).toHaveLength(3);
    expect(top.stores[0]?.cash_back).toContain("Cash Back");

    const categories = await client.listCategories();
    expect(categories.some((category) => category.name === "Clothing" && category.id === "2")).toBe(true);

    const clothing = await client.listCategory("Clothing", 2);
    expect(clothing.stores.length).toBeGreaterThan(0);
    expect(clothing.stores[0]?.url).toContain("/shop/");
  }, 30_000);
});
