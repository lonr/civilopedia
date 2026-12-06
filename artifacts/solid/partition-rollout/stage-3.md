# Stage 3 handoff · one local origin · 2026-12-04

**Passed. Stage 4 is next.** Implementation `b15a72a7b2337b48dfc1e9a59e1c932384e56fa0` on `dev`. The primary candidate is the Stage 1 combined build from `a4c9258e229856880a0c0a1759e14d23046af906`, logical release `2a662b6a4514210c`. The local split origin was `http://127.0.0.1:4461`. Both temporary preview servers were stopped after verification.

## Inputs and evidence

Keep `dist/client/`, its matching `generated/` inputs and `artifacts/solid/worker-releases/2a662b6a4514210c/`. Inventory SHA-256 is `61dcffee136fa2aa4499b1038dbf8dff1e08c80dade7dad865c05228574e57c5`. The full logical verifier checked 99,539 files, 97,197 HTML pages and 87 offline packs. All four packaged tree digests matched the inventory.

| Worker | Tree SHA-256 |
| --- | --- |
| civilopedia | c9828331617e68fd38bdc883bc966ed7a76d9e0eec654fe7172429f2c16b302a |
| civilopedia-civ5 | 06e129fdd494af0d284caf0b289b27cafd518f342afd4a6c651509f8421c63e8 |
| civilopedia-civ6 | 9afbfc6c875d81e6df309ed3d54b77b9d2854a10b7a8d8c0de20122b6a9913b1 |
| civilopedia-civ7 | e61251e07028a42710f0dd976478fc69cdb10ff0342b80302c389b1fdee422c0 |

All 31 Stage 1 HTTP probes matched on status and SHA-256. The replay checked redirects and queries, content types, the immutable cache override, security headers, self-canonicals, language alternates and manifest identity. This included all three game articles, bare and slash prefixes, boundary misses, shared resources, robots and sitemaps. A regression fixture placed a missing game page in Core and the combined tree. The split served the selected game's own 404 bytes and headers.

Chrome 158.0.8127.108 passed 79 checks with zero recorded errors. The suite covered static reading without JS, hydration, cross-game history and chapter restoration, multi-game downloads and independent removal, saved deep links, interrupted downloads, offline restart and both directions of the real-version transition. Registration scope was the origin root and the active script was `/sw.js`. The preserved report is `artifacts/solid/partition-rollout/stage-3-browser-report.json` (SHA-256 `bfd9cd1c7a00ac49f598b20b08fbcc0baa0edac19f5908c49f45e4acce861ba1`). Node tests passed 92/92 and typecheck passed. Logs named `stage-3-{verify,http,browser,tests,types,alternate-build,alternate-verify}.log` are beside this handoff.

## Reproduce in this checkout

From the repository root, confirm the inputs exist and rerun:

```sh
export BUILD_GAME=all
evidence=artifacts/solid/partition-rollout
release=artifacts/solid/worker-releases/2a662b6a4514210c
shasum -a 256 "$release/inventory.json"
pnpm workers verify a4c9258e229856880a0c0a1759e14d23046af906
PORT=4461 node tools/dev/preview.ts --partitions "$release"
# Separate shell, from repo root
(cd artifacts/solid/partition-rollout/stage-3-alternate && PORT=4462 node tools/dev/preview.ts)
# Third shell, from repo root
node tools/verify/preview-baseline.ts http://127.0.0.1:4461 artifacts/solid/partition-rollout/stage-1-preview.jsonl
PROTOTYPE_ORIGIN=http://127.0.0.1:4461 BROWSER_ALTERNATE_ORIGIN=http://127.0.0.1:4462 pnpm test:browser
pnpm --config.verify-deps-before-run=false test
pnpm --config.verify-deps-before-run=false typecheck
```

The alternate at port 4462 was a separately built combined preview, release `2f763270158df24b`. Its entry ends in `BG5Zc8WX.js` and the primary entry ends in `CoEm_h50.js`. The existing transition suite put its own same-origin gateway in front of the two previews. To reproduce the alternate in a **new empty directory**, use the following commands from the repo root (the existing alternate can be reused).

```sh
alt=$(mktemp -d)
git archive a4c9258 | tar -x -C "$alt"
git diff 2f49592 2f49592^ -- src/App.tsx | (cd "$alt" && patch -p1)
ln -s "$PWD/node_modules" "$alt/node_modules"
(cd "$alt" && BUILD_GAME=all SITE_URL=https://civilopedia.app SITE_NOINDEX=0 pnpm build)
```

The isolated source uses the historical 512px header icon reference to produce a genuinely different compiled client. The alternate completed prerender and passed a separately invoked `node tools/verify/build.ts` in its directory. Stage 4 needs an observable content difference as well as a client difference for its mixed-partition tests.

There are no open Stage 3 acceptance failures. The HTTP and Chrome evidence is local simulation. Stage 2 records the separate locked-Wrangler checks. Native Route precedence over the Custom Domain, slash and query handling, 404 and cache behavior at the edge, and propagation across Workers still require authorized staging.
