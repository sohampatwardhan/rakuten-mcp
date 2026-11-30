# Design

## What was verified

Checked read-only, one request at a time, on 2026-11-30. No cookies and no account calls.

| Check | Result |
| --- | --- |
| `GET /feedapi/v1/regions/USA/topic?topicId=16867` without `X-Platform` | HTTP 400 |
| Same URL with `X-Platform: DESKTOP_WEB` | HTTP 200, `UnauthenticatedViewer`, 36 stores, `hasNextPage`, `tile_length` 3203 |
| First store and cursor | Same as SSR: Coveron, end cursor `topic16867-36-35` |
| `filter=term:nike`, `term:NIKE`, `term:ray`, `term:kate spade` | Substring, case-insensitive, sorted `cashback_desc` |
| `filter=term:co` | More than one page (`hasNextPage`) |
| `filter=category:2` and its end cursor | Clothing page, then the next clothing page |
| `filter=category:2\|term:skechers` | Raw pipe is HTTP 400. Encoded pipe returns the unfiltered catalog. Do not send both. |
| `filter=store_id:` and `filter=merchant_id:` | Ignored. The unfiltered catalog comes back. Do not send them. |
| `filter=term:10845` | Zero stores. Ids are not searchable. |
| SSR `__NEXT_DATA__` | `props.dehydratedState.queries` key `["allstores", {"regionId":"USA"}, null]` holds the same first 36 stores. That document also carries `memberData`. The client does not download it. |
| `robots.txt` | Does not disallow `/feedapi/` or `/f/allstores`. |

`tile_length` stays 3203 on filtered pages. It is the whole catalog, not the match count. The `selected` flag on category filters stays on "All" even when `category:` is applied. Trust the filter we sent.

Reward payloads use `reward_type` `Percentage` or `Fixed`, plus `reward_amount`, `reward_text`, `is_tiered`, and `reward_show_up_to`.

## Client

`RakutenClient` builds one URL:

`GET https://www.rakuten.com/feedapi/v1/regions/USA/topic?topicId=16867&sort=cashback_desc&filter=term:q|category:id&cursor=`

Headers: `Accept: application/json`, `X-Platform: DESKTOP_WEB`, and `User-Agent: rakuten-mcp/<version> (+https://github.com/sohampatwardhan/rakuten-mcp)`. No cookies. Redirects are not followed.

A gate allows one request at a time, default 1000ms apart (`RAKUTEN_MIN_INTERVAL_MS`). Responses sit in a memory TTL cache, default 30 minutes (`RAKUTEN_CACHE_TTL_MS`, `RAKUTEN_CACHE=0` disables it). 429 and 5xx are retried up to three attempts, each spaced by the gate. 400 is not retried.

Search uses `term:`. A full catalog download is unnecessary because that filter works. `get_store` for a numeric merchant id reuses a store already seen in this process (so it can search by slug) and otherwise asks for a name or shop URL.

## Tools

All five are read-only. Results are a one-line summary plus compact JSON. Every store includes `url`.

| Tool | Arguments | Source |
| --- | --- | --- |
| `search_stores` | `query`, optional `limit` (max 36), optional `cursor` | `filter=term:` |
| `get_store` | `store` (name, slug, shop URL, or cached merchant id) | `term:` plus an exact match |
| `list_top_cashback` | optional `limit`, optional `cursor` | unfiltered `cashback_desc` |
| `list_category` | `category` name or id, optional `limit`, optional `cursor` | `filter=category:` |
| `list_categories` | none | category list on the topic payload |

`limit` never requests a second page by itself. When the returned page is full and `hasNextPage` is true, the result includes `next_cursor`.

## Server

The package matches the iconify-mcp layout: stdio by default, optional stateless Streamable HTTP on `127.0.0.1`, factory in `createRakutenServer`, tools registered with Zod. Tests pass a client whose `fetch` reads fixtures.

## Release

`.github/workflows/release.yml` runs on a published GitHub Release. It checks that the release tag equals `v` plus `package.json` version, then `npm publish --provenance --access public` with GitHub OIDC. It does not create the release and does not need `NPM_TOKEN` once the trusted publisher is configured.
