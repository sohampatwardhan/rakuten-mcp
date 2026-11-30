import { describe, expect, it } from "vitest";
import { RakutenClient } from "../src/rakuten/client.js";
import { RakutenError } from "../src/rakuten/errors.js";
import { fixture, mockClient } from "./helpers.js";

const routes = {
  "": fixture("topic-page1.json"),
  "term:nike": fixture("topic-term-nike.json"),
  "term:Nike": fixture("topic-term-nike.json"),
  "term:ray": fixture("topic-term-ray.json"),
  "term:kate spade": fixture("topic-page1.json"),
  "category:2": fixture("topic-category-clothing.json"),
  "term:nordprotect": fixture("topic-page1.json"),
};

function client() {
  return mockClient(routes);
}

describe("RakutenClient", () => {
  it("sends the platform header and caches the response", async () => {
    const { client: rakuten, requests } = client();
    const first = await rakuten.searchStores("nike", 5);
    const second = await rakuten.searchStores("nike", 5);
    expect(first.stores[0]?.name).toBe("Nike");
    expect(first.stores[0]?.url).toBe("https://www.rakuten.com/shop/nike");
    expect(second.stores).toEqual(first.stores);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toContain("/feedapi/v1/regions/USA/topic?");
    expect(requests[0]?.url).toContain("topicId=16867");
    expect(requests[0]?.url).toContain("sort=cashback_desc");
    expect(requests[0]?.url).toContain("filter=term:nike");
    expect(requests[0]?.headers.get("x-platform")).toBe("DESKTOP_WEB");
    expect(requests[0]?.headers.get("user-agent")).toContain("rakuten-mcp/");
    expect(requests[0]?.headers.get("user-agent")).toContain("github.com/sohampatwardhan/rakuten-mcp");
    expect(requests[0]?.headers.get("cookie")).toBeNull();
    expect(requests[0]?.headers.get("authorization")).toBeNull();
  });

  it("encodes spaces in a term and refuses a pipe", async () => {
    const { client: rakuten, requests } = client();
    await rakuten.searchStores("kate   spade");
    expect(requests[0]?.url).toContain("filter=term:kate%20spade");
    await expect(rakuten.searchStores("nike|2")).rejects.toBeInstanceOf(RakutenError);
    expect(requests).toHaveLength(1);
  });

  it("lists top rates and a category without combining filters", async () => {
    const { client: rakuten, requests } = client();
    const top = await rakuten.listTop(2);
    expect(top.stores.map((store) => store.merchant_id)).toEqual(["25033", "15557"]);
    expect(top.hasMore).toBe(true);
    expect(top.nextCursor).toBe("dG9waWMxNjg2Ny0zNi0zNQ==");
    const clothing = await rakuten.listCategory("Clothing", 10);
    expect(clothing.category).toEqual({ id: "2", name: "Clothing" });
    expect(clothing.stores[0]?.name).toBe("Stuart Weitzman");
    expect(clothing.stores[0]?.reward).toMatchObject({ amount: 25, type: "Percentage" });
    const urls = requests.map((request) => request.url);
    expect(urls.some((url) => url.includes("filter=category:2|"))).toBe(false);
    expect(urls.some((url) => url.includes("category%3A"))).toBe(false);
    expect(urls.filter((url) => url.includes("filter=category:2"))).toHaveLength(1);
  });

  it("resolves a shop URL and a cached merchant id", async () => {
    const { client: rakuten, requests } = client();
    const byUrl = await rakuten.getStore("https://www.rakuten.com/shop/nike");
    expect(byUrl.merchant_id).toBe("9528");
    expect(byUrl.cash_back).toContain("Cash Back");
    const byId = await rakuten.getStore("9528");
    expect(byId.name).toBe("Nike");
    expect(requests).toHaveLength(1);
    await expect(rakuten.getStore("999999")).rejects.toThrow(/local cache/);
    await expect(rakuten.getStore("ray")).rejects.toThrow(/Candidates/);
    await expect(rakuten.getStore("https://example.com/shop/nike")).rejects.toThrow(/rakuten.com/);
  });

  it("does not follow redirects or retry a 400", async () => {
    let calls = 0;
    const rakuten = new RakutenClient({
      minIntervalMs: 0,
      fetch: async () => {
        calls += 1;
        return new Response("no", { status: calls === 1 ? 302 : 400, headers: { location: "/login" } });
      },
    });
    await expect(rakuten.listTop(1)).rejects.toThrow(/Refusing to follow/);
    expect(calls).toBe(1);
    await expect(rakuten.listTop(1)).rejects.toThrow(/HTTP 400/);
    expect(calls).toBe(2);
  });

  it("retries a 500 and then parses the fixture", async () => {
    let calls = 0;
    const body = fixture("topic-term-nike.json");
    const rakuten = new RakutenClient({
      minIntervalMs: 0,
      fetch: async () => {
        calls += 1;
        if (calls < 3) return new Response("busy", { status: 503 });
        return new Response(JSON.stringify(body), { status: 200 });
      },
    });
    const page = await rakuten.searchStores("nike");
    expect(page.stores[0]?.name).toBe("Nike");
    expect(calls).toBe(3);
  });

  it("keeps catalog requests one at a time", async () => {
    let active = 0;
    let maxActive = 0;
    const rakuten = new RakutenClient({
      minIntervalMs: 1000,
      now: () => 0,
      sleep: async () => undefined,
      fetch: async (url) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await Promise.resolve();
        active -= 1;
        const filter = new URL(String(url)).searchParams.get("filter") ?? "";
        const body = routes[filter as keyof typeof routes] ?? routes[""];
        return new Response(JSON.stringify(body), { status: 200 });
      },
    });
    await Promise.all([rakuten.searchStores("nike"), rakuten.searchStores("ray")]);
    expect(maxActive).toBe(1);
  });

  it("rejects a base URL with credentials", () => {
    expect(() => new RakutenClient({ baseUrl: "https://user:pass@www.rakuten.com" })).toThrow(RakutenError);
  });
});
