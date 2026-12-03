# Stage 4 handoff · local upgrade and rollback · 2026-12-04

**Passed. Stage 5 is next.** Implementation revision `826c5d40d671f29b0517a0049f24b1b5d5d53a21` on `dev`. The starting checkout was `c564f5c0067cbf2624376491b896bd03347d8358`. The Stage 3 candidate inventory and browser report still matched their recorded pins. The tested sequence, every reachable ownership row, failure actions, cleanup conditions and proposed edge gate are in [the compatibility protocol](../../../docs/partitioned-release-compatibility.md).

## Release inputs

Both indexable combined builds contain 99,539 files, 97,197 HTML pages and 87 packs. Both passed the logical verifier at build and again on the packaged snapshot. A includes release-pinned shell integrity. B changes the compiled masthead icon reference (192 to 512) and the Gathering Storm English Warrior title to “Warrior (revised)” in the isolated normalized locale and its manifest checksum. No fixture changes entered the application's production data.

| | A | B |
| --- | --- | --- |
| Source commit | `24674b1855852edf412297db8a1cade6cfb8356d` | `6faeb50f22e03ccf71de9940aaa86ae8df40fa66` (local fixture checkout) |
| Release | `fe8c9914b618fc44` | `9fac527e5b3f75ba` |
| Canonical inventory SHA-256 | `5b7edded6793685fa5695e0d017f4947fd02696c2bc38d340bd3b7a2590a5299` | `f43458dfd1256cf0c4e3a91c2a4f411520fd15dbadd211a2f913a7977b0fab29` |
| Transitional Core tree SHA-256 | `075e9aee088fb2c633e40e98c92ba63cd8f6af3a4ac589627f3a8db554a41b27` | `e15f89986718ff6d714ce6098f03e1f4b1a8cafae203bce234dfaa288d066232` |

Each transitional Core serves 3,839 files totaling 684,433,149 bytes. Each retains 1,492 peer content files and one JS bundle. Additional bytes are 320,474,726 for A+ and 320,474,626 for B+. Core has 96,161 Paid file slots free. V, VI and VII have 20,012, 52,190 and 24,998 files respectively; the smallest remaining game budget is 47,810. The largest file in either deployment is 5,141,713 bytes. Both extra Core trees plus configs and inventory measured 1,543,992 KiB with `du -sk` on APFS. This includes blocks reported for cloned files. Retention took 43.02 seconds, including hashing all eight canonical trees. The transition inventory SHA-256 is `2d908e5f7baf1d95aec1f1f54073465ef3d158b37ff50edf19a654b08d12f2a0`.

## Replay in this checkout

```sh
e=artifacts/solid/partition-rollout
A="$e/stage-4-A/artifacts/solid/worker-releases/fe8c9914b618fc44"
B="$e/stage-4-B/artifacts/solid/worker-releases/9fac527e5b3f75ba"
T="$e/stage-4-transition"
shasum -a 256 "$A/inventory.json" "$B/inventory.json" "$T/inventory.json"
node tools/verify/partition-transition.ts "$A" "$B" "$T"

# Recreate the union into a new directory from the pinned archives.
node tools/deploy/retention.ts "$A" 5b7edded6793685fa5695e0d017f4947fd02696c2bc38d340bd3b7a2590a5299 "$B" f43458dfd1256cf0c4e3a91c2a4f411520fd15dbadd211a2f913a7977b0fab29 "$e/stage-4-replay"
pnpm --config.verify-deps-before-run=false test
pnpm --config.verify-deps-before-run=false typecheck
```

For the original build of each isolated checkout, ran `BUILD_GAME=all SITE_URL=https://civilopedia.app SITE_NOINDEX=0 pnpm --config.verify-deps-before-run=false build`, then `node tools/deploy/assets.ts package "$(git rev-parse HEAD)"` there. Keep both isolated checkouts, their generated inputs, canonical packages and the transition directory. On another machine, transfer both verified canonical packages privately and compare against the pins above. B's fixture commit is in the isolated B checkout. Artifacts have not been uploaded.

## Observed results

Chrome 158.0.8127.108 passed the mixed-state tests at `http://127.0.0.1:52623`. A first installer fetched a changed stable response across the switch, rejected the mixed shell and succeeded on retry in each direction. The old tab read a cold bundle and chapter, the fresh tab hydrated the changed article, and a download held across the Core switch published its original content. After expiry, an unsaved old tab recovered through the reload button. After closing Chrome and relaunching offline, the B shell displayed A's saved **Warrior**. After rollback the A shell displayed B's saved **Warrior (revised)**. Both directions checked rejected local artifact selections and recovery from each partial game switch. See `stage-4-browser.log` and `stage-4-retention.log` beside this handoff.

Node passed 94/94, typecheck passed and the existing browser suite passed 79 checks with zero errors. To reproduce the latter, run `PORT=4464 node tools/dev/preview.ts` in `stage-4-A`, `PORT=4465 node tools/dev/preview.ts` in `stage-3-alternate`, and `PROTOTYPE_ORIGIN=http://127.0.0.1:4464 BROWSER_ALTERNATE_ORIGIN=http://127.0.0.1:4465 pnpm --config.verify-deps-before-run=false test:browser` in `stage-4-A`. Report SHA-256 is `9313f5f7302e5de85d22f3d7b2acee65b5a02083ca87724d0eb3e5f889e19514` at `stage-4-A/artifacts/solid/browser-report.json`. Logs are `stage-4-{A,B}-{build,package}.log`, `stage-4-{baseline-browser,tests,types}.log`. Temporary servers were stopped.

**Stage 5 constraints.** Hold one explicitly pinned peer until all four owners converge and the recovery window is closed. A fresh mixed-version tab may need to retry offline setup after stable Core converges. Both sides of the tested protocol require release-pinned shell installation. Treat initial bootstrap from the legacy Stage 3 worker as a separate gate. No open local acceptance failures. Stage 2 holds the Wrangler evidence. The version observations and multi-location byte probes in the protocol still need authorized staging to measure edge propagation.
