# Civilopedia Workers artifacts

Build all three games once for `https://civilopedia.app`. The four assets-only Workers share one logical release and one root-scoped PWA. Complete normalized datasets and WebP images are tracked in Git. Use the Node and pnpm versions pinned in the root manifests.

## Prepare and verify a candidate locally

```sh
export BUILD_GAME=all
export BUILD_SOURCE_COMMIT=$(git rev-parse HEAD)
SITE_URL=https://civilopedia.app SITE_NOINDEX=0 pnpm build
pnpm workers package "$BUILD_SOURCE_COMMIT"
pnpm workers verify "$BUILD_SOURCE_COMMIT"
pnpm workers dry-run "$BUILD_SOURCE_COMMIT"
```

Use the recorded source revision of the **build** when packaging an existing candidate. Keep `dist/client/` and the matching generated verification inputs. The complete logical verifier checks routes, HTML, SEO, cross-game asset references, catalogs, offline pack checksums and unexpected files against the combined namespace. Per-game development builds still support build, preview, browser tests and logical verification.

Packaging clones the client tree into private staging (regular copies on filesystems without copy-on-write), verifies that snapshot, then moves the three subtrees into their respective artifact roots. No file is hard-linked to the mutable build output. A successful run publishes the directory by rename. A repeat verifies its freshly prepared inventory and all four trees against the existing release. A mismatching release at the same path fails verification.

| Worker | Public ownership |
| --- | --- |
| civilopedia | Custom Domain civilopedia.app, including content, media, icons, manifest, service worker, robots and sitemaps |
| civilopedia-civ5 | civilopedia.app/civilization/5/* |
| civilopedia-civ6 | civilopedia.app/civilization/6/* |
| civilopedia-civ7 | civilopedia.app/civilization/7/* |

`artifacts/solid/worker-releases/<release>/inventory.json` records the source revision, SHA-256 of each relative path's bytes, per-tree digests, counts, bytes and headroom. Each sibling `core|civ5|civ6|civ7` directory contains its own Wrangler config and `assets/` upload root. All paths within those roots retain their original spelling. Each Worker needs an identical root `_headers` and rendered `404.html`. Core adds `_redirects` for the three bare prefixes. Controls count toward the conservative budget. Each artifact allows 100,000 files by default, 20,000 with `ASSET_FILE_LIMIT=20000`, and 25 MiB per file. Verification warns above 90% of the selected count.

The dry-run command checks the recorded four artifacts and their effective configurations with the locked Wrangler and invokes four local dry runs. Run `node tools/verify/worker-responses.ts artifacts/solid/worker-releases/<release>` for independent loopback HTTP probes of all four configurations. Upload, activation, rollback and connected Builds are later rollout stages. The independent-origin publish commands have been retired.

## Preview the four artifacts on one origin

From the repository root, start the packaged release on loopback. Use the matching combined build for the browser suite's expected data.

```sh
release=$(node -p "require('./dist/client/library.json').version")
BUILD_GAME=all PORT=4461 pnpm preview --partitions "artifacts/solid/worker-releases/$release"
# In a second shell
PROTOTYPE_ORIGIN=http://127.0.0.1:4461 BROWSER_ALTERNATE_ORIGIN=http://127.0.0.1:4462 pnpm test:browser
```

For the transition check, serve a different compatible combined build on port 4462. Split preview dispatches by public pathname and uses the selected artifact's files, generated header rules, redirects and rendered 404. Ordinary `pnpm preview` serves the selected build directly. To replay a combined-preview capture for the same release, run `node tools/verify/preview-baseline.ts http://127.0.0.1:4461 <baseline.jsonl>`. Loopback tests exercise application behavior. Native Custom Domain and Route precedence, edge redirects, caching and propagation require staging.

The two-release upgrade and rollback sequence, retention inputs, cleanup conditions and local mixed-version checks are documented in the [partitioned release compatibility protocol](partitioned-release-compatibility.md).

## Application verification

`pnpm ci:build` installs the frozen lockfile, runs Node and Python tests, builds and verifies the selected target, then typechecks. Run `pnpm preview` and `pnpm test:browser` with the same target. For a two-version browser test, set `BROWSER_ALTERNATE_ORIGIN` to a separately served compatible build. `pnpm verify:targets` checks focused development outputs against the combined route and offline inventories.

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
