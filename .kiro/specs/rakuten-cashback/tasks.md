# Tasks

- [x] Record requirements and the live catalog checks in this spec
- [x] Add CI (build, typecheck, fixture tests, no network) and the npm trusted-publishing workflow
- [x] Implement the rate-limited, cached topic client and the five read-only tools
- [x] Cover parse, cache, gate, client, and MCP tools with recorded fixtures
- [x] Document install, tools, caveats, polite use, and the MIT license

Live checks that informed the tasks:

- Use `filter=term:` for search. Do not build a 3,203-store index.
- Use `filter=category:` alone for category pages.
- Do not combine category and term in one filter.
- Do not download the all-stores HTML. Page 1 of the topic API is the same list, without `memberData`.
