# Encrypp download host

One Cloudflare Pages project (static files only, no code) at `https://oss.encrypp.com` serves everything a user downloads:

```
install.sh, install.ps1                 the one-command installers
encrypp_<os>_<arch>.tar.gz | .zip        the app and the scanner, six platforms
SHA256SUMS, VERSION                     what the installers check
release.json                            signed description of the release the app updates itself from
data/manifest.json                      signed knowledge manifest (the app's update host is .../data)
data/knowledge-<version>.json           the signed knowledge bundle
```

`public/` holds the authored static assets (`index.html`, `_headers`, `_routes.json`, `sample-report.json`, `icon.svg`, `mcp/`, `mcp-connect/`, `demo/`, and `fonts/`). Generated release files (`install.*`, archives, `release.json`, `SHA256SUMS`, `data/`) are staged during release by `backend/oss-build` / the scanner's `tools/publish` (`PUBLISH_FRONTEND_DIR` points here).

The page's demo video lives under `public/demo/`. Regenerate it with `../tools/demo-video` (see its comments in `render.mjs`).

## Compatibility Worker (`wrangler.worker.toml`)

Apps built before `0.6.0` look for updates at the old `workers.dev` address. `wrangler.worker.toml` is preserved here so that legacy compatibility Worker remains available until older apps have updated to a release targeting `oss.encrypp.com`.

## Test Pages Proxy

For the disabled-by-default test Pages Function under `functions/` (`encrypp-test.pages.dev`), see [`TEST_MCP_PAGES.md`](TEST_MCP_PAGES.md).
