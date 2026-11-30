import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createRakutenServer } from "../src/server.js";
import { fixture, mockClient } from "./helpers.js";

interface ToolResult {
  content?: { type: string; text?: string }[];
  isError?: boolean;
}

async function connect() {
  const backend = mockClient({
    "": fixture("topic-page1.json"),
    "term:nike": fixture("topic-term-nike.json"),
    "term:ray": fixture("topic-term-ray.json"),
    "category:2": fixture("topic-category-clothing.json"),
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createRakutenServer({ client: backend.client });
  await server.connect(serverTransport);
  const mcp = new Client({ name: "rakuten-mcp-test", version: "0.0.0" });
  await mcp.connect(clientTransport);
  return {
    mcp,
    requests: backend.requests,
    async close() {
      await mcp.close();
      await server.close();
    },
  };
}

function text(result: ToolResult): string {
  return result.content?.find((item) => item.type === "text")?.text ?? "";
}

describe("MCP tools", () => {
  it("lists the catalog tools and returns fixture stores", async () => {
    const { mcp, requests, close } = await connect();
    try {
      expect(mcp.getServerVersion()?.name).toBe("rakuten-mcp");
      const listed = await mcp.listTools();
      expect(listed.tools.map((tool) => tool.name).sort()).toEqual([
        "get_store",
        "list_categories",
        "list_category",
        "list_top_cashback",
        "search_stores",
      ]);
      for (const tool of listed.tools) {
        expect(tool.annotations?.readOnlyHint).toBe(true);
        expect(tool.annotations?.destructiveHint).toBe(false);
      }

      const search = (await mcp.callTool({
        name: "search_stores",
        arguments: { query: "nike", limit: 5 },
      })) as ToolResult;
      expect(search.isError).toBeFalsy();
      expect(text(search)).toContain("https://www.rakuten.com/shop/nike");
      expect(text(search)).toContain('"merchant_id": "9528"');
      expect(text(search)).toContain("cannot sign in or activate an offer");

      const store = (await mcp.callTool({
        name: "get_store",
        arguments: { store: "https://www.rakuten.com/shop/nike" },
      })) as ToolResult;
      expect(store.isError).toBeFalsy();
      expect(text(store)).toContain('"slug": "nike"');

      const top = (await mcp.callTool({
        name: "list_top_cashback",
        arguments: { limit: 1 },
      })) as ToolResult;
      expect(top.isError).toBeFalsy();
      expect(text(top)).toContain("Coveron (formerly NordProtect)");
      expect(text(top)).toContain('"has_more": true');
      expect(text(top)).toContain('"next_cursor": null');

      const categories = (await mcp.callTool({
        name: "list_categories",
        arguments: {},
      })) as ToolResult;
      expect(categories.isError).toBeFalsy();
      expect(text(categories)).toContain('"name": "Clothing"');
      expect(text(categories)).toContain('"id": "2"');

      const clothing = (await mcp.callTool({
        name: "list_category",
        arguments: { category: "Clothing", limit: 5 },
      })) as ToolResult;
      expect(clothing.isError).toBeFalsy();
      expect(text(clothing)).toContain("Stuart Weitzman");
      expect(text(clothing)).toContain("https://www.rakuten.com/shop/stuartweitzman");

      const missing = (await mcp.callTool({
        name: "get_store",
        arguments: { store: "ray" },
      })) as ToolResult;
      expect(missing.isError).toBe(true);
      expect(text(missing)).toContain("Ray-Ban");

      const urls = requests.map((request) => request.url);
      expect(urls.every((url) => url.includes("/feedapi/v1/regions/USA/topic"))).toBe(true);
      expect(urls.some((url) => url.includes("account") || url.includes("login"))).toBe(false);
    } finally {
      await close();
    }
  });
});
