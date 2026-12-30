# Cloudflare builds and deployment

Production serves one combined, indexable release on `https://civilopedia.app`. Four assets-only Workers share a single origin and root-scoped service worker. [Single-game builds](../tools/README.md#build-targets) are for local development and verification.

| Worker | Public paths |
| --- | --- |
| `civilopedia` (Core) | Custom Domain `civilopedia.app`, including the library, offline shell, service worker, content, media, icons and sitemaps |
| `civilopedia-civ5` | `civilopedia.app/civilization/5/*` |
| `civilopedia-civ6` | `civilopedia.app/civilization/6/*` |
| `civilopedia-civ7` | `civilopedia.app/civilization/7/*` |

## Prepare a release locally

Run the [source checks](../tests/README.md#source-checks) and use the checkout for the intended commit. The packaging script records the Git revision you supply. Uncommitted changes are not represented by that revision.

```sh
export BUILD_GAME=all
revision=$(git rev-parse HEAD)
pnpm build:workers
pnpm workers verify "$revision"
pnpm workers dry-run "$revision"
```

`pnpm build:workers` sets `SITE_URL=https://civilopedia.app` and `SITE_NOINDEX=0`. It defers the full static check to packaging, which runs the verifier on a private copy of `dist/client/` before splitting the game directories. The command leaves the combined client intact. To package an existing combined production build, use `pnpm workers package "$revision"` with its original 40-character commit and matching `generated/` inventories.

[Packaging](../tools/deploy/assets.ts) writes `artifacts/solid/worker-releases/<release>/`. The release ID comes from `dist/client/library.json`. Each of `core/`, `civ5/`, `civ6/` and `civ7/` contains `wrangler.json` and an `assets/` upload directory. The [partition rules](../tools/deploy/partitions.ts) replicate `_headers` and `404.html` and generate redirects for each owner. Only upload the packaged assets. Keep server code, inventories, source maps, raw translation dictionaries and databases out of the upload.

The release's `inventory.json` records the revision, path hashes, tree digests, sizes and remaining capacity per Worker. Packaging enforces a default of 100,000 files per Worker, or 20,000 with `ASSET_FILE_LIMIT=20000`, and a 25 MiB per-file maximum. It warns above 90% of the file count. Use the same budget for packaging and verification. Check [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/) for the target account.

`verify` compares all four packages with the combined build and effective Wrangler configurations. `dry-run` repeats verification and runs the locked Wrangler locally for each Worker. Repackaging an existing release ID requires an identical inventory and matching files.

## Test the packaged release

Use the matching combined build for browser expectations. Resolve the package path, probe all four configurations with the local Workers runtime and serve the partitions on one origin.

```sh
release=$(node -p "require('./dist/client/library.json').version")
package_dir="artifacts/solid/worker-releases/$release"
node tools/verify/worker-responses.ts "$package_dir"
BUILD_GAME=all PORT=4461 pnpm preview --partitions "$package_dir"
```

In a second terminal, run the Chrome suite against the partitioned preview.

```sh
BUILD_GAME=all PROTOTYPE_ORIGIN=http://127.0.0.1:4461 pnpm test:browser
```

For an upgrade test, also set `BROWSER_ALTERNATE_ORIGIN` to a separately served, compatible release. To replay a recorded combined preview, run `node tools/verify/preview-baseline.ts http://127.0.0.1:4461 baseline.jsonl` with a capture from the same release. Check actual route precedence, redirects, caching and propagation on staging.

## Automatic deployment with Workers Builds

Connect only the Core Worker to the repository. All four Workers must be in the same account with the ownership shown above. Keep the game Workers disconnected from Git so they cannot start independent deployments.

| Setting | Value |
| --- | --- |
| Repository and production branch | `lonr/civilopedia` on `main` |
| Root directory | Repository root |
| Build command | `pnpm build:workers` |
| Deploy command | `pnpm deploy:all` |
| Preview builds | Off |
| Build credentials | Workers Builds token with access to the four scripts and zone routes |

The root [Wrangler configuration](../wrangler.jsonc) identifies the connected Worker. The deploy step uses the four generated configurations. It requires `WORKERS_CI=1` and a `WORKERS_CI_COMMIT_SHA` matching the checkout. Only Core retains the connected Worker identity and reporting settings. See [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

Configure a permanent redirect from `www.civilopedia.app` to `https://civilopedia.app` at the zone level. Protect `staging.civilopedia.app` with Cloudflare Access or an edge `X-Robots-Tag: noindex` rule.

**Core deploys first.** Once Core succeeds, V, VI and VII deploy in parallel so the large game uploads share the remaining build time. A Core failure blocks all game deployments. A game failure lets the other uploads finish, then fails the command and lists every failed Worker. The local dry run follows the same order.

Deployment can leave a mix of releases. Old pages can request assets that Core has already replaced. If the job fails or times out, check each Worker's `Current Version ID` in the labeled log output and confirm any missing results in Cloudflare before retrying the intended commit. For a rollout that keeps both releases' assets available through a rollback window, use [serialized releases](partitioned-release-compatibility.md) with automatic deployment disconnected.
