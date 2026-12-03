# Solid static release on Cloudflare Workers

The combined artifact is `dist/client/`. Per-game artifacts are `dist/civ5/client/`, `dist/civ6/client/` and `dist/civ7/client/`. Start Mode writes `server/server.js` next to the selected `client/` directory for local prerendering. Upload the client directory only.

## Build

Pin Node/pnpm from the root manifests. Supply a complete normalized dataset for every selected game; the default combined build requires all three datasets. Cloud CI must receive those normalized inputs through the release process and must not require the game installation.

`pnpm ci:build` installs dependencies with the frozen lockfile, runs Node and both Python suites, builds and verifies the static artifact, then runs type checking. The default build is noindex. Set `SITE_URL` to the canonical HTTPS origin and `SITE_NOINDEX=0` to enable indexing. Indexable builds include verified Civ V routes in their sitemaps.

The verifier checks every HTML route against the source inventory, locale and embedded article identity, every catalog/variant destination, static assets, pack manifests, checksums and file budgets. The default limit is 100,000 files for Paid. Set `ASSET_FILE_LIMIT=20000` for Free. The verifier warns above 90% of the selected limit and enforces a 25 MiB per-file maximum. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

## Getting datasets into Workers Builds

Workers Builds starts with the connected Git checkout. It cannot read the developer's private captures or ignored `artifacts/` directory. Provide prepared normalized data, optimized WebP images and their manifests together before invoking tests/build.

Dataset delivery uses Git: complete `data/civ5/`, `data/civ6/` and `data/civ7/` directories, including their optimized images and matching manifests, are tracked in the repository. The checkout therefore supplies build inputs directly; no private archive restore step or download credentials are required. The full test suite currently requires all three datasets even for a scoped release. Do not commit extraction captures or the whole `artifacts/` tree.

Run extraction/import/optimization locally before publishing the build-input release. All three importers share lossy WebP quality 85 and regenerate content hashes after encoding. Workers Builds does not need the original PNGs or `cwebp`, because site builds consume already-prepared datasets. `artifacts/` also contains reports, browser profiles and build evidence; it is not a directory to upload wholesale.

For a Git-connected Worker, configure `pnpm ci:build` as the build command and `pnpm deploy:assets` as the deployment command. Set `BUILD_GAME` for the intended Worker and set `SITE_URL` and `SITE_NOINDEX` for the intended build. Cloudflare's default deployment command runs Wrangler directly, so it needs an explicit environment to target a scoped Worker. [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## Local release checks

Run `pnpm preview` on port 4421, then `pnpm test:browser` in another terminal with the same `BUILD_GAME`. For a different port, set `PORT` on preview and point `PROTOTYPE_ORIGIN` at it for the browser run. The suite uses a dedicated persistent Chrome profile and restarts with networking disabled. It covers navigation, search, edition variants, native facts and portraits, offline deep links and independent removal. The combined target also covers cross-game behavior.

For upgrade and rollback verification, build a second complete version of the same target in a separate checkout or build directory and serve it on another local port. Set `BROWSER_ALTERNATE_ORIGIN` to its preview URL when running the combined or Civilization VI browser suite. The test switches between the two artifacts behind one loopback origin and checks that their compiled JavaScript differs. Each run also uses a separate disposable Chrome profile to interrupt a download and check storage after restart.

Use `pnpm deploy:assets --dry-run` with the same `BUILD_GAME` to rerun static verification and check the upload configuration. For Workers-specific response headers, use `pnpm exec wrangler dev --config wrangler.jsonc --env civ7 --port 8789`, replacing `civ7` for the selected game or omitting `--env` for `all`. Inspect representative HTML, content JSON, media, script and unknown-page responses. The static preview serves successful responses with `Cache-Control: no-cache`; use Wrangler to exercise `_headers`.

## Publish

Record the selected account, current deployed version and the candidate's source and output checksums. Deploy the verified output with `pnpm deploy:assets` using the same `BUILD_GAME`. Check public direct URLs, unknown-page 404s, canonical metadata, hydration/navigation and service-worker installation. For a scoped rollback, pass the matching environment, for example `pnpm exec wrangler rollback "$previous_version" --config wrangler.jsonc --env civ7`. Omit `--env` for `all`. [Cloudflare rollback documentation](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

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

Configure the selected account and production domain before release. `deploy:assets` copies the selected build to a private temporary directory, runs the full static verifier on that copy and passes the same directory to the matching Wrangler environment. The copy requires temporary disk space on filesystems without copy-on-write support. Retain the corresponding generated inventories alongside the client candidate for later verification.

The build emits `/third-party-notices.txt` from the bundled client inventory and the locked package licenses. The footer links to the notice, and the offline shell caches it. The static verifier checks that the artifact contains the generated notice and that the worker precaches it.

Each origin serves `/`, `/offline/`, `/sw.js`, `/library.json`, `/content/`, `/media/`, `/assets/`, `/manifest.webmanifest` and `/robots.txt`. Builds with indexing enabled also emit sitemaps. Canonical and language alternate URLs use the target's `SITE_URL`. The home page lists the included games. Service-worker scope, Cache Storage and the installed-edition registry are isolated by origin. Test previews on distinct ports or origins, or clear site data before switching the same port between scopes.

We evaluated keeping one combined Worker, independent game origins, and path-based routing to multiple Workers behind one hostname. The combined Worker has no useful growth margin. Independent origins provide large per-game margins with the existing root-scoped service worker and same-origin JSON packs. A same-host split needs ownership of root shell/assets/registry plus dispatch routing, version consistency and additional offline tests; it adds infrastructure without improving the per-game file budgets. Moving article HTML to runtime SSR or dropping variants would change the static/offline architecture and is unnecessary here. A workspace or separate repositories would duplicate deployment configuration without creating another application boundary.

## Measured headroom — 2026-11-13

The table preserves the original deployment-headroom baseline. The later 2026-11-13 V native sidebar candidate had **99,693 combined files (307 free)** and **20,328 scoped V files (79,672 free)**, including 33 V sprite sheets. That V candidate exceeded the Free file limit by 328. The dry-run and cross-target-comparison results below belong to the original baseline. [V native sidebar build and browser evidence](../VERIFICATION.md#v-native-sidebar-panels--2026-11-13)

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
