/**
 * Turns a public topic response into compact store records.
 */

import { RakutenError } from "./errors.js";
import type { CatalogPage, Category, PageInfo, Store, StoreReward } from "./types.js";

/**
 * Reads stores and categories from a topic API body.
 *
 * @param payload - JSON from `GET /feedapi/v1/regions/USA/topic`.
 * @returns The page in catalog order.
 * @throws {@link RakutenError} when the body has no store topic.
 *
 * @remarks
 * Analytics events, impression payloads, and any member fields are ignored.
 * `tile_length` is not copied: on filtered pages it still reports the whole catalog.
 */
export function parseCatalog(payload: unknown): CatalogPage {
  const topic = findTopic(payload);
  if (!topic) {
    throw new RakutenError("Rakuten catalog response did not include a store topic.", "upstream");
  }
  const items = record(topic.items);
  const edges = Array.isArray(items?.edges) ? items.edges : [];
  const stores: Store[] = [];
  for (const edge of edges) {
    const store = parseStore(edge);
    if (store) stores.push(store);
  }
  return {
    stores,
    categories: parseCategories(topic),
    pageInfo: parsePageInfo(items?.pageInfo),
  };
}

/**
 * Shop slug from a Rakuten store URL or `/shop/<slug>` path.
 *
 * @param value - Absolute shop URL or path.
 * @returns The decoded slug, or an empty string when the value is not a shop path.
 */
export function slugFromShopUrl(value: string): string {
  const match = value.match(/\/shop\/([^/?#]+)/);
  if (!match?.[1]) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/**
 * Finds the topic object in a feed API envelope.
 *
 * @param payload - Parsed JSON, or anything else.
 * @returns The topic record, or `undefined` when the envelope is not a topic response.
 */
function findTopic(payload: unknown): Record<string, unknown> | undefined {
  const root = record(payload);
  if (!root) return undefined;
  const data = record(root.data);
  const viewer = record(data?.viewer);
  const topic = record(viewer?.topic);
  if (topic && "items" in topic) return topic;
  if ("items" in root && "topicData" in root) return root;
  return undefined;
}

/**
 * Maps one topic edge to a store.
 *
 * @param edge - One `items.edges` entry.
 * @returns The store, or `undefined` when the edge has no merchant id and name.
 */
function parseStore(edge: unknown): Store | undefined {
  const node = record(record(edge)?.node);
  const item = record(node?.itemData);
  if (!item) return undefined;
  const merchantId = text(item.id);
  const name = text(item.merchantname_text);
  if (!merchantId || !name) return undefined;
  const url = text(item.image_ctaurl) ?? "";
  const previous = text(item.previousreward_rewardtext);
  return {
    merchant_id: merchantId,
    name,
    cash_back: text(item.currentreward_rewardtext) ?? "",
    previous_cash_back: previous ? previous : null,
    reward: parseReward(node?.payloads),
    url,
    slug: slugFromShopUrl(url),
    logo: text(item.image_imageurl) ?? null,
  };
}

/**
 * Reads the reward object from the first payload that has an amount.
 *
 * @param payloads - `node.payloads` from a topic edge.
 * @returns The structured reward, or null when no reward payload is present.
 */
function parseReward(payloads: unknown): StoreReward | null {
  if (!Array.isArray(payloads)) return null;
  for (const entry of payloads) {
    const payload = record(record(entry)?.payload);
    const amount = payload ? payload.reward_amount : undefined;
    const type = payload ? text(payload.reward_type) : undefined;
    if (typeof amount !== "number" || !Number.isFinite(amount) || !type) continue;
    return {
      amount,
      type,
      text: text(payload?.reward_text) ?? "",
      tiered: payload?.is_tiered === true,
      up_to: payload?.reward_show_up_to === true,
    };
  }
  return null;
}

/**
 * Reads category names and ids from the topic filter.
 *
 * @param topic - Topic record.
 * @returns Filter rows. The All row has an empty id.
 */
function parseCategories(topic: Record<string, unknown>): Category[] {
  const topicData = record(topic.topicData);
  const filter = record(topicData?.filter);
  const category = record(filter?.category);
  const items = Array.isArray(category?.filterItems) ? category.filterItems : [];
  const categories: Category[] = [];
  for (const item of items) {
    const data = record(record(item)?.itemData);
    const name = data ? text(data.name) : undefined;
    if (!name) continue;
    categories.push({ id: text(data?.value) ?? "", name });
  }
  return categories;
}

/**
 * Normalizes pageInfo, treating missing flags as false.
 *
 * @param value - Raw `pageInfo`.
 * @returns Cursors and flags safe for tool results.
 */
function parsePageInfo(value: unknown): PageInfo {
  const info = record(value);
  return {
    hasNextPage: info?.hasNextPage === true,
    hasPreviousPage: info?.hasPreviousPage === true,
    startCursor: text(info?.startCursor) ?? null,
    endCursor: text(info?.endCursor) ?? null,
  };
}

/**
 * Narrows a value to a string, rejecting blank strings.
 *
 * @param value - Candidate.
 * @returns The trimmed string, or `undefined`.
 */
function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Narrows a JSON value to a plain object.
 *
 * @param value - Candidate.
 * @returns The object, or `undefined` for arrays, null, and primitives.
 */
function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}
