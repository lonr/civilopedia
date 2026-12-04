# Stage 7 production release packet · 2026-12-04

## Candidate

Civilopedia release `5767da15f81b6957` from source commit `ba5cc5254dc204ec3f20f4382e7458307223f3b1`. Combined and indexable at `https://civilopedia.app`. Uses the existing root manifest URL, PWA identity, scope and launch URL. The manifest declares localized app names, descriptions and shortcut labels for all 12 site locales, with English defaults. Shortcut destinations retain their existing routes. The staging fixture that revised the Warrior article is outside this candidate.

The isolated checkout, logs, local preview evidence and source bundle are in `stage-7-candidate/` beside this packet. Keep its complete `checkout/dist/client/`, matching `checkout/generated/` and the packaged release together. The incremental Git bundle at `stage-7-candidate/manifest-localization.bundle` requires `53def59657ed48ec8ddbaedb3f40a5a7bc918cce`. Its SHA-256 is `60dfa3d0c187b5dc0e81c1998c49e16176f21818251bed0530793cf24da84c94`. Fetch its `refs/heads/dev` into a scratch checkout and verify the exact candidate commit before rebuilding on the runner.

The package is at `stage-7-candidate/checkout/artifacts/solid/worker-releases/5767da15f81b6957/`. Inventory SHA-256 is `7bb819512276bdcf99b4374c81c0aa898bded8be280456b8f839a13072090709`. The combined client digest in the inventory is `ef04c1e547bf5af7f02a71ef5f8999ecd64f14a864aeda300f296479d38ab490`. The manifest is in Core only, with SHA-256 `39b570bc663653dc79b187657ee2bbf9fac29ba8bb728b8d5785f7e6f8b3436e`.

| Worker | Files | Raw bytes | Paid slots remaining |
| --- | ---: | ---: | ---: |
| civilopedia | 2,346 | 363,962,923 | 97,654 |
| civilopedia-civ5 | 20,012 | 1,478,189,128 | 79,988 |
| civilopedia-civ6 | 52,190 | 4,250,811,290 | 47,810 |
| civilopedia-civ7 | 24,998 | 1,750,786,121 | 75,002 |

## Verification

Node 24.18.0, pnpm 12.15.0, Wrangler 4.152.0 and Chrome 158.0.8127.108. Node passed 95 tests. The Python extraction environment passed 22 asset and 24 snapshot tests. Typecheck passed. The indexable combined build and logical verifier passed in 196.63 seconds, covering 99,539 files, 97,197 HTML files and 87 offline packs. The complete client contains 7,843,680,507 bytes. The largest file is 5,141,713 bytes. The complete candidate has 461 slots below the repository's 100,000-file Paid budget before any bootstrap-specific controls.

The package verifier and all four locked Wrangler dry runs passed. The first dry-run command exited zero but reported sandbox errors writing Wrangler debug logs to its default location. All four dry runs passed again with `WRANGLER_LOG_PATH` set to writable paths beside the build logs. The game route warnings matched the intended paths.

```sh
export BUILD_GAME=all SITE_URL=https://civilopedia.app SITE_NOINDEX=0
export BUILD_SOURCE_COMMIT=ba5cc5254dc204ec3f20f4382e7458307223f3b1
pnpm --config.verify-deps-before-run=false build
node tools/deploy/assets.ts package "$BUILD_SOURCE_COMMIT"
env -u CLOUDFLARE_API_TOKEN WRANGLER_LOG_PATH="$PWD/wrangler-debug.log" node tools/deploy/assets.ts dry-run "$BUILD_SOURCE_COMMIT"
```

Chrome passed 79 checks with zero recorded errors against combined previews of the candidate and baseline A (`22f2c4ef3b8906f1`), including localized manifest values, existing shortcut and launch behavior, offline restart and the two-release browser transition. Report `stage-7-candidate/checkout/artifacts/solid/browser-report.json`, SHA-256 `6f565b234ca28373c8a62dfd5c73da735b4f03494782b820347aaa6dd0a0eb1f`. Local preview origins were `http://127.0.0.1:4476` and `http://127.0.0.1:4477`. Both servers were stopped. A separate check compared all 12 locales and three shortcuts to their sources and verified the service-worker integrity entry for the manifest.

## Stage 6 evidence carried forward

The maintainer reported nine gated staging selections, successful interruption/resume, stale-receipt rejection and full rollback on the standalone Codespaces runner. Current recorded staging state is A+ Core with all three games at baseline A, all at 100%. The complete staging A Core remains selectable at `4fe10f63-43eb-46ec-bef6-38438db3ebb4`. The journal had no pending operation and matched its private backup. The first B+ browser restart missed the shell and passed after the shell was ready. After rollback, the A shell read a B-era saved article offline. Connected Builds returned HTTP 401 / 12006 before connection. Use the qualified standalone runner and a distinct production ledger.

## Proposed production cutover

Use `civilopedia` as the Custom Domain owner of `civilopedia.app`. Attach `civilopedia.app/civilization/5/*`, `civilopedia.app/civilization/6/*`, and `civilopedia.app/civilization/7/*` to `civilopedia-civ5`, `civilopedia-civ6`, and `civilopedia-civ7` respectively. Keep the production PWA and shared assets on Core. Follow the [bootstrap procedure](../../../docs/cloudflare-builds.md#bootstrap-and-trusted-baseline). Serve and probe the complete candidate on Core first. Attach one game route at a time and verify ownership, articles, 404s and query-preserving redirects before switching Core to the smaller partition. Verify the canonical origin, shared assets, localized manifest, service worker and offline restart on the production hostname.

Keep a verified, selectable complete Core until every game route passes. If recovery is needed after the Core partition switch, restore and probe the complete delivery path before detaching newly attached routes in reverse order. Restore the reviewed prior bindings and active deployment as specified by the production recovery snapshot.

## Pending approval

No production API calls, deployments, DNS changes or route changes were made. Before a cutover, obtain production inspection authorization and capture the approved account and zone, current DNS and routes including overlaps, Worker tags, exact active deployments and versions, preview and Git deployment settings, and the complete prior recovery version. Verify the candidate bytes and available capacity on the owning runner. Record the reviewed production recovery commands, authorization for this exact candidate and routing changes, and the expected production impact before making changes.
