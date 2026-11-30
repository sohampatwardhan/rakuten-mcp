/**
 * MCP server factory for the Rakuten catalog tools.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { RakutenClient, type RakutenClientOptions } from "./rakuten/client.js";
import { registerRakutenTools } from "./mcp/tools.js";
import { SERVER_NAME, VERSION } from "./version.js";

/**
 * Construction options for {@link createRakutenServer}.
 */
export interface RakutenServerOptions {
  /**
   * Rakuten client to use for every tool.
   *
   * @remarks
   * When omitted, {@link clientFromEnv} creates one. An explicit client is
   * how tests inject a mock `fetch`.
   */
  client?: RakutenClient;

  /**
   * Options forwarded to {@link clientFromEnv} when {@link RakutenServerOptions.client | client}
   * is omitted. Ignored when `client` is set.
   */
  clientOptions?: RakutenClientOptions;

  /**
   * MCP server name reported during initialization.
   *
   * @defaultValue {@link SERVER_NAME}
   */
  name?: string;

  /**
   * MCP server version reported during initialization.
   *
   * @defaultValue {@link VERSION}
   */
  version?: string;
}

/**
 * Creates an MCP server with the Rakuten catalog tools registered.
 *
 * @param options - Optional client, name, and version overrides.
 * @returns A server ready for `connect`. The caller supplies stdio, HTTP, or
 * an in-memory transport.
 *
 * @example
 *
 * ```ts
 * const server = createRakutenServer();
 * await server.connect(transport);
 * ```
 */
export function createRakutenServer(options: RakutenServerOptions = {}): McpServer {
  const client = options.client ?? clientFromEnv(options.clientOptions);
  const server = new McpServer({
    name: options.name ?? SERVER_NAME,
    version: options.version ?? VERSION,
  });
  registerRakutenTools(server, client);
  return server;
}

/**
 * Builds a {@link RakutenClient} from process environment variables.
 *
 * Reads `RAKUTEN_API_URL`, `RAKUTEN_MIN_INTERVAL_MS`, `RAKUTEN_CACHE_TTL_MS`,
 * and `RAKUTEN_CACHE`. `RAKUTEN_CACHE=0` disables the memory cache. A
 * non-numeric interval or TTL is ignored and the client default is kept.
 *
 * @param overrides - Options applied after the environment. A field set here
 * replaces the corresponding environment value.
 * @returns A client configured for this process.
 * @throws {@link RakutenError} when `RAKUTEN_API_URL` is not an http(s) URL.
 *
 * @remarks
 * The default origin is `https://www.rakuten.com`. The default gap between
 * requests is one second.
 */
export function clientFromEnv(overrides: RakutenClientOptions = {}): RakutenClient {
  const interval = process.env.RAKUTEN_MIN_INTERVAL_MS;
  const parsedInterval = interval ? Number(interval) : undefined;
  const ttl = process.env.RAKUTEN_CACHE_TTL_MS;
  const parsedTtl = ttl ? Number(ttl) : undefined;
  return new RakutenClient({
    baseUrl: process.env.RAKUTEN_API_URL || undefined,
    minIntervalMs: parsedInterval !== undefined && Number.isFinite(parsedInterval) ? parsedInterval : undefined,
    cacheTtlMs: parsedTtl !== undefined && Number.isFinite(parsedTtl) ? parsedTtl : undefined,
    cache: process.env.RAKUTEN_CACHE === "0" ? false : undefined,
    ...overrides,
  });
}
