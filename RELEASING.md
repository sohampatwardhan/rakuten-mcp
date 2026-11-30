Maintainer notes for publishing `@sohampatwardhan/rakuten-mcp` to npm.

# Releasing

Maintainer notes for publishing `@sohampatwardhan/rakuten-mcp` to npm.

Publishing is `.github/workflows/release.yml`. It runs when a GitHub Release is published, checks that the release tag is `v` plus the `package.json` version, then runs `npm publish --provenance --access public` with GitHub OIDC. It does not create the GitHub Release.

Before the first publish, add a trusted publisher on npm for `@sohampatwardhan/rakuten-mcp`:

- Organization or user: `sohampatwardhan`
- Repository: `rakuten-mcp`
- Workflow filename: `release.yml`
- Environment: leave empty (the job does not set one)

No `NPM_TOKEN` is required after that. Do not run `npm publish` from a laptop.

```bash
npm version patch   # or minor, or major
git push --follow-tags
```

Create a GitHub Release from that tag (`v0.1.0` for version `0.1.0`). The workflow publishes that tag. `src/version.ts` reads the version from `package.json`.
