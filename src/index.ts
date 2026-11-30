/**
 * Public API for embedding the Rakuten MCP server.
 *
 * Hosts that do not shell out to the CLI import the server factory, the HTTP
 * transport, and the catalog client from this module.
 *
 * @packageDocumentation
 */

export { RakutenClient, parseStoreRef, type RakutenClientOptions } from "./rakuten/client.js";
export { RakutenError, type RakutenErrorCode } from "./rakuten/errors.js";
export { parseCatalog, slugFromShopUrl } from "./rakuten/parse.js";
export type { Category, CatalogPage, Store, StorePage, StoreReward } from "./rakuten/types.js";
export { startHttpServer, type HttpServerOptions, type RunningHttpServer } from "./http.js";
export { createRakutenServer, clientFromEnv, type RakutenServerOptions } from "./server.js";
export { CATALOG_URL, NOTICE, SERVER_NAME, USER_AGENT, VERSION } from "./version.js";
