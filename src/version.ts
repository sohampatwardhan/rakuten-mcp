/**
 * Identity strings shared by the CLI, the MCP server, and the Rakuten client.
 */

import { createRequire } from "node:module";

/**
 * CommonJS require bound to this module's URL.
 *
 * @remarks
 * The package does not enable JSON module imports. `createRequire` is how the
 * ESM build reads the `version` field from `package.json`.
 */
const require = createRequire(import.meta.url);

/**
 * Version string copied from this package's `package.json`.
 */
export const VERSION = (require("../package.json") as { version: string }).version;

/**
 * `User-Agent` header sent on Rakuten catalog requests.
 */
export const USER_AGENT = `rakuten-mcp/${VERSION} (+https://github.com/sohampatwardhan/rakuten-mcp)`;

/**
 * Server name reported to MCP clients during initialization.
 */
export const SERVER_NAME = "rakuten-mcp";

/**
 * Public all-stores page. Catalog rows come from the topic API, which serves
 * the same first page without the account payload embedded in this HTML.
 */
export const CATALOG_URL = "https://www.rakuten.com/f/allstores";

/**
 * Short notice included with tool results.
 */
export const NOTICE =
  "Public signed-out Rakuten rates. They can change. This server cannot sign in or activate an offer.";
