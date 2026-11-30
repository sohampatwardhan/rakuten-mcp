import { describe, expect, it } from "vitest";
import { startHttpServer } from "../src/http.js";
import { RakutenClient } from "../src/rakuten/client.js";

describe("HTTP transport", () => {
  it("serves health and 404 without calling Rakuten", async () => {
    let calls = 0;
    const client = new RakutenClient({
      minIntervalMs: 0,
      fetch: async () => {
        calls += 1;
        return new Response("{}", { status: 200 });
      },
    });
    const running = await startHttpServer({ host: "127.0.0.1", port: 0, client });
    try {
      const health = await fetch(running.url.replace(/\/mcp$/, "/health"));
      expect(health.status).toBe(200);
      expect(await health.text()).toBe("ok");
      const missing = await fetch(running.url.replace(/\/mcp$/, "/account"));
      expect(missing.status).toBe(404);
      expect(calls).toBe(0);
    } finally {
      await running.close();
    }
  });
});
