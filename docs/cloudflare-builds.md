# Solid static release on Cloudflare Workers

The combined artifact is `dist/client/`; per-game production artifacts are `dist/civ5/client/`, `dist/civ6/client/` and `dist/civ7/client/`. Start Mode also builds `dist/server/server.js` for local prerendering; that server bundle is not deployed.

## Build

Pin Node/pnpm from the root manifests. Supply a complete normalized dataset for every selected game; the default combined build requires all three datasets. Cloud CI must receive those normalized inputs through the release process and must not require the game installation.

Use `pnpm run ci:build` for install, data/unit tests, Python extraction checks, the complete static build verifier and type checking. Set `SITE_URL` to the canonical HTTPS origin and `SITE_NOINDEX=0` for the indexable release. Preview builds use `SITE_NOINDEX=1`. V's data-preview routes remain noindex.

The verifier checks every HTML route against the source inventory, locale and embedded article identity, every catalog/variant destination, static assets, pack manifests/checksums and file budgets. Reports are under `artifacts/solid/`. The default Paid limit is 100,000 files; a warning starts at 90,000. Each file must be at most 25 MiB. Offline JSON packs do not reduce the number of prerendered online HTML files.

## Getting datasets into Workers Builds

Workers Builds starts with the connected Git checkout. It cannot read the developer's private captures or ignored `artifacts/` directory. Provide prepared normalized data, optimized WebP images and their manifests together before invoking tests/build.

Dataset delivery uses Git: complete `data/civ5/`, `data/civ6/` and `data/civ7/` directories, including their optimized images and matching manifests, are tracked in the repository. The checkout therefore supplies build inputs directly; no private archive restore step or download credentials are required. The full test suite currently requires all three datasets even for a scoped release. Do not commit extraction captures or the whole `artifacts/` tree.

Run extraction/import/optimization locally before publishing the build-input release. All three importers share lossy WebP quality 85 and regenerate content hashes after encoding. Workers Builds does not need the original PNGs or `cwebp`, because site builds consume already-prepared datasets. `artifacts/` also contains reports, browser profiles and build evidence; it is not a directory to upload wholesale.

Cloudflare documents custom build commands and build variables/secrets in its [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

## Local release checks

Run `pnpm preview` on port 4421, followed by `pnpm test:browser`. The browser test uses a dedicated persistent Chrome profile under ignored artifacts and restarts with networking disabled. It covers cross-game search/navigation, ruleset/Age and locale variants, native facts and portraits, offline deep links and independent removal. Run the same checks for the exact candidate that will be uploaded.

Use `pnpm exec wrangler deploy --config wrangler.jsonc --dry-run` to verify upload configuration. For Workers-specific local response headers, use `pnpm exec wrangler dev --config wrangler.jsonc --port 8789` and inspect representative HTML, content JSON, media, script and unknown-page responses. The simple static preview server intentionally revalidates all assets while testing.

## Publish

Record the selected account, current deployed version and the candidate's source and output checksums. Then deploy the verified output with `pnpm deploy:assets`. Check public direct URLs, unknown-page 404s, canonical metadata, hydration/navigation and service-worker installation. Roll back using `pnpm exec wrangler rollback <recorded-version> --config wrangler.jsonc` if the public candidate fails.

No historical application compatibility is required. This does not remove the need for reproducible artifacts, release checks or a recorded rollback target. Public publishing remains a separate authorized release action.

## Deployment boundaries

The repository contains one application. Use one Worker only while its complete artifact fits the measured budget. Per-game build/deployment now reuses the same adapters and source. Multiple Workers do not require multiple source applications or a workspace. If scopes or asset origins change, test offline deep links and service-worker control on the resulting topology.

## Chosen deployment targets

Prefer three independent-origin Paid Workers. Set `BUILD_GAME=5`, `6` or `7` for each CI build and every subsequent command. `BUILD_GAME=all` (the default) retains the combined build. A target includes all installed profiles/Ages, locales, article HTML, catalogs, chapter JSON and referenced artwork for that game. It never selects just one profile or reduces translations. Unselected adapters are not run; a selected game with no normalized inputs fails clearly.

| Target | Generated inputs | Upload directory | Reports | Wrangler environment / Worker |
| --- | --- | --- | --- | --- |
| all | `generated/` | `dist/client/` | `artifacts/solid/` | default / `civilopedia` |
| 5 | `generated/civ5/` | `dist/civ5/client/` | `artifacts/solid/civ5/` | `civ5` / `civilopedia-civ5` |
| 6 | `generated/civ6/` | `dist/civ6/client/` | `artifacts/solid/civ6/` | `civ6` / `civilopedia-civ6` |
| 7 | `generated/civ7/` | `dist/civ7/client/` | `artifacts/solid/civ7/` | `civ7` / `civilopedia-civ7` |

```sh
BUILD_GAME=7 SITE_URL=https://civ7.civilopedia.app SITE_NOINDEX=0 pnpm ci:build
BUILD_GAME=7 pnpm preview
# Another terminal:
BUILD_GAME=7 pnpm test:browser
BUILD_GAME=7 pnpm deploy:assets --dry-run
# Authorized public release only:
BUILD_GAME=7 pnpm deploy:assets
```

Example origins are not provisioned domains. Configure the selected account/domain before release. `deploy:assets` runs the full static verifier, selects the matching Wrangler environment and uploads without rebuilding. Retain the corresponding generated inventories alongside the client candidate for later verification. For direct Wrangler diagnostics use `--env civ7` (or `civ5`/`civ6`); omitting it targets the combined Worker. Each target needs its own recorded deployed version and rollback command with the matching environment.

The origins must each serve `/`, `/offline/`, `/sw.js`, `/library.json`, `/content/`, `/media/`, `/assets/`, the manifest and sitemaps. Existing article path shapes are unchanged. Canonical and language alternate URLs use that target's `SITE_URL`. The home page lists the included game. Service-worker scope, Cache Storage and installed-edition registry are isolated by origin; there are no cross-origin offline downloads or shared offline installations. Test previews on distinct ports/origins, or clear site data before switching the same port between scopes.

We evaluated keeping one combined Worker, independent game origins, and path-based routing to multiple Workers behind one hostname. The combined Worker has no useful growth margin. Independent origins provide large per-game margins with the existing root-scoped service worker and same-origin JSON packs. A same-host split needs ownership of root shell/assets/registry plus dispatch routing, version consistency and additional offline tests; it adds infrastructure without improving the per-game file budgets. Moving article HTML to runtime SSR or dropping variants would change the static/offline architecture and is unnecessary here. A workspace or separate repositories would duplicate deployment configuration without creating another application boundary.

## Measured headroom — 2026-11-13

The table below preserves the original deployment-headroom baseline. After the [V integration audit](civ5-integration.md), the 2026-11-13 verified combined artifact had **99,693 files (307 free)** and V had **20,328 files (79,672 free)**, including 33 V sprite sheets rather than two sample images. Article inventories, route counts and offline edition counts are unchanged. That V candidate exceeded the Free file limit by 328. The corresponding build/browser evidence is documented in [VERIFICATION.md](../VERIFICATION.md#v-data-integration-candidate--2026-11-13); the historical dry-run and cross-target-comparison results below were not rerun for the V data update.

Production settings (`SITE_NOINDEX=0`, combined origin `https://civilopedia.app`, scoped example origins `https://civ<game>.civilopedia.app`); all installed bundles, full prerender, complete verification:

| Target | Release digest | HTML files¹ | Total files | Free / 100,000 | Raw MB² | Offline editions | Prerender s | Peak RSS MiB³ | Build s⁴ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| all | `3d41d46fb8b79879` | 97,296 | 99,662 | 338 | 3,777.5 | 87 | 48.0 | 2,756 | 88.2 |
| 5 | `8a4e8f52204ecd3d` | 20,028 | 20,297 | 79,703 | 548.3 | 15 | 8.6 | 560 | 12.9 |
| 6 | `60ec0d22ed1aa58c` | 52,227 | 53,182 | 46,818 | 2,065.4 | 36 | 26.4 | 1,778 | 46.8 |
| 7 | `722c4a1ea376b41d` | 25,047 | 26,213 | 73,787 | 862.2 | 36 | 10.9 | 825 | 20.9 |

¹ Includes each deployment's 404 plus common home/offline pages. The split route union equals the combined 97,295 routes; repeated shells explain the extra files across deployments. All nine article inventories remain unchanged: V 1,080 / 1,315 / 1,562; VI 1,115 / 1,405 / 1,776; VII 590 / 702 / 753 per locale.

² Decimal MB, uncompressed. Fewer embedded game choices reduce HTML bytes in scoped targets; no article content was removed. Artwork files are 2 / 234 / 614 for V / VI / VII (850 combined). Shared client JavaScript is unchanged at 84,145 bytes, 30,767 bytes gzip per target. Largest files are 0.43 / 5.37 / 2.73 MB (5.14 MB combined), below 25 MiB.

³ Peak RSS of the prerender process, not the entire pipeline. Four concurrent renders per process.

⁴ Wall time for preparation, compilation, prerender and verification, recorded in `build-timing.json`; excludes dependency installation, browser tests and upload. Local warm-cache runs; V and VI overlapped, so these are observations rather than a controlled performance benchmark.

This baseline used file budgets of 20,000 static files on Free and 100,000 on Paid, with a 25 MiB per-file ceiling; consult the [Workers limits reference](https://developers.cloudflare.com/workers/platform/limits/) when preparing a release. No target in this historical baseline fits Free: V exceeded it by 297 files before the V integration update (328 afterward). Rerun verification for the candidate being released. `ASSET_FILE_LIMIT=20000` correctly rejects V. Warnings start at 90% of the selected limit. Do not count directory traversal entries in Wrangler's “Read … files” log as upload assets; the verifier measures actual regular files conservatively, including `_headers`.

`pnpm verify:targets`, after building all four, writes `target-comparison.json` and checks route union, profile counts, edition inventory and exact asset checksums/sizes after normalizing version prefixes. Individual verifiers additionally check all route identities, native fact/variant links, edition completeness, SHA-256 integrity, output scope and file budgets. Browser reports and screenshots live in each target's report directory. Worker upload dry runs passed for all three scoped targets and the combined artifact; public publishing was not performed.
