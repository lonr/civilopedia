# Cloudflare builds and deployment

Every watched push to `main` starts four builds that verify and upload inactive versions. A fifth Cloudflare build, [civilopedia-release](../tools/deploy/coordinator.ts), waits for all four to pass and switches traffic automatically. It serves no requests and does not build the site again.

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

[Packaging](../tools/deploy/assets.ts) writes `artifacts/solid/worker-releases/<release>/`. The release ID comes from `dist/client/library.json`. Each of `core/`, `civ5/`, `civ6/` and `civ7/` contains `worker.config.json` and an `assets/` upload directory. The [partition rules](../tools/deploy/partitions.ts) replicate `_headers` and `404.html` and generate redirects for each owner. Only upload the packaged assets. Keep server code, inventories, source maps, raw translation dictionaries and databases out of the upload.

The release's `inventory.json` records the revision, path hashes, tree digests, sizes and remaining capacity per Worker. Packaging enforces a default of 100,000 files per Worker, or 20,000 with `ASSET_FILE_LIMIT=20000`, and a 25 MiB per-file maximum. It warns above 90% of the file count. Use the same budget for packaging and verification. Check [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/) for the target account.

`verify` compares all four packages with the combined build and the [shared cf configuration](../tools/deploy/config.ts). `dry-run` repeats verification and runs the pinned `cf workers versions create --prebuilt --dry-run` locally for each Worker. Repackaging an existing release ID requires an identical inventory and matching files.

## Test the packaged release

Use the matching combined build for browser expectations. Resolve the package path, probe all four configurations with the pinned Miniflare runtime and serve the partitions on one origin.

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

## Workers Builds connections

Connect the four site Workers and a route-free Worker named `civilopedia-release` to `lonr/civilopedia` on `main`, with previews off. The latter only provides a separate build connection. Disable its workers.dev URL and preview URLs, keep its bindings empty and have its fetch handler return 404. Each [project root](https://developers.cloudflare.com/workers/ci-cd/builds/advanced-setups/) has a `cloudflare.config.ts` that selects its Worker. Set `SKIP_DEPENDENCY_INSTALL=1` and use the [build image variables](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) `NODE_VERSION` and `PNPM_VERSION` from `.node-version` and `package.json`. Each job installs the frozen lockfile at the repository root.

| Worker | Root | Build command | Deploy command |
| --- | --- | --- | --- |
| civilopedia | / | `pnpm install --frozen-lockfile && pnpm build:worker core` | `pnpm upload:worker core` |
| civilopedia-civ5 | workers/civ5 | `cd ../.. && pnpm install --frozen-lockfile && pnpm build:worker civ5` | `cd ../.. && pnpm upload:worker civ5` |
| civilopedia-civ6 | workers/civ6 | `cd ../.. && pnpm install --frozen-lockfile && pnpm build:worker civ6` | `cd ../.. && pnpm upload:worker civ6` |
| civilopedia-civ7 | workers/civ7 | `cd ../.. && pnpm install --frozen-lockfile && pnpm build:worker civ7` | `cd ../.. && pnpm upload:worker civ7` |
| civilopedia-release | workers/release | `cd ../.. && pnpm install --frozen-lockfile && node --test tests/tooling/coordinator.test.ts` | `cd ../.. && node tools/deploy/coordinator.ts` |

Use the same [watch paths](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/) on every connection. Include `*` and exclude `docs/*`, `design/*`, `tests/*`, `README.md` and `AGENTS.md`. Shared inputs affect release identity. Four receipts must refer to the same revision, even when some uploads can reuse all their game pages.

### Automatic activation

The coordinator uses the Cloudflare-managed build credential for Workers Scripts read and write access. It reads the [public GitHub checks](https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference) that Cloudflare posts for this repository. It needs no GitHub token, public webhook, database or external runner. The repository must remain readable from the build environment. Keep write access to `main` restricted to trusted maintainers.

1. Each upload adds a version tag derived from the exact Git SHA, [Workers Builds UUID](https://developers.cloudflare.com/changelog/post/2025-06-10-default-env-vars/) and verified package message. The message binds the Worker, configuration, release ID and file inventory. A retry has a new build UUID.
2. The coordinator requires four successful checks from the Cloudflare GitHub App for that SHA and account. It matches each check's build UUID to exactly one deployable version, checks that all release IDs agree and records the four current 100% versions in the build log. It checks the builds again and verifies that the commit is still the tip of `main` before writing.
3. It selects Core at 100%, reads it back, then selects the three games in parallel. It verifies all four live versions. Retrying an already active set makes no deployment writes.

Cloudflare switches each Worker separately. During propagation, an older page may briefly reference a missing file. This path does not keep both sets of assets online. For releases that require an extended overlap, pause automatic activation and use the [serialized release procedure](partitioned-release-compatibility.md).

### Recovery and pause

- If a site build fails, retry that build at the same SHA. If the coordinator already stopped, retry `civilopedia-release` once the other four are green. A missing or ambiguous version, failed check, unavailable API or superseded commit blocks activation. The coordinator reserves the last three minutes of the [20-minute build limit](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) for writes and recovery. If an excluded change advanced `main` during a release, run all five builds on the new head.
- If activation fails, the coordinator waits for all outstanding writes and attempts to restore its own changed games before restoring Core. It stops if it sees an unexpected deployment. After a hard interruption or incomplete recovery, compare **all four** live versions with the `from` and `to` IDs in the log. Retry the release job to finish a verified current commit. To revert a completed release, revert its changes on `main` and let the pipeline build a consistent set.
- To pause activation, turn off automatic builds for `civilopedia-release` and let any running activation finish. Leave the four upload jobs connected. Re-enable the release build to resume. Do not run two release mechanisms at once.

### Configure the connections

The [configuration utility](../tools/deploy/builds.ts) prints the exact settings without credentials. For API access set `CLOUDFLARE_ACCOUNT_ID` and supply `CLOUDFLARE_BUILDS_API_TOKEN` privately. Use a [user API token](https://developers.cloudflare.com/workers/ci-cd/builds/api-reference/) with account **Workers Builds Configuration · Edit** and **Workers Scripts · Read**. Keep this separate from the application build token and release runner credentials.

```sh
node tools/deploy/builds.ts
node tools/deploy/builds.ts --check
node tools/deploy/builds.ts --apply
node tools/deploy/builds.ts --check
```

Only `--apply` writes settings. It checks the five identities and existing repository bindings first, updates Core first, connects missing jobs with Core's build token reference, and reads back each change. Existing connections retain their own tokens. An interruption can leave some settings changed. Check again and rerun the update to finish. Confirm that all five connections report `ready` and that automatic builds are enabled in Cloudflare. The utility never selects Worker versions or changes DNS or routes.

### What each job does

- The [job](../tools/deploy/worker.ts) prepares the combined library, all validated packs and shared client. It prerenders the small common shell and only the HTML owned by that Worker. Core derives the combined sitemap from the normalized routes. The full build checks it against every rendered canonical URL.
- Each job uses private directories under `generated/workers/`, `dist/workers/` and `artifacts/solid/workers/`. After verification, the job moves its files into the assets-only Cloudflare Build Output directory. This keeps the Solid build in control of prerendering and avoids a second copy. The deploy step checks configuration, tree hashes and capacity, then runs the pinned [`cf workers versions create --prebuilt`](https://developers.cloudflare.com/api/tooling/workers/versions/create/) command. Running `cf deploy` directly would bypass the release controller. Logs include elapsed seconds, process peak RSS, filesystem space and the job memory peak where cgroup v2 exposes it.
- The upload must exit cleanly and write one fresh, matching version UUID. Workers Builds and `cf` still use `WRANGLER_OUTPUT_FILE_*` for the receipt. The job checks both current and legacy Worker identity variables when supplied.
- Game HTML preloads a small library URL keyed to that game's data and shared application code. Other games' content updates can reuse the same HTML. Core revalidates these URLs. The offline shell still embeds the combined library, and saved editions retain their own versioned content.

For local parity checks, run these commands on the same checkout as the verified combined build. No Cloudflare credentials are required.

```sh
for worker in core civ5 civ6 civ7; do
  pnpm build:worker "$worker" && pnpm dry-run:worker "$worker" || exit 1
done
node tools/verify/worker-builds.ts
```

The comparison checks every packaged file against the full production build. Keep the permanent redirect from `www.civilopedia.app` to `https://civilopedia.app` at the zone level. Protect staging with Cloudflare Access or an edge `X-Robots-Tag: noindex` rule.
