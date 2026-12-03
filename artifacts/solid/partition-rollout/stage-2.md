# Stage 2 handoff · four Worker artifacts · 2026-12-03

Implementation `a5fea8979a5a8ba851d854d05c24cfb09f23ec55` on `dev`. The candidate is the existing Stage 1 combined build from `a4c9258e229856880a0c0a1759e14d23046af906`, logical release `2a662b6a4514210c`. Both `dist/client/library.json` and the build report matched before packaging. The indexable origin is `https://civilopedia.app`. Keep this checkout, its combined output, matching generated inventories and the packaged release together.

## Artifact inventory

`artifacts/solid/worker-releases/2a662b6a4514210c/inventory.json` has SHA-256 `61dcffee136fa2aa4499b1038dbf8dff1e08c80dade7dad865c05228574e57c5`. It records every file and the full tree digests. Each Worker directory beside it contains `assets/` and `wrangler.json`. Full paths are preserved.

| Directory | Files | Raw bytes | Largest file | Paid slots left | Tree SHA-256 prefix |
| --- | ---: | ---: | ---: | ---: | --- |
| core | 2,346 | 363,957,326 | 5,141,713 | 97,654 | c9828331617e |
| civ5 | 20,012 | 1,478,189,128 | 381,780 | 79,988 | 06e129fdd494 |
| civ6 | 52,190 | 4,250,811,290 | 288,111 | 47,810 | 9afbfc6c875d |
| civ7 | 24,998 | 1,750,786,121 | 150,026 | 75,002 | e61251e07028 |

The combined input contains 99,539 files / 7,843,674,910 bytes. Three extra copies each of the rendered 404 and headers, plus Core’s 111-byte redirect control, bring the four roots to 99,546 files / 7,843,743,865 bytes. Packaging requests copy-on-write, verifies the private combined snapshot, then renames its game subtrees. The repeat snapshot copy took 32.30 s. The end-to-end repeat took 185.51 s including logical verification, both artifact scans and temporary cleanup. The release directory measured 7,878,844 KiB with `du -sk` before runtime probes. This includes the inventory and configs. Shared physical blocks and peak disk use were not measured. The source and packaged 404 had distinct inodes, each with one link.

## Commands and evidence

From the repository root, using the existing candidate:

```sh
export BUILD_GAME=all
rev=a4c9258e229856880a0c0a1759e14d23046af906
release=artifacts/solid/worker-releases/2a662b6a4514210c
pnpm workers package "$rev"
pnpm workers package "$rev"
shasum -a 256 "$release/inventory.json"
pnpm workers verify "$rev"
WRANGLER_LOG_PATH=artifacts/solid/partition-rollout/stage-2-wrangler-debug.log pnpm workers dry-run "$rev"
WRANGLER_SEND_METRICS=false WRANGLER_LOG_PATH=artifacts/solid/partition-rollout/stage-2-runtime-debug.log node tools/verify/worker-responses.ts "$release"
BUILD_GAME=6 pnpm workers dry-run "$rev"  # expected exit 1
pnpm test
pnpm typecheck
```

The second package independently created and hashed a fresh snapshot, compared its serialized inventory byte-for-byte and rehashed both sets of four upload trees. The logical verifier checked 97,197 HTML files and 87 offline packs. All 91 Node tests and typecheck passed. Regression cases include a real combined tree above 20,000 files that passes logical verification and per-Worker Free budgets, and a synthetic inventory above 100,000 that fits when partitioned. Corruption tests cover extra, missing, altered, duplicated and misplaced files. Focused packaging, verification and dry runs fail before reading a candidate.

Locked Wrangler 4.152.0 resolves four distinct names and asset directories. Core uses a Custom Domain and the game configurations declare the three slash-bounded Routes. All four local dry runs exited 0. Wrangler warned that each game Route serves assets under the configured path and printed the intended full subtree. Its traversal count includes directories. The independent HTTP probes exercised serving behavior. Loopback HTTP verified the 200 bodies, all four rendered 404s, global security headers, no-cache service worker, immutable resource headers and three query-preserving 308s. The runtime probes launched each Worker separately. Stage 3 owns single-origin dispatch and browser/offline parity. Native edge routing, uploads and propagation still require authorized staging.

Logs are beside this handoff under `stage-2-{package-1,package-2,verify,dry-run,responses,focused-rejection,tests,types}.log`. Leave the pre-existing untracked rollout plan in place.

**Next eligible stage: 3.** In this checkout, rerun the inventory checksum and `pnpm workers verify "$rev"` above. Use `owner(pathname)` from `tools/deploy/partitions.ts` to select exactly one of the four `assets/` roots for partitioned preview. Compare with `stage-1-preview.jsonl` beside this handoff. The current `pnpm preview` still serves the combined build. No open Stage 2 acceptance failures.
