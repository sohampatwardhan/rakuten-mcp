/**
 * Fixture loader and a fetch double for catalog tests.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RakutenClient } from "../src/rakuten/client.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

/**
 * Reads a recorded topic response.
 *
 * @param name - File name under `test/fixtures`.
 * @returns Parsed JSON.
 */
export function fixture(name: string): unknown {
  return JSON.parse(readFileSync(join(fixtureDir, name), "utf8")) as unknown;
}

/**
 * One recorded request from {@link mockClient}.
 */
export interface RecordedRequest {
  /**
   * Absolute URL passed to fetch.
   */
  url: string;

  /**
   * Headers actually set on the request.
   */
  headers: Headers;
}

/**
 * A client whose fetch reads fixtures and records calls.
 *
 * @param routes - Map from the `filter` query value (or `""` for an unfiltered page) to a fixture body.
 * @returns The client, the recorded requests, and how many times fetch ran.
 */
export function mockClient(routes: Record<string, unknown>): {
  client: RakutenClient;
  requests: RecordedRequest[];
} {
  const requests: RecordedRequest[] = [];
  const client = new RakutenClient({
    minIntervalMs: 0,
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      requests.push({ url: String(url), headers });
      const filter = new URL(String(url)).searchParams.get("filter") ?? "";
      const body = routes[filter];
      if (!body) {
        return new Response(JSON.stringify({ data: { viewer: { topic: { items: { edges: [] }, topicData: {} } } } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
  return { client, requests };
}
