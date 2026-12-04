# Stage 7 production cutover handoff · 2026-12-04

## Summary

Production cutover of Civilopedia release `5767da15f81b6957` (source commit `ba5cc5254dc204ec3f20f4382e7458307223f3b1`) is **complete and verified** on `https://civilopedia.app` across all four URL partitions. All 42 production HTTP, redirect, header, canonical, and Cloudflare Request Tracer ownership checks passed, `pnpm release inspect` matched the settled four-Worker topology, and a clean Chrome offline-restart check on `https://civilopedia.app` passed across two games. Both complete Core (`e333e0a5-35a3-4765-9262-e8990e4b8c77`) and legacy Civ VI (`5f71b035-64e9-48c1-af3e-ff1f34e93ba9`) remain selectable rollback anchors on `civilopedia`. Staging (`staging.civilopedia.app`) and apex mail DNS records (MX/SPF/DKIM) were untouched.

## Candidate

Civilopedia release `5767da15f81b6957` from source commit `ba5cc5254dc204ec3f20f4382e7458307223f3b1` (branch tip `d4d1541` before this handoff). Combined and indexable at `https://civilopedia.app`. Uses the existing root manifest URL, PWA identity, scope and launch URL. The manifest declares localized app names, descriptions and shortcut labels for all 12 site locales, with English defaults. Shortcut destinations retain their existing routes. The staging fixture that revised the Warrior article is outside this candidate.

The verified runner build matched the Mac candidate inventory SHA-256 `7bb819512276bdcf99b4374c81c0aa898bded8be280456b8f839a13072090709` byte for byte. The combined client digest in the inventory is `ef04c1e547bf5af7f02a71ef5f8999ecd64f14a864aeda300f296479d38ab490`. The manifest is in Core only, with SHA-256 `39b570bc663653dc79b187657ee2bbf9fac29ba8bb728b8d5785f7e6f8b3436e`. Keep the verified Mac backup (`dist/client/`, `generated/`, and `artifacts/solid/worker-releases/5767da15f81b6957/`) together as the durable candidate archive.

| Worker | Files | Raw bytes | Paid slots remaining | Uploaded / reused | Wall time |
| --- | ---: | ---: | ---: | --- | ---: |
| `civilopedia` (complete anchor) | 99,539 | 7,843,680,507 | 461 | 63,893 uploaded / 35,645 reused | 1,241.76 s |
| `civilopedia-civ5` | 20,012 | 1,478,189,128 | 79,988 | 20,011 uploaded (cold) | 157 s |
| `civilopedia-civ6` | 52,190 | 4,250,811,290 | 47,810 | 52,189 uploaded (cold) | 635 s |
| `civilopedia-civ7` | 24,998 | 1,750,786,121 | 75,002 | 24,997 uploaded (cold) | 206 s |
| `civilopedia` (partitioned Core) | 2,346 | 363,962,923 | 97,654 | 68 uploaded / 2,276 reused | 13 s |

Network wire bytes were not separately measured by Wrangler; asset counts above reflect Wrangler's reported uploaded/reused static assets (excluding `_headers`/`_redirects` controls handled separately).

## Settled production state

| Owner | Worker | Service tag | Active version (100%) | Active deployment | Subdomain / previews |
| --- | --- | --- | --- | --- | --- |
| Core | `civilopedia` | `fb7eea7a904142a5893fc76524eea731` | `33c120e9-45fb-4695-95bc-813334fef66c` | `a23232d1-d065-4096-a924-1ad4ca47d410` | `workers.dev` enabled, previews enabled (preserved as approved) |
| Civ V | `civilopedia-civ5` | `02b6208911f54032af1947716fca6d20` | `5c670651-5c56-4855-aee1-f8c8e096a11c` | `384bebee-769b-49d7-ad1e-e23051a0f311` | `workers.dev` disabled, previews disabled |
| Civ VI | `civilopedia-civ6` | `88f34a00f5a747bfb27a741d208c9daf` | `5fb7f3aa-85b5-4bdd-9649-bf72b1987d92` | `f9750391-2739-4640-9dc2-40b06c525455` | `workers.dev` disabled, previews disabled |
| Civ VII | `civilopedia-civ7` | `2abe873f9f1c4a07ab8caf00abe5ef94` | `ac78c409-27b1-482b-90a6-cce2d8f72e59` | `b44a1610-8e4f-4637-9843-2ad2067d1f55` | `workers.dev` disabled, previews disabled |

- **Custom Domain:** `civilopedia.app` → `civilopedia` (Domain ID `2eeac85958c2a565beb33300537474f14236b5cc`, cert `fd6cb3d7-9ac9-400a-a852-e56768ef0c7f`).
- **Native Routes:**
  - `civilopedia.app/civilization/5/*` → `civilopedia-civ5` (Route ID `dadd21c69efc4f95b3c2025f6ce9d57b`)
  - `civilopedia.app/civilization/6/*` → `civilopedia-civ6` (Route ID `0d51aca0c272463d9d424b28c0ea04b1`)
  - `civilopedia.app/civilization/7/*` → `civilopedia-civ7` (Route ID `ed31c40c76ad4443bebec66b7fa2a958`)
- **Settled `pnpm release inspect` routing digest:** `1fc4d70317d512e395f9c751c7e245e64c8893555775b9447923b4d5d933e1a1`.
- **Builds fencing:** Maintainer attested via the Cloudflare dashboard that Git Builds is disconnected on `civilopedia` and no build was queued or running. The three new game Workers have no Git connection.

## Verification

### Pre-cutover local verification

Node 24.18.0, pnpm 12.15.0, Wrangler 4.152.0 and Chrome 158.0.8127.108. Node passed 95 tests. The Python extraction environment passed 22 asset and 24 snapshot tests. Typecheck passed. The indexable combined build and logical verifier passed in 196.63 seconds, covering 99,539 files, 97,197 HTML files and 87 offline packs (7,843,680,507 bytes, largest file 5,141,713 bytes). All four locked Wrangler dry runs passed on both the Mac and the Codespaces runner. Chrome passed 79 local checks against combined previews of `5767da15f81b6957` and baseline A (`22f2c4ef3b8906f1`), report SHA-256 `6f565b234ca28373c8a62dfd5c73da735b4f03494782b820347aaa6dd0a0eb1f`.

### Live production cutover verification

1. **Complete Core replacement on `civilopedia.lonr.workers.dev`:** Selected complete `5767da15f81b6957` (`e333e0a5-35a3-4765-9262-e8990e4b8c77`, deployment `618c80aa-8274-47eb-a5f2-6a5c5216238d`). 6/6 live probes matched exact SHA-256 bytes (Civ V/VI/VII deep links, 12-locale `manifest.webmanifest`, `library.json`, release-pinned `sw.js`).
2. **Apex Custom Domain on complete Core:** Bound `civilopedia.app` to `civilopedia`. 42/42 HTTP, canonical, header, query-preserving redirect, and Cloudflare Request Tracer checks passed (all 16 traces owned by `civilopedia`).
3. **Sequential game route cutover:** Provisioned `civilopedia-civ5`, `civilopedia-civ6`, and `civilopedia-civ7` with no public routes or preview endpoints. Attached routes one at a time in V → VI → VII order. Each step passed 42/42 checks on attempt 1 with Request Tracer confirming exact per-Worker ownership.
4. **Partitioned Core switch:** Uploaded and selected partitioned Core (`33c120e9-45fb-4695-95bc-813334fef66c`, deployment `a23232d1-d065-4096-a924-1ad4ca47d410`). 42/42 checks passed on attempt 1, including `308` query-preserving redirects for all three bare prefixes (`/civilization/{5,6,7}?stage7=bare` → `/civilization/{5,6,7}/?stage7=bare`), game-owned and Core-owned 404 pages, immutable cache headers on `/assets/`, `/content/5767da15f81b6957/`, and `/media/`, `no-cache` on `/sw.js`, canonical `https://civilopedia.app` links, and exact Worker ownership on all 16 traced paths.
5. **Production browser offline-restart check:** Chrome for Testing `158.0.8127.18` on a clean profile verified Civ VII online navigation and `/manifest.webmanifest`, installed root-scoped `https://civilopedia.app/sw.js` with release-pinned cache `civilopedia-shell-5767da15f81b6957` (no Web Analytics beacon in cached shell), saved `5/base/en-US` (29 files, 6,560,971 bytes) and `6/gathering-storm/en-US` (194 files, 15,067,945 bytes), closed Chrome, relaunched completely offline (`--host-resolver-rules=MAP * ~NOTFOUND`), and reopened both `Aqueduct` and `Warrior` from the service worker (`fromServiceWorker: true`, `offline: true`, `beacon: false`) with zero page errors.
6. **Isolation and integrity checks:** Verified apex MX/TXT DNS records unchanged before and after cutover; verified staging Workers (`civilopedia-staging` at A+ and staging game Workers at A) untouched.

### Private runner evidence references (outside Git)

- Preflight & cutover draft: `/workspaces/.civilopedia-stage7-preflight.zWCptl0z/`
- Complete Core replacement & probes: `/workspaces/.civilopedia-stage7-replacement.qCYv0mSj/`
- Cutover snapshots, route IDs, probes, inspect & browser report: `/workspaces/.civilopedia-stage7-cutover/`
  - `01-complete-apex-probes.json` SHA-256 `e6059f5533f8e00d728f2277d9d1759b1fd42251bde7c0917e40a8fb1eac38c9`
  - `03-route5-probes.json` SHA-256 `437d0aec1b86e84f63f3de994df2a78bb691e5bc15baa75e2fa0a2bcbd47800f`
  - `04-route6-probes.json` SHA-256 `d5f73a067f62858278e9f726dce30da23f05fb6c53e4aa0be0741dcbe02b911e`
  - `05-route7-probes.json` SHA-256 `5e9aa8d302fb58fecc0fc069ea95a3d36a3b0d5c1f481016e0a1a382d2bcda30`
  - `06-partitioned-probes.json` SHA-256 `8725fdea0d14d163d59096a574acfe1c3877003c36b4d8f8b6dffe71d7766b41`
  - `07-settled-inspect.json` SHA-256 `7b51e165c863d32f796ec909651e0fd641a40a37500163a8f29be6bc5daf7813`
  - `08-prod-browser-report.json` SHA-256 `ef24cdb64dce814fc165687ba412e999f0834b343fcb7e6b9b60ad14dff95105`

## Rollback window and cleanup conditions

- **Undo partitioning while keeping `civilopedia.app` live:** Select complete Core `e333e0a5-35a3-4765-9262-e8990e4b8c77` at 100% on `civilopedia`, probe all three game deep links directly against Core (`https://civilopedia.lonr.workers.dev`), then detach production routes in reverse order (`ed31c40c76ad4443bebec66b7fa2a958` → `0d51aca0c272463d9d424b28c0ea04b1` → `dadd21c69efc4f95b3c2025f6ce9d57b`).
- **Undo the apex launch:** Only with separate approval, detach all three game routes first, delete Custom Domain `2eeac85958c2a565beb33300537474f14236b5cc`, reselect legacy version `5f71b035-64e9-48c1-af3e-ff1f34e93ba9` on `civilopedia`, and verify legacy `workers.dev` delivery and unchanged apex mail DNS records.
- **Future releases and cleanup:** Release `5767da15f81b6957` is now the settled canonical production baseline (`parent: null` for the first serialized production release plan built from `07-settled-inspect.json`). Keep the verified Mac backup of `5767da15f81b6957` and the private cutover records until the next production release has been staged, activated, verified, and explicitly retired via `pnpm release close`. Preserve independent-network verification from the maintainer's network as a recommended follow-up spot check.
