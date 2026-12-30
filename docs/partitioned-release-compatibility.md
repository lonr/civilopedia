# Serialized releases and rollback

Use this optional procedure when both releases must remain available during the switch. Normal pushes use [automatic activation](cloudflare-builds.md#automatic-activation). Before using this runner, pause `civilopedia-release` and wait for any activation to finish. Keep the four site upload jobs connected. Automatic releases do not update the runner's ledger. Reconcile its baseline with the actual live versions and matching verified archives before starting. Resume automatic activation only after the manual release is closed.

A is the current verified release and B is the candidate. Each canonical package has four Workers. A+ serves A's stable Core files with both releases' immutable assets. B+ serves B's stable files with the same two sets. Each game Worker uses its own canonical package throughout.

## Prepare and test the two packages locally

Archive each [verified package](cloudflare-builds.md#prepare-a-release-locally) with all four directories and `inventory.json`. Record the inventory SHA-256 independently. Retain the exact verified bytes through the rollback window. A commit ID alone cannot restore them.

Set `A` and `B` to the restored canonical directories, `A_SHA256` and `B_SHA256` to their trusted inventory hashes and `TRANSITION` to a new output path outside both directories. The second command uses installed Chrome and accepts `CHROME_PATH`.

```sh
node tools/deploy/retention.ts "$A" "$A_SHA256" "$B" "$B_SHA256" "$TRANSITION"
node tools/verify/partition-transition.ts "$A" "$B" "$TRANSITION"
```

[Retention](../tools/deploy/retention.ts) verifies both archives, including the service workers' pinned shell hashes. The first transition after migrating to `cf` can use a pinned pre-migration release as the previous archive. Its config is verified as data and all new packages use `worker.config.json`. Retention keeps missing peer files under `/assets/`, `/content/` and `/media/`. Shared immutable paths must match in size and SHA-256. It also retains missing game libraries under `/page-libraries/`. A shared game key uses the stable Core's compatible library. Each Worker must fit the [configured file budget](cloudflare-builds.md#prepare-a-release-locally). Keep the transition inventory and its independently recorded SHA-256. Never use a transitional Core as the input for another pair.

The [local transition test](../tools/verify/partition-transition.ts) exercises mixed versions, rollback and offline recovery. An install that crosses a stable shell change can fail its integrity check. Existing offline editions remain available. Retry setup after the stable Core converges.

## Establish the runner and baseline

Run the [controller](../tools/deploy/release.py) on one persistent POSIX runner per target with the project's Node and pnpm versions, Python 3.9+, Git and dependencies installed with `pnpm install --frozen-lockfile`. Use `BUILD_GAME=all`. The controller rejects runners bound to a single Worker through `CLOUDFLARE_CI_OVERRIDE_WORKER_NAME`, `CLOUDFLARE_CI_MATCH_WORKER_TAG` or their `WRANGLER_CI_*` equivalents.

Set `CIVILOPEDIA_RELEASE_STATE` to an existing private directory outside all archive roots on a filesystem with locking and atomic rename. Use one checkout and credential source. The controller locks each command and preserves job ownership in `ledger.json` between commands. Prevent other deployments and route edits throughout the release. Back up the journal, pins, plans and probe evidence after each transition. For recovery, stop the old runner before restoring state and checking live deployments. Never start with an empty ledger to bypass a pending job.

Supply `CLOUDFLARE_API_TOKEN` through the runner's secret mechanism. Inspection needs script and route read access. Uploads and selections also need script write access. Keep bootstrap permissions for route, domain and DNS changes separate. Validate the target and credentials on staging.

The controller expects the [production routing](cloudflare-builds.md) or the corresponding staging setup, with `civilopedia-staging` on `staging.civilopedia.app` and `civilopedia-staging-civ5`, `civilopedia-staging-civ6` and `civilopedia-staging-civ7` on their respective game routes. It checks the Custom Domain, zone routes, service identities and a single active version at 100% per Worker.

Start from an established four-Worker release with independently verified versions and digests. The controller manages version selection on existing routes. Provisioning Workers, changing DNS and migrating from a single Worker are outside this procedure.

## Review the release plan

Mount A, B and the transition directory read-only at stable absolute paths. Confirm the previous versions are still selectable. Keep the original baseline and both transitional Cores through the rollback window. See [Cloudflare versions and deployments](https://developers.cloudflare.com/workers/versions-and-deployments/).

Create `target.json` with `host`, `account` and `zone`. The latter two are Cloudflare IDs. Inspect the live configuration.

```sh
pnpm release inspect target.json > observed.json
```

Review all zone routes, including wildcards. Compare the domain, tags, deployments and versions with the trusted baseline. Create `plan.json` with the three target fields and the following values.

| Field | Value |
| --- | --- |
| `routing` | Reviewed route digest from inspection |
| `workers` | Reviewed `core`, `civ5`, `civ6` and `civ7` objects with `tag`, `deployment` and `version` |
| `job` | Fresh lowercase UUID |
| `parent` | Last closed job UUID, or JSON `null` for the first job |
| `a`, `b`, `transition` | Each an object with absolute `root` and trusted inventory `sha256` |

For production, find matching uploads using the plan above and the verified combined archive from the same commit.

```sh
pnpm release candidates plan.json
```

Add the returned `builds` object to the plan. It maps `core`, `civ5`, `civ6` and `civ7` to four distinct version UUIDs. Discovery is read-only. It checks each Worker's deployable versions against the markers recomputed from B. If a version is missing, wait for its job or retry it at that revision. If retries created duplicate matches, compare the successful upload receipts and pin the reviewed UUIDs explicitly. Staging uses direct runner uploads and omits `builds`.

Keep this plan unchanged through recovery. The next job must inherit the closed job's surviving archive and active deployments.

## Verify and stage

```sh
pnpm release verify plan.json
pnpm release dry-run plan.json
pnpm release begin plan.json
pnpm release upload plan.json
pnpm release status plan.json
```

Verification recomputes both asset sets and checks the staged files and capacity. Dry run assembles a temporary assets-only build output and invokes `cf workers versions create --prebuilt --dry-run` for each of the six packages without credentials. In production, `begin` checks the live baseline and verifies all four pinned versions before claiming the job. `upload` rechecks them and stages only A+ and B+. It cannot replace a missing build with a local upload. Staging uploads all six packages. Neither action changes traffic. Check for all six receipts before activation.

## Probe and switch traffic

Before each selection, confirm the current deployment with `status`. Probe the public origin from multiple locations using ordinary and cold cache keys. Check the stable library, service worker and offline HTML against the active Core inventory. Check body hashes and immutable cache headers for release-specific JavaScript, versioned content and retained media. Check that each game page's preloaded library returns the expected game key and the page hydrates. Probe each changed game page and the other owners. After selecting A+ and until retirement, check both immutable sets. Hold the current step on any failed or inconsistent probe.

Archive each probe report. Supply a fresh receipt for the intended action, for example `{"challenge":"<status.challenges.activate>","report":"<private report reference>"}`. The controller validates the challenge against the current job and state. The operator reviews the actual probe results.

```sh
pnpm release activate plan.json evidence.json
pnpm release status plan.json
```

Each activation selects one version at 100%. Repeat with fresh evidence in this order.

| Active Core | Game Workers already at B | Next selection |
| --- | --- | --- |
| A | None | A+ |
| A+ | None | V at B |
| A+ | V | VI at B |
| A+ | V and VI | VII at B |
| A+ | All | B+ |
| B+ | All | Probe and hold both releases through the recovery window |

## Recover or roll back

After an interrupted command, run `pnpm release status plan.json` and `pnpm release resume plan.json`. The controller reconciles matching upload or deployment annotations. If the outcome remains unknown, check for in-flight work and observe again. Only after confirming the earlier request cannot still commit, use `pnpm release resume plan.json retry-evidence.json` with the current resume challenge and incident report. Investigate duplicate receipts, identity or route changes and split traffic before proceeding.

```sh
pnpm release rollback plan.json rollback-evidence.json
pnpm release status plan.json
```

Rollback prevents further activation on this job. Repeat one selection at a time with fresh rollback evidence. From B+, restore V, VI, VII and then A+. From a partial rollout on A+, restore changed games in reverse order. Keep the two immutable sets available until the window closes.

## Close the recovery window

Confirm that all three game Workers and the stable Core agree on the survivor. Complete propagation checks before retiring the peer. With fresh close evidence, run `pnpm release close plan.json close-evidence.json` to select the canonical Core. Check status, probe again and close with a new receipt. If the canonical survivor was already active, one close can finish the job. Confirm `closed` before starting another release.

After closure, a one-Worker rollback can strand pages without their assets. Prepare and verify a new pair for any later reversal. Saved editions keep their own bytes. An unfinished download that needs retired files may need to restart from the current page.
