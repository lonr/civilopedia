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

`artifacts/solid/worker-releases/<release>/inventory.json` records the source revision, SHA-256 of each relative path's bytes, per-tree digests, counts, bytes and headroom. Each sibling `core|civ5|civ6|civ7` directory contains its own Wrangler config (with `workers_dev: false`, `preview_urls: false`, and `observability.traces.enabled: true`) and `assets/` upload root. All paths within those roots retain their original spelling. Each Worker needs an identical root `_headers` and rendered `404.html`, plus per-partition `_redirects` for upper prefix canonicalization. Controls count toward the conservative budget. Each artifact allows 100,000 files by default, 20,000 with `ASSET_FILE_LIMIT=20000`, and 25 MiB per file. Verification warns above 90% of the selected count. Also configure a zone-level `www.civilopedia.app` → `https://civilopedia.app` permanent redirect and protect `staging.civilopedia.app` with Cloudflare Access or an edge `X-Robots-Tag: noindex` rule.

The dry-run command checks the recorded four artifacts and their effective configurations with the locked Wrangler and invokes four local dry runs. Run `node tools/verify/worker-responses.ts artifacts/solid/worker-releases/<release>` for independent loopback HTTP probes of all four configurations. Version staging and traffic operations use the serialized release procedure below.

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

## Serialized version releases

Run the controller on **one persistent POSIX runner per target**, with one service identity, checkout and credential source. Both local operators and CI invoke commands there. Provision a permanent private directory, e.g. `/srv/civilopedia/staging/state`, with local filesystem locking and atomic rename. Set `CIVILOPEDIA_RELEASE_STATE` to its absolute path in the runner service configuration. Restrict write access and credentials to that runner. Disable other deploy jobs, dashboard deployments and route edits during a release. Independent workspaces, per-job locks and copies of the ledger cannot serialize writers. Cloudflare's deployment POST has no compare-and-swap against the version observed by this controller.

The controller takes a nonblocking OS lock for each command and keeps ownership between commands in `ledger.json`. It fsyncs intents before remote writes and retains completed jobs, observations, route snapshots, archive pins, artifact digests, both sets of version IDs and gate evidence references. Back up the whole state directory and referenced evidence privately after each transition. Before disaster recovery, fence the old runner, restore the latest journal and pinned archives, then run status. Stop on any disagreement with live deployments, tags or routes. Initializing an empty directory is a first-bootstrap operation.

### Bootstrap and trusted baseline

Bootstrap requires separate authorization for the account, zone, hostname, four Worker names and routing changes. The proposed staging Custom Domain is `staging.civilopedia.app` on `civilopedia-staging`. Proposed Routes are `staging.civilopedia.app/civilization/5/*`, `/civilization/6/*` and `/civilization/7/*` on `civilopedia-staging-civ5`, `civilopedia-staging-civ6` and `civilopedia-staging-civ7` respectively. Production uses the names in the ownership table. Confirm staging isolation and the account-specific permissions with the maintainer.

1. Save the existing zone routes, DNS/Custom Domain bindings, Worker tags, active deployment IDs and complete working Core version. Establish a verified, capacity-checked, pinned-shell **complete A** at the hostname. Probe full A pages and shared resources with all three routes detached. Keep that version selectable through routing cutover. If it cannot fit or a legacy installer is still the baseline, resolve bootstrap before continuing.
2. Separately provision the three game Workers with A bytes and no public game routes. Review preview URL visibility. Attach the three native routes one at a time under the routing authorization, verifying each owner, bare prefix and missing page. On failure remove the new bindings in reverse and restore the saved routing snapshot while the complete A Core is live.
3. Once all routes pass, select the verified canonical partitioned A Core, retain the complete Core version, and repeat the probes. To reverse this bootstrap after Core was reduced, restore and probe the **complete** Core before removing routes. Associate the settled four version IDs with A's verified digests in the bootstrap evidence. Ordinary releases start from this established topology and use version operations only.

For inspection use an account token with Workers Scripts Read and zone Workers Routes Read. For version upload and selection use account Workers Scripts Write and zone Workers Routes Read. Supply `CLOUDFLARE_API_TOKEN` via the runner secret mechanism. Pin the account ID in the plan. Bootstrap additionally needs approved zone Workers Routes Write and the permissions to configure the Custom Domain and its DNS in the authorized zone. Keep those rights and any Builds administration separate. Validate actual token scope on staging. [Worker domains](https://developers.cloudflare.com/api/resources/workers/subresources/domains/methods/list/) and [deployment creation](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/methods/create/).

### Prepare a release plan

Mount the archived canonical A and B packages and the transition directory read-only at stable absolute paths on the runner. Retrieve the two canonical pins from the trusted build/previous-release records independently of the downloaded bytes. Restore or regenerate the transition with the compatibility protocol and record its independently approved inventory hash. Keep both canonical archives, both transitional Cores, the release journal, original complete Core reference and probe evidence in private durable storage through the rollback window. Check that previous versions remain deployable before opening or extending the window. Cloudflare limits selectable historical versions. If one has expired, reconstruct from verified archived bytes and obtain a new approved recovery baseline. [Version retention](https://developers.cloudflare.com/workers/versions-and-deployments/).

Create `target.json` with `host`, `account` and `zone` (the latter two are Cloudflare IDs). On the authorized runner:

```sh
pnpm release inspect target.json > observed.json
```

Review all zone routes, including wildcards, for competing ownership. Compare the four observed deployment/version IDs and service tags to the **independently approved** A baseline and the Custom Domain to the bootstrap snapshot. Build `plan.json` from the three target fields, the reviewed `routing` digest and `workers` object from inspection. Add these fields:

| Field | Value |
| --- | --- |
| `job` | Fresh lowercase UUID for this release attempt |
| `parent` | Last closed job UUID, or JSON null for the first baseline |
| `a`, `b`, `transition` | Each an object with `root` (absolute archive directory) and `sha256` (trusted inventory hash) |
| `workers` | Exactly `core`, `civ5`, `civ6`, `civ7`, each with the reviewed `tag`, `deployment`, `version` |

Use the identical plan throughout recovery. A later job must inherit the closed survivor's pinned inventory and four exact active deployment IDs. Store the reviewed plan, inspection and build revision with the archives. Do not put evidence, plans, or the journal inside an assets directory.

### Stage bytes, change traffic and recover

```sh
pnpm release verify plan.json
pnpm release dry-run plan.json
pnpm release begin plan.json
pnpm release upload plan.json
pnpm release status plan.json
```

Verification rehashes both source packages, recomputes both immutable unions and checks the staged trees and capacity. Dry run invokes the locked Wrangler six times, without credentials. Begin claims the release after comparing live state to the reviewed baseline. Upload stages A+, B+, the three B game versions and canonical B Core using route-free configurations. Production names and staging names are derived from the four fixed owners. The runner checks the remote service tag for every owner. The previous A versions come from the baseline. A game switch is eligible only after all six upload receipts exist.

For each traffic step, observe the current deployment and collect the multi-location byte and header probes in the [compatibility protocol](partitioned-release-compatibility.md). Archive the report. Create a receipt such as `{"challenge":"<status.challenges.activate>","report":"<private immutable report reference>"}`. The challenge binds the operation, job, mode, pending intent and deployment IDs. The operator attests to the report contents. The controller checks freshness, and the edge checks are carried out by the probes. Use the challenge for the specific command. After a failed probe, hold the current row.

```sh
pnpm release activate plan.json evidence.json
pnpm release status plan.json
```

Each activation selects **one** version at 100%. Repeat with fresh evidence for A+ → V at B → VI at B → VII at B → B+. Probe the final active state and retain both releases. For rollback run:

```sh
pnpm release rollback plan.json rollback-evidence.json
pnpm release status plan.json
```

Repeat one selection at a time with fresh evidence. From fully active B+, restore V, VI, VII, then A+. From a partial forward rollout restore changed games in reverse order while A+ continues serving both sets. Entering rollback prevents subsequent forward steps on that job. When the chosen survivor has converged, keep the window open until explicitly retired. To retire, use `pnpm release close plan.json close-evidence.json` to select its canonical Core, then use status, run the final probes and close again with the new receipt to admit the next job. If already serving the clean survivor, close records retirement immediately.

After an interrupted command run `pnpm release status plan.json`, then `pnpm release resume plan.json`. A matching Worker-scoped version annotation or deployment annotation plus the intended active version reconciles a lost response without a second write. Continue the original upload or the next gated selection. If the intent is still unobserved, check for an in-flight uploader/request and reobserve. Only after independently confirming the previous request failed and cannot still commit, use `pnpm release resume plan.json retry-evidence.json` with the fresh resume challenge and incident report. Ambiguous duplicate receipts, identity/route drift, split traffic or external deployments require investigation. Preserve the journal and last known working row.

### Clean runner and connected Builds experiment

Provision Node from `.node-version` (24.18.0), pnpm 12.15.0, Python 3.9+ on POSIX, Git, and the normalized data in the checkout. Use Chrome for browser verification and Pillow and Lupa for complete extraction tests. Install with `pnpm install --frozen-lockfile`. The pinned lock installs Wrangler 4.152.0. Budget disk for the combined build, both canonical archives and the two Core unions. The build and package commands are:

```sh
export BUILD_GAME=all SITE_URL=https://civilopedia.app SITE_NOINDEX=0
export BUILD_SOURCE_COMMIT=$(git rev-parse HEAD)
pnpm build
pnpm workers package "$BUILD_SOURCE_COMMIT"
```

For a **single standalone runner** (proven in Stage 6 on `staging.civilopedia.app` and used for the Stage 7 `civilopedia.app` cutover), execute those commands once, retain the canonical package privately, prepare the pinned transition and use the release commands above on the same persistent runner. Local and CI submissions must go through that identity and journal. Keep automatic Git deployments disconnected on all four Workers (`civilopedia`, `civilopedia-civ5`, `civilopedia-civ6`, `civilopedia-civ7`). On memory-constrained runners (for example 8 GiB RAM Codespaces), cold uploads of the complete candidate or Civ VI (~52,190 files) require swap or explicit Node heap/GC headroom so Wrangler 4.152.0 does not exhaust memory while hashing and batching assets.

For the **single connected Builds experiment**, connect only the staging Core. Set the build command to `pnpm install --frozen-lockfile && BUILD_GAME=all SITE_URL=https://civilopedia.app SITE_NOINDEX=0 pnpm build && pnpm workers package "$(git rev-parse HEAD)"`. For a proposed connected upload job, restore the reviewed plan and archives at their recorded paths, and provide the **same** serialized controller state and fencing as the operator path. Use `pnpm release begin "$RELEASE_PLAN" && pnpm release upload "$RELEASE_PLAN"` as the staging release branch deploy command and `node -e "console.log('Verification only')"` as the preview command. Recovery uses status/resume on the owning runner. Keep activation with the gated commands. Private archive transport and durable state provisioning are prerequisites to this experiment.

Wrangler 4.152.0's version-upload code applies `WRANGLER_CI_OVERRIDE_NAME` when the connected name differs. Its deployment helper also compares the account and `default_environment.script.tag` against `WRANGLER_CI_MATCH_TAG` on paths that call the helper. A per-command config name cannot prove four independent identities. The controller rejects either CI variable before release work. Keep the platform-provided environment intact. In Stage 6, Cloudflare's Builds API rejected the runner's account-scoped token with HTTP 401 / code 12006 before connection (Builds administration requires a user-owned token); connected four-Worker Builds remains untested and unapproved. Use the single standalone runner for staging and production releases. [Build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) and [Builds name override](https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/).

Stage 6 requires explicit authorization for the staging hostname, four named Workers, account/zone, route and Custom Domain changes, credentials and intended end state. Record effective identities, branch behavior, available disk/memory/time, cold and incremental bytes, preview URL visibility, each version and deployment ID, propagation probes across locations, partial failure and resume, rollback, and offline restart. Compare edge observations with the local compatibility evidence before considering production.
