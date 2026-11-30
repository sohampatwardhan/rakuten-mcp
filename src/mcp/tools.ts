/**
 * MCP tools for the public Rakuten cash back catalog.
 *
 * Every tool is read-only. None of them sign in or activate an offer.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { RakutenClient } from "../rakuten/client.js";
import type { Category, Store, StorePage } from "../rakuten/types.js";
import { CATALOG_URL, NOTICE } from "../version.js";
import { asToolError, toolText } from "./result.js";

/**
 * Hints advertised on every tool. The server only reads public catalog data.
 */
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

/**
 * Page size shared by the list and search tools. One topic page is 36 stores.
 */
const limitSchema = z
  .number()
  .int()
  .min(1)
  .max(36)
  .optional()
  .describe("Maximum stores to return. Default is 8 for search and 10 for lists. Maximum 36, which is one catalog page.");

/**
 * Opaque cursor from a previous result's `next_cursor`.
 */
const cursorSchema = z
  .string()
  .optional()
  .describe("next_cursor from a previous full page. Omit to start at the first page.");

/**
 * Registers the catalog tools.
 *
 * Each handler catches failures and returns them with {@link asToolError}.
 *
 * @param server - MCP server that will own the tools.
 * @param client - Rakuten client shared by every tool.
 */
export function registerRakutenTools(server: McpServer, client: RakutenClient): void {
  server.registerTool(
    "search_stores",
    {
      title: "Search Rakuten stores",
      description:
        "Search public Rakuten cash back by store name. Matches a case-insensitive substring (term:nike finds Nike, term:ray finds Ray-Ban). Returns the shop URL, current and previous reward text, and the structured amount and type. Rates are signed-out public figures and can change. This does not activate an offer. For the highest rates regardless of name, use list_top_cashback. For one category, use list_category.",
      inputSchema: {
        query: z.string().min(1).max(80).describe("Store name or part of it, such as nike or kate spade."),
        limit: limitSchema,
        cursor: cursorSchema,
      },
      annotations,
    },
    async (args) => {
      try {
        const page = await client.searchStores(args.query, args.limit, args.cursor);
        return toolText(
          `${page.stores.length} store${page.stores.length === 1 ? "" : "s"} matching "${args.query.trim()}". ${page.hasMore ? "More matches may be on the next page." : ""} ${NOTICE}`,
          pagePayload(page, { query: args.query.trim(), category: null }),
        );
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "get_store",
    {
      title: "Get one Rakuten store",
      description:
        "Get one public Rakuten store by name, shop slug, /shop/<slug> path, or https://www.rakuten.com/shop/<slug> URL. A numeric merchant id works only after search_stores, list_top_cashback, or list_category has already returned that store in this process. Ids are not a server-side filter. Returns the shop URL and cash back. This does not activate an offer.",
      inputSchema: {
        store: z
          .string()
          .min(1)
          .max(200)
          .describe('Store name, slug, or shop URL, such as "Nike" or "https://www.rakuten.com/shop/nike".'),
      },
      annotations,
    },
    async (args) => {
      try {
        const store = await client.getStore(args.store);
        return toolText(`${store.name}: ${store.cash_back}. ${NOTICE}`, {
          notice: NOTICE,
          catalog_url: CATALOG_URL,
          store,
        });
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "list_top_cashback",
    {
      title: "List top Rakuten cash back",
      description:
        "List stores in Rakuten's public cash-back order (highest first). The order is the catalog's cashback_desc sort, which mixes percentage and fixed-dollar rewards the way the all-stores page does. Returns shop URLs. Pass next_cursor to read the next full page. This does not activate an offer.",
      inputSchema: {
        limit: limitSchema,
        cursor: cursorSchema,
      },
      annotations,
    },
    async (args) => {
      try {
        const page = await client.listTop(args.limit, args.cursor);
        return toolText(`${page.stores.length} stores with the highest public cash back. ${NOTICE}`, pagePayload(page, { query: null, category: null }));
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "list_category",
    {
      title: "List a Rakuten category",
      description:
        "List public Rakuten stores in one category, in cash-back order. Pass a category name (Clothing) or id (2) from list_categories. Category and name search are separate: the catalog ignores a combined category|term filter. Returns shop URLs. This does not activate an offer.",
      inputSchema: {
        category: z.string().min(1).max(80).describe('Category name or id, such as "Clothing" or "2".'),
        limit: limitSchema,
        cursor: cursorSchema,
      },
      annotations,
    },
    async (args) => {
      try {
        const page = await client.listCategory(args.category, args.limit, args.cursor);
        const label = page.category?.name ?? args.category;
        return toolText(`${page.stores.length} ${label} stores. ${NOTICE}`, pagePayload(page, { query: null, category: page.category }));
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "list_categories",
    {
      title: "List Rakuten store categories",
      description:
        "List the public Rakuten all-stores categories and the ids list_category accepts. All has an empty id and means the unfiltered catalog; use list_top_cashback for that. This does not activate an offer.",
      inputSchema: {},
      annotations,
    },
    async () => {
      try {
        const categories = await client.listCategories();
        return toolText(`${categories.length} categories. ${NOTICE}`, {
          notice: NOTICE,
          catalog_url: CATALOG_URL,
          categories: categories.map(categoryJson),
        });
      } catch (error) {
        return asToolError(error);
      }
    },
  );
}

/**
 * JSON body shared by the paged store tools.
 *
 * @param page - Limited store page.
 * @param extra - Query and category to echo back.
 * @returns A compact payload with the catalog URL, cursors, and stores.
 */
function pagePayload(page: StorePage, extra: { query: string | null; category: Category | null }) {
  return {
    notice: NOTICE,
    catalog_url: CATALOG_URL,
    query: extra.query,
    category: extra.category ? categoryJson(extra.category) : null,
    sort: "cashback_desc",
    returned: page.stores.length,
    has_more: page.hasMore,
    next_cursor: page.nextCursor,
    stores: page.stores.map(storeJson),
  };
}

/**
 * Copies a category into the tool payload.
 *
 * @param category - Catalog category.
 * @returns Id and name.
 */
function categoryJson(category: Category): { id: string; name: string } {
  return { id: category.id, name: category.name };
}

/**
 * Copies a store into the tool payload.
 *
 * The fields are already compact. This function exists so a future field on
 * {@link Store} is not returned from a tool until it is listed here.
 *
 * @param store - Catalog store.
 * @returns The public store fields.
 */
function storeJson(store: Store): Store {
  return {
    merchant_id: store.merchant_id,
    name: store.name,
    cash_back: store.cash_back,
    previous_cash_back: store.previous_cash_back,
    reward: store.reward,
    url: store.url,
    slug: store.slug,
    logo: store.logo,
  };
}
