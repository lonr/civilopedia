# Stage 5 handoff · local release operations · 2026-12-04

**Passed locally.** Implementation revision `55ba6ee7ce7f4dae02c165d54e5d0794d63c963d` on `dev`, starting from `b893d5e7bb364a7b64ae12d7e2723371f8d841c5`. The [operator guide](../../../docs/cloudflare-builds.md#serialized-version-releases) covers bootstrap, six version uploads, one gated traffic selection per invocation, resume, rollback and retirement. One persistent POSIX runner owns the credential, journal and lock for both local and CI submissions.

## Evidence and replay

All paths below are relative to the checkout unless stated otherwise. Logs and the local-only synthetic plan are beside this handoff. The [Stage 4 handoff](stage-4.md) identifies the two private canonical archives, fixture revisions and transition directory. Their inventory pins still matched:

| Archive | Inventory SHA-256 |
| --- | --- |
| A · fe8c9914b618fc44 | `5b7edded6793685fa5695e0d017f4947fd02696c2bc38d340bd3b7a2590a5299` |
| B · 9fac527e5b3f75ba | `f43458dfd1256cf0c4e3a91c2a4f411520fd15dbadd211a2f913a7977b0fab29` |
| stage-4-transition | `2d908e5f7baf1d95aec1f1f54073465ef3d158b37ff50edf19a654b08d12f2a0` |

```sh
e=artifacts/solid/partition-rollout
shasum -a 256 "$e"/stage-4-{A,B}/artifacts/solid/worker-releases/*/inventory.json "$e/stage-4-transition/inventory.json"
pnpm --config.verify-deps-before-run=false release verify "$e/stage-5-local-plan.json"
pnpm --config.verify-deps-before-run=false release dry-run "$e/stage-5-local-plan.json"
pnpm --config.verify-deps-before-run=false test
artifacts/civ5-venv/bin/python -m unittest discover -s tests/assets -v
artifacts/civ5-venv/bin/python -m unittest discover -s tests/snapshots -v
pnpm --config.verify-deps-before-run=false typecheck
BUILD_GAME=all SITE_URL=https://civilopedia.app SITE_NOINDEX=0 pnpm --config.verify-deps-before-run=false build
```

- **Controller simulation.** 95/95 Node tests passed. Separate Python processes contended for the lock, observed a partial upload and an activation whose reply timed out, recovered a killed rollback, rejected stale gate evidence, a changed script tag, changed deployment ID, wrong-owner version and superseded job. A request known to have failed before sending needed fresh retry evidence. See `stage-5-tests.log` and `tests/tooling/release.test.ts`.
- **Local Wrangler validation.** Verification rehashed both canonical releases and both transitional Cores. Wrangler 4.152.0 exited successfully for six route-free staging-name dry runs. See `stage-5-verify.log` for the exact digests and `stage-5-dry-run.log` for Wrangler output. The reported 0.42 KiB is synthetic module output. Edge upload volume is unmeasured. Both single-Worker CI bindings were checked against the installed Wrangler and exercised by the controller tests.
- **Application checks.** Python passed 22/22 asset and 24/24 snapshot tests in the extraction environment. Typecheck passed. The combined build and its logical verifier passed in 178.14 s with 97,197 HTML pages, 99,539 files, 87 packs and 7,843,676,007 bytes. See `stage-5-{assets-full,snapshots-full,types,build}.log`.
- **Browser.** Chrome 158.0.8127.108 passed all 79 checks, including offline restart and the transition from `fe8c9914b618fc44` to alternate `2f763270158df24b`. Replay in three shells as below. The two loopback servers were stopped. See `stage-5-browser.log` and `stage-5-browser-report.json` (SHA-256 `9313f5f7302e5de85d22f3d7b2acee65b5a02083ca87724d0eb3e5f889e19514`).

```sh
PORT=4464 pnpm --config.verify-deps-before-run=false preview
(cd artifacts/solid/partition-rollout/stage-3-alternate && PORT=4465 node tools/dev/preview.ts)
PROTOTYPE_ORIGIN=http://127.0.0.1:4464 BROWSER_ALTERNATE_ORIGIN=http://127.0.0.1:4465 pnpm --config.verify-deps-before-run=false test:browser
```

## Next eligible stage

**Stage 6 awaits explicit maintainer authorization.** Proposed resources are the Custom Domain `staging.civilopedia.app`, Core `civilopedia-staging`, game Workers `civilopedia-staging-civ5`, `civilopedia-staging-civ6`, `civilopedia-staging-civ7`, and the three matching `/civilization/{5,6,7}/*` native Routes. Confirm the account, zone, proposed routing changes, scoped credentials, designated runner and desired staging end state. The Stage 5 plan contains synthetic identifiers solely for local verification. Create a reviewed staging plan from the approved baseline.

No open local acceptance failures. No Cloudflare mutation or edge observation took place. Native dispatch, propagation, upload timing/volume, rollback at the edge, visibility of version URLs and connected Builds permissions/identity, serialization and capacity still need staging evidence. Preserve the working complete Core through bootstrap. Follow the staging experiment and single-runner fallback in the operator guide.
