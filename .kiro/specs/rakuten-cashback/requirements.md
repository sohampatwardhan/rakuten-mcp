# Requirements

## Introduction

`@sohampatwardhan/rakuten-mcp` is a read-only MCP server. Agents use it to look up public Rakuten cash back by store. It does not sign in, activate offers, or read account data.

## Requirements

### Requirement 1: Public catalog only

**User Story:** As an agent, I want signed-out store rates, so that I can compare cash back without touching an account.

#### Acceptance Criteria

1. WHEN the server fetches catalog data THEN it SHALL call only the public all-stores topic endpoint and SHALL send `X-Platform: DESKTOP_WEB`.
2. The server SHALL NOT sign in, send cookies, follow redirects, call account endpoints, or activate offers.
3. WHEN a catalog response includes analytics or member fields THEN the server SHALL ignore them.

### Requirement 2: Polite client

**User Story:** As the site operator, I want agents to fetch slowly and reuse responses, so that a lookup does not hammer the public site.

#### Acceptance Criteria

1. The server SHALL send a descriptive User-Agent that names `rakuten-mcp` and the GitHub repository.
2. The server SHALL keep at most one catalog request in flight and at least one second between requests, unless a test injects a shorter interval.
3. The server SHALL cache catalog responses in memory with a TTL.

### Requirement 3: Search, lookup, top rates, and categories

**User Story:** As an agent, I want a few catalog tools, so that I can find a store, open its shop URL, and see which rates are highest.

#### Acceptance Criteria

1. WHEN `search_stores` is called with a name THEN the server SHALL query `filter=term:` and return matching stores. A live check on 2026-11-30 showed that `term:` is a case-insensitive substring filter.
2. WHEN `get_store` is called with a name, shop slug, or `https://www.rakuten.com/shop/<slug>` URL THEN the server SHALL return one store or a not-found error that lists nearby names.
3. WHEN `list_top_cashback` is called THEN the server SHALL return stores in the catalog's `cashback_desc` order.
4. WHEN `list_category` is called with a category name or id THEN the server SHALL query `filter=category:<id>` and return that page. Category and term SHALL NOT be combined in one request, because a live check showed that `category|term` is ignored or rejected.
5. The server SHALL expose `list_categories` so callers can see category names and ids.
6. EACH store result SHALL include merchant id, name, current and previous reward text, structured amount and type when present, logo, and the `/shop/<slug>` URL.

### Requirement 4: Fixture tests and release

**User Story:** As a maintainer, I want CI to prove the tools without calling Rakuten, so that pulls stay reproducible.

#### Acceptance Criteria

1. CI SHALL build, typecheck, and test on recorded fixtures with no network. A live test MAY exist and SHALL be off unless `RAKUTEN_LIVE=1`.
2. A release workflow SHALL publish to npm with OIDC trusted publishing and provenance when a GitHub Release is published.
3. The README SHALL cover install for Claude, Cursor, and other MCP clients, the tools, data-source limits, polite use, and a no-affiliation disclaimer. The license SHALL be MIT.
