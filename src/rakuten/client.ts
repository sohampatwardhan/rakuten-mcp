/**
 * Read-only client for the public Rakuten all-stores topic.
 *
 * Search uses `filter=term:`, which is a case-insensitive substring filter.
 * Category pages use `filter=category:<id>` alone. The two filters are never
 * combined: a combined value is ignored or rejected by the API.
 */

import { USER_AGENT } from "../version.js";
import { TtlCache } from "./cache.js";
import { RakutenError } from "./errors.js";
import { RequestGate } from "./gate.js";
import { parseCatalog, slugFromShopUrl } from "./parse.js";
import type { CatalogPage, Category, Store, StorePage } from "./types.js";

/**
 * Topic id of the public all-stores list.
 */
const TOPIC_ID = "16867";

/**
 * Sort used for every catalog request. This is the all-stores default.
 */
const SORT = "cashback_desc";

/**
 * Path of the only endpoint this client calls.
 */
const TOPIC_PATH = "/feedapi/v1/regions/USA/topic";

/**
 * Default gap between catalog requests.
 */
const DEFAULT_INTERVAL_MS = 1000;

/**
 * Default lifetime of a cached topic response.
 */
const DEFAULT_TTL_MS = 30 * 60 * 1000;

/**
 * How many topic pages `get_store` will walk while looking for an exact match.
 */
const GET_STORE_PAGE_CAP = 3;

/**
 * Options for {@link RakutenClient}.
 */
export interface RakutenClientOptions {
  /**
   * Origin of the Rakuten site. Defaults to `https://www.rakuten.com`.
   */
  baseUrl?: string;

  /**
   * Fetch implementation. Defaults to the global `fetch`.
   */
  fetch?: typeof fetch;

  /**
   * Minimum time between catalog requests. Defaults to 1000.
   */
  minIntervalMs?: number;

  /**
   * Cache lifetime in milliseconds. Defaults to 30 minutes.
   */
  cacheTtlMs?: number;

  /**
   * Set false to skip the memory cache. Defaults to true.
   */
  cache?: boolean;

  /**
   * User-Agent sent on every request. Defaults to {@link USER_AGENT}.
   */
  userAgent?: string;

  /**
   * Clock for the cache and the request gate. Defaults to `Date.now`.
   */
  now?: () => number;

  /**
   * Delay used by the request gate. Defaults to `setTimeout`.
   */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * A name, slug, shop URL, or merchant id passed to {@link RakutenClient.getStore}.
 */
interface StoreRef {
  /**
   * Original trimmed input.
   */
  raw: string;

  /**
   * `term:` value to send when this ref is a name, slug, or URL.
   */
  term: string;

  /**
   * Merchant id when the input is all digits.
   */
  merchantId?: string;

  /**
   * Shop slug when the input is a shop URL or `/shop/<slug>` path.
   */
  slug?: string;

  /**
   * Store name when the input is plain text.
   */
  name?: string;
}

/**
 * Fetches and caches public store tiles.
 *
 * @remarks
 * The client never sends cookies, never follows redirects, and never requests
 * anything except the all-stores topic. Account and offer-activation endpoints
 * are out of scope.
 */
export class RakutenClient {
  /**
   * Site origin, with no path and no credentials.
   */
  readonly baseUrl: string;

  /**
   * Fetch used for catalog requests.
   */
  private readonly fetchImpl: typeof fetch;

  /**
   * User-Agent header value.
   */
  private readonly userAgent: string;

  /**
   * Lifetime applied to each cached response.
   */
  private readonly cacheTtlMs: number;

  /**
   * Response cache. Undefined when caching is disabled.
   */
  private readonly cache: TtlCache<unknown> | undefined;

  /**
   * Spacing between upstream requests.
   */
  private readonly gate: RequestGate;

  /**
   * Topic requests already running, keyed by URL, so concurrent callers share one fetch.
   */
  private readonly inflight = new Map<string, Promise<CatalogPage>>();

  /**
   * Stores seen in this process, keyed by merchant id.
   *
   * Used only to turn a merchant id back into a slug. The slug is fetched
   * again so the rate still comes from a cached or fresh topic response.
   */
  private readonly byId = new Map<string, Store>();

  /**
   * @param options - Origin, fetch, cache, and pacing overrides.
   * @throws {@link RakutenError} when `baseUrl` is not an http(s) origin.
   */
  constructor(options: RakutenClientOptions = {}) {
    this.baseUrl = originOf(options.baseUrl ?? "https://www.rakuten.com");
    this.fetchImpl = options.fetch ?? fetch;
    this.userAgent = options.userAgent ?? USER_AGENT;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_TTL_MS;
    const now = options.now ?? Date.now;
    this.cache = options.cache === false ? undefined : new TtlCache<unknown>(200, now);
    this.gate = new RequestGate(options.minIntervalMs ?? DEFAULT_INTERVAL_MS, options.sleep, now);
  }

  /**
   * Searches store names with `filter=term:`.
   *
   * @param query - Substring matched against store names. Case is ignored by Rakuten.
   * @param limit - Maximum stores to return. Defaults to 8. Maximum 36, one topic page.
   * @param cursor - End cursor from a previous full page.
   * @returns The matching page in cash-back order.
   * @throws {@link RakutenError} when the query or cursor is not usable, or the request fails.
   */
  async searchStores(query: string, limit = 8, cursor?: string): Promise<StorePage> {
    const term = assertTerm(query);
    const page = await this.topic({ term, cursor: assertCursor(cursor) });
    return slicePage(page, assertLimit(limit, 8));
  }

  /**
   * Returns the highest public cash back rates.
   *
   * @param limit - Maximum stores. Defaults to 10. Maximum 36.
   * @param cursor - End cursor from a previous full page.
   * @returns A page of the unfiltered catalog in `cashback_desc` order.
   * @throws {@link RakutenError} when the cursor is not usable or the request fails.
   */
  async listTop(limit = 10, cursor?: string): Promise<StorePage> {
    const page = await this.topic({ cursor: assertCursor(cursor) });
    return slicePage(page, assertLimit(limit, 10));
  }

  /**
   * Returns one category page.
   *
   * @param category - Category name (`Clothing`) or id (`2`).
   * @param limit - Maximum stores. Defaults to 10. Maximum 36.
   * @param cursor - End cursor from a previous page of this same category.
   * @returns Stores in that category, in `cashback_desc` order.
   * @throws {@link RakutenError} when the category is unknown, the name is All,
   * or the request fails.
   */
  async listCategory(category: string, limit = 10, cursor?: string): Promise<StorePage> {
    const categories = await this.listCategories();
    const match = resolveCategory(categories, category);
    const page = await this.topic({ categoryId: match.id, cursor: assertCursor(cursor) });
    const sliced = slicePage(page, assertLimit(limit, 10));
    return { ...sliced, category: match };
  }

  /**
   * Lists category names and ids from the topic filter.
   *
   * @returns Every advertised category, including All (empty id).
   * @throws {@link RakutenError} when the catalog request fails.
   */
  async listCategories(): Promise<Category[]> {
    const page = await this.topic({});
    return page.categories;
  }

  /**
   * Returns one store.
   *
   * @param input - Store name, shop slug, `/shop/<slug>` path, shop URL, or merchant id.
   * A merchant id resolves only after that store has already been seen by this process.
   * Pass the name or shop URL to look up a store that is not cached yet.
   * @returns The matching store.
   * @throws {@link RakutenError} when nothing matches, several names match, or the
   * merchant id has not been seen yet.
   */
  async getStore(input: string): Promise<Store> {
    const ref = parseStoreRef(input);
    if (ref.merchantId) {
      const known = this.byId.get(ref.merchantId);
      if (!known) {
        throw new RakutenError(
          `No store with merchant_id ${ref.merchantId} is in the local cache. Pass the store name or a https://www.rakuten.com/shop/<slug> URL. Ids are not a server-side search filter, and this server does not page the full catalog to find one.`,
          "not_found",
        );
      }
      const found = await this.findExact(known.slug || known.name, (store) => store.merchant_id === ref.merchantId);
      if (!found) {
        throw new RakutenError(`Rakuten did not return merchant_id ${ref.merchantId} for "${known.name}".`, "not_found");
      }
      return found;
    }
    const found = await this.findExact(ref.term, (store) => storeMatches(store, ref));
    if (found) return found;
    const page = await this.topic({ term: ref.term });
    throw new RakutenError(candidateMessage(ref.raw, page.stores), "not_found");
  }

  /**
   * Loads one topic page and remembers the stores on it.
   *
   * @param query - Optional term, category id, and cursor. Term and category are never both set.
   * @returns The parsed page.
   * @throws {@link RakutenError} when Rakuten or the network fails.
   */
  async topic(query: { term?: string; categoryId?: string; cursor?: string } = {}): Promise<CatalogPage> {
    if (query.term && query.categoryId) {
      throw new RakutenError("Category and term filters cannot be combined.", "invalid");
    }
    const url = this.topicUrl(query);
    const cached = this.cache?.get(url);
    if (cached) return this.remember(parseCatalog(cached));
    const pending = this.inflight.get(url);
    if (pending) return pending;
    const task = this.load(url);
    this.inflight.set(url, task);
    try {
      return await task;
    } finally {
      this.inflight.delete(url);
    }
  }

  /**
   * Fetches a topic URL, retrying rate limits and 5xx responses.
   *
   * @param url - Absolute topic URL.
   * @returns The parsed page, also stored in the cache.
   * @throws {@link RakutenError} when every attempt fails or Rakuten rejects the query.
   */
  private async load(url: string): Promise<CatalogPage> {
    let last: RakutenError | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.gate.schedule(async () => {
          const again = this.cache?.get(url);
          if (again) return this.remember(parseCatalog(again));
          const json = await this.fetchOnce(url);
          this.cache?.set(url, json, this.cacheTtlMs);
          return this.remember(parseCatalog(json));
        });
      } catch (error) {
        if (
          error instanceof RakutenError &&
          (error.code === "rate_limited" || error.code === "upstream") &&
          attempt < 2
        ) {
          last = error;
          continue;
        }
        throw error;
      }
    }
    throw last ?? new RakutenError("The catalog request failed.", "upstream");
  }

  /**
   * Sends one GET and reads a JSON body.
   *
   * @param url - Absolute topic URL on the configured origin.
   * @returns The parsed JSON value.
   * @throws {@link RakutenError} for redirects, HTTP errors, network errors, and non-JSON bodies.
   *
   * @remarks
   * Redirects are refused so a login wall cannot be followed. No cookie or
   * authorization header is set.
   */
  private async fetchOnce(url: string): Promise<unknown> {
    const parsed = new URL(url);
    if (parsed.origin !== this.baseUrl || parsed.pathname !== TOPIC_PATH) {
      throw new RakutenError("Refusing to request a URL outside the public store topic.", "invalid");
    }
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "application/json",
          "X-Platform": "DESKTOP_WEB",
          "User-Agent": this.userAgent,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "network error";
      throw new RakutenError(`Rakuten catalog request failed: ${message}`, "upstream");
    }
    if (response.status >= 300 && response.status < 400) {
      throw new RakutenError("Rakuten redirected this read. Refusing to follow it.", "bad_request", response.status);
    }
    if (response.status === 429) {
      throw new RakutenError("Rakuten rate limited the catalog request.", "rate_limited", 429);
    }
    if (response.status >= 500) {
      throw new RakutenError(`Rakuten returned HTTP ${response.status}.`, "upstream", response.status);
    }
    if (response.status === 400) {
      throw new RakutenError(
        "Rakuten rejected the catalog request (HTTP 400). The topic API requires X-Platform: DESKTOP_WEB.",
        "bad_request",
        400,
      );
    }
    if (!response.ok) {
      throw new RakutenError(`Rakuten returned HTTP ${response.status}.`, "upstream", response.status);
    }
    const text = await response.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new RakutenError("Rakuten returned a non-JSON catalog response.", "upstream", response.status);
    }
  }

  /**
   * Walks term-search pages until one store matches.
   *
   * @param term - `term:` filter value.
   * @param match - Exact-match predicate.
   * @returns The store, or `undefined` when no page produced one match.
   * @throws {@link RakutenError} when a page contains more than one exact match.
   */
  private async findExact(term: string, match: (store: Store) => boolean): Promise<Store | undefined> {
    let cursor: string | undefined;
    for (let pageNumber = 0; pageNumber < GET_STORE_PAGE_CAP; pageNumber++) {
      const page = await this.topic({ term, cursor });
      const hits = page.stores.filter(match);
      if (hits.length > 1) {
        throw new RakutenError(`More than one store matched "${term}". Use search_stores.`, "invalid");
      }
      if (hits.length === 1) return hits[0];
      if (page.stores.length === 1 && !page.pageInfo.hasNextPage) return page.stores[0];
      if (!page.pageInfo.hasNextPage || !page.pageInfo.endCursor) return undefined;
      cursor = page.pageInfo.endCursor;
    }
    return undefined;
  }

  /**
   * Builds the topic URL for one filter.
   *
   * @param query - Optional term, category id, and cursor.
   * @returns An absolute URL on {@link RakutenClient.baseUrl}.
   */
  private topicUrl(query: { term?: string; categoryId?: string; cursor?: string }): string {
    const parts = [`topicId=${TOPIC_ID}`, `sort=${SORT}`];
    if (query.term) parts.push(`filter=term:${encodeURIComponent(query.term)}`);
    if (query.categoryId) parts.push(`filter=category:${encodeURIComponent(query.categoryId)}`);
    if (query.cursor) parts.push(`cursor=${encodeURIComponent(query.cursor)}`);
    return `${this.baseUrl}${TOPIC_PATH}?${parts.join("&")}`;
  }

  /**
   * Stores merchant ids and returns the same page.
   *
   * @param page - Page just parsed.
   * @returns That page.
   */
  private remember(page: CatalogPage): CatalogPage {
    for (const store of page.stores) this.byId.set(store.merchant_id, store);
    return page;
  }
}

/**
 * Applies a limit to one catalog page.
 *
 * @param page - Parsed topic page.
 * @param limit - Maximum rows to keep.
 * @returns The window, with `nextCursor` set only when the whole page was returned and another page exists.
 */
function slicePage(page: CatalogPage, limit: number): StorePage {
  const stores = page.stores.slice(0, limit);
  const consumed = stores.length === page.stores.length;
  const hasMore = !consumed || page.pageInfo.hasNextPage;
  return {
    stores,
    hasMore,
    nextCursor: consumed && page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null,
    category: null,
  };
}

/**
 * Resolves a category name or id against the advertised filters.
 *
 * @param categories - Filters from a topic response.
 * @param input - Caller-supplied name or id.
 * @returns The matching category. All is rejected.
 * @throws {@link RakutenError} when the input is blank, All, or not in the list.
 */
function resolveCategory(categories: Category[], input: string): Category {
  const token = input.trim();
  if (!token) throw new RakutenError("Category is required.", "invalid");
  if (token.toLowerCase() === "all") {
    throw new RakutenError("Category All is the full catalog. Use list_top_cashback.", "invalid");
  }
  const byId = categories.find((category) => category.id === token);
  if (byId) return byId;
  const byName = categories.filter((category) => category.name.toLowerCase() === token.toLowerCase() && category.id);
  if (byName.length === 1) return byName[0]!;
  const names = categories
    .filter((category) => category.id)
    .map((category) => category.name)
    .slice(0, 12)
    .join(", ");
  throw new RakutenError(
    `Category "${token}" was not found.${names ? ` Categories include: ${names}.` : ""}`,
    "not_found",
  );
}

/**
 * Classifies a get_store argument.
 *
 * @param input - Raw tool argument.
 * @returns A term to search, plus a slug, name, or merchant id when the shape is obvious.
 * @throws {@link RakutenError} when the value is blank, too long, or not a rakuten.com shop URL.
 */
export function parseStoreRef(input: string): StoreRef {
  const raw = input.trim();
  if (!raw) throw new RakutenError("Store is required.", "invalid");
  if (raw.length > 200) throw new RakutenError("Store is too long.", "invalid");
  if (/^https?:\/\//i.test(raw)) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new RakutenError("Store URL is not valid.", "invalid");
    }
    const host = url.hostname.toLowerCase();
    if (host !== "www.rakuten.com" && host !== "rakuten.com") {
      throw new RakutenError("Store URL must be on rakuten.com.", "invalid");
    }
    const slug = slugFromShopUrl(url.pathname);
    if (!slug) {
      throw new RakutenError("Store URL must look like https://www.rakuten.com/shop/<slug>.", "invalid");
    }
    return { raw, term: assertTerm(slug), slug };
  }
  if (raw.startsWith("/shop/")) {
    const slug = slugFromShopUrl(raw);
    if (!slug) throw new RakutenError("Shop path is missing a slug.", "invalid");
    return { raw, term: assertTerm(slug), slug };
  }
  if (/^\d{1,12}$/.test(raw)) return { raw, term: raw, merchantId: raw };
  return { raw, term: assertTerm(raw), name: raw };
}

/**
 * True when a store is the name or slug the caller asked for.
 *
 * @param store - Catalog row.
 * @param ref - Parsed get_store input. Merchant ids are handled separately.
 * @returns Whether this row is an exact name or slug match.
 */
function storeMatches(store: Store, ref: StoreRef): boolean {
  if (ref.slug && store.slug.toLowerCase() === ref.slug.toLowerCase()) return true;
  if (ref.name && sameText(store.name, ref.name)) return true;
  if (ref.name && store.slug.toLowerCase() === ref.name.toLowerCase()) return true;
  return false;
}

/**
 * Compares store names with case and extra whitespace ignored.
 *
 * @param left - First name.
 * @param right - Second name.
 * @returns Whether the names match.
 */
function sameText(left: string, right: string): boolean {
  return left.trim().toLowerCase().replace(/\s+/g, " ") === right.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Builds a not-found message that includes a few candidate names.
 *
 * @param raw - The caller's input.
 * @param stores - Stores returned for that term.
 * @returns Message text for an MCP tool error.
 */
function candidateMessage(raw: string, stores: Store[]): string {
  if (stores.length === 0) return `No Rakuten store matched "${raw}".`;
  const names = stores
    .slice(0, 5)
    .map((store) => store.name)
    .join(", ");
  return `No exact store match for "${raw}". Candidates: ${names}. Use search_stores for a partial name.`;
}

/**
 * Normalizes a search term.
 *
 * @param query - Raw query.
 * @returns Trimmed term with collapsed whitespace.
 * @throws {@link RakutenError} when the term is empty, longer than 80 characters, or contains `|`.
 */
function assertTerm(query: string): string {
  const term = query.trim().replace(/\s+/g, " ");
  if (!term) throw new RakutenError("Query is required.", "invalid");
  if (term.length > 80) throw new RakutenError("Query is too long.", "invalid");
  if (term.includes("|")) throw new RakutenError('Query cannot include "|". Category and term are separate tools.', "invalid");
  return term;
}

/**
 * Checks a caller-supplied cursor before it is placed on a Rakuten URL.
 *
 * @param cursor - Cursor from a previous result, or undefined.
 * @returns The cursor, or undefined when it was omitted.
 * @throws {@link RakutenError} when the cursor contains characters other than base64.
 */
function assertCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined || cursor === "") return undefined;
  if (!/^[A-Za-z0-9+/=_-]{1,200}$/.test(cursor)) {
    throw new RakutenError("Cursor is not valid.", "invalid");
  }
  return cursor;
}

/**
 * Checks a page size.
 *
 * @param limit - Requested size.
 * @param fallback - Value used when `limit` is undefined. Unused when the caller always passes a number.
 * @returns An integer from 1 through 36.
 * @throws {@link RakutenError} when the value is outside that range.
 */
function assertLimit(limit: number | undefined, fallback: number): number {
  const value = limit ?? fallback;
  if (!Number.isInteger(value) || value < 1 || value > 36) {
    throw new RakutenError("Limit must be an integer from 1 to 36.", "invalid");
  }
  return value;
}

/**
 * Reduces a base URL to its origin.
 *
 * @param value - Candidate base URL.
 * @returns `origin`, such as `https://www.rakuten.com`.
 * @throws {@link RakutenError} when the value is not http(s) or contains credentials.
 */
function originOf(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new RakutenError("Rakuten base URL is not valid.", "invalid");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new RakutenError("Rakuten base URL must be http or https.", "invalid");
  }
  if (url.username || url.password) {
    throw new RakutenError("Rakuten base URL cannot include credentials.", "invalid");
  }
  return url.origin;
}
