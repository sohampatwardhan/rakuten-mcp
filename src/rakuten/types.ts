/**
 * Compact store records returned by the catalog tools.
 */

/**
 * Structured cash back figure from a store tile payload.
 */
export interface StoreReward {
  /**
   * Numeric amount. For `Percentage` this is the percent (10 means 10%).
   * For `Fixed` this is the dollar amount shown in `text`.
   */
  amount: number;

  /**
   * Rakuten reward type, such as `Percentage` or `Fixed`.
   */
  type: string;

  /**
   * Rakuten's formatted reward text, such as `10.00% Cash Back`.
   */
  text: string;

  /**
   * True when the rate depends on the tier of the purchase.
   */
  tiered: boolean;

  /**
   * True when the displayed rate is an "up to" ceiling.
   */
  up_to: boolean;
}

/**
 * One public store and its current cash back rate.
 */
export interface Store {
  /**
   * Rakuten merchant id.
   */
  merchant_id: string;

  /**
   * Store name as shown on the all-stores page.
   */
  name: string;

  /**
   * Current reward text, such as `10% Cash Back` or `Up to 25% Cash Back`.
   */
  cash_back: string;

  /**
   * Previous reward text, such as `was 2%`, when Rakuten still shows one.
   */
  previous_cash_back: string | null;

  /**
   * Structured amount and type. Null when the tile has no reward payload.
   */
  reward: StoreReward | null;

  /**
   * Public shop URL, `https://www.rakuten.com/shop/<slug>`.
   */
  url: string;

  /**
   * Slug from {@link Store.url}.
   */
  slug: string;

  /**
   * Store logo URL, when the tile includes one.
   */
  logo: string | null;
}

/**
 * A category filter on the all-stores topic.
 *
 * `id` is empty for the "All" row, which is not sent as `filter=category:`.
 */
export interface Category {
  /**
   * Category id used as `filter=category:<id>`. Empty for All.
   */
  id: string;

  /**
   * Category name, such as `Clothing`.
   */
  name: string;
}

/**
 * Cursor page info from a topic response.
 */
export interface PageInfo {
  /**
   * True when another page exists after this one.
   */
  hasNextPage: boolean;

  /**
   * True when a page exists before this one.
   */
  hasPreviousPage: boolean;

  /**
   * Cursor of the first row, when Rakuten sent one.
   */
  startCursor: string | null;

  /**
   * Cursor to request the next page, when Rakuten sent one.
   */
  endCursor: string | null;
}

/**
 * Stores, categories, and cursors parsed from one topic response.
 */
export interface CatalogPage {
  /**
   * Stores on this page, in the order Rakuten returned them.
   */
  stores: Store[];

  /**
   * Category filters advertised on the topic. Present on filtered pages too.
   */
  categories: Category[];

  /**
   * Pagination flags and cursors.
   */
  pageInfo: PageInfo;
}

/**
 * A window of stores ready to return from a tool.
 */
export interface StorePage {
  /**
   * Stores after the caller's limit was applied.
   */
  stores: Store[];

  /**
   * True when more stores exist beyond the ones in {@link StorePage.stores}.
   */
  hasMore: boolean;

  /**
   * Cursor for the next full page. Null when this result stopped inside a page
   * or when Rakuten reported no further page.
   */
  nextCursor: string | null;

  /**
   * Category applied to the request, when there was one.
   */
  category: Category | null;
}
