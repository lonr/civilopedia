# Stage 1 handoff · combined production baseline · 2026-12-03

Candidate source `a4c9258e229856880a0c0a1759e14d23046af906` on `dev`. The rollout plan already existed as an untracked input in this checkout. Logical release `2a662b6a4514210c`, all three games, nine profiles/Ages, 87 offline editions. Build origin `https://civilopedia.app`, indexing enabled. Node 24.18.0 and pnpm 12.15.0 on macOS arm64. The lockfile and installed Wrangler both resolve to 4.152.0.

## Reproduce from the repository root

```sh
env -u BUILD_GAME SITE_URL=https://civilopedia.app SITE_NOINDEX=0 /usr/bin/time -l pnpm build
PORT=4461 pnpm preview
# In a second shell, for the same combined target
PROTOTYPE_ORIGIN=http://127.0.0.1:4461 pnpm test:browser
pnpm test
pnpm typecheck
python3 -m unittest discover -s tests/assets
python3 -m unittest discover -s tests/snapshots
```

The candidate is `dist/client/`. Keep the matching `generated/{routes,packs,public-files,compiler-files,shell-files}.json`, `generated/public/` and `generated/third-party-notices.txt` for verification. From this checkout, rerun `pnpm verify:build` and compare the release ID and counts below before packaging. A clean checkout can regenerate them with the build command above. The ignored local capture script and logs live beside this handoff. With preview running, `python3 artifacts/solid/partition-rollout/stage-1-measure.py preview` captures unfollowed GETs and checks response bytes against disk. Its `inventory` mode walks the actual client files, checks HTML for the release ID and compares the sitemap URL set to the route inventory.

## Inventory and release churn

| Proposed owner | Regular files | Raw bytes | Paid slots left | Largest file (bytes) |
| --- | ---: | ---: | ---: | --- |
| Core | 2,345 | 363,957,215 | 97,655 | `sitemap-1.xml` (5,141,713) |
| Civ V | 20,010 | 1,478,166,180 | 79,990 | `civilization/5/brave-new-world/fr-FR/concepts/index.html` (381,780) |
| Civ VI | 52,188 | 4,250,788,342 | 47,812 | `civilization/6/gathering-storm/ru-RU/greatpeople/index.html` (288,111) |
| Civ VII | 24,996 | 1,750,763,173 | 75,004 | `civilization/7/modern/ru-RU/units/index.html` (150,026) |
| **Combined today** | **99,539** | **7,843,674,910** | **461** | **5,141,713** |

Counts include controls once, before replication or retention. All game partitions require Paid at their current file counts. Compared with the reviewed noindex build (99,535 files, 7,739,661,823 bytes), indexing adds four sitemap files and the total grows by 104,013,087 bytes. The three sitemap shards list exactly 97,195 distinct absolute URLs, covering all generated routes except `/offline/`. Robots allows crawling, disallows `/offline/` and names the sitemap index.

All **97,197 of 97,197 HTML files** contain this release ID, including home, offline and 404. They total **7,479,785,282 bytes**. `src/Document.tsx` serializes the page library into hydration data. Changing the ID therefore changes the bytes of every rendered page, even for an unchanged article. The ID hashes release inputs including source, game/media inputs, icons, build tooling, lockfile and target/site/indexing settings. Core also owns 1,492 version-qualified content files, 831 media files, five compiler assets and four stable icons.

## Public ownership and HTTP baseline

Only paths beginning with `/civilization/5/`, `/civilization/6/` and `/civilization/7/` move to the game owners. Each has static HTML at its original full path. Core owns all other URLs, including game-specific packs and media. Stable Core paths include `/`, `/offline/`, `/library.json`, `/sw.js`, `/manifest.webmanifest`, `/icons/*`, `/third-party-notices.txt`, `/robots.txt` and all sitemap XML. The manifest has id and scope `/` and start URL `/?source=pwa`. Core serves the release-qualified `/content/<id>/`, hash-named `/assets/` bundles and content-addressed `/media/`. These three trees have one-year immutable cache rules. The generated `_headers` also specifies nosniff and strict-origin-when-cross-origin globally and no-cache for `/sw.js`.

`_headers` is a Wrangler control. The repository counts it conservatively as a file and locked Wrangler excludes the root control from its asset manifest. `404.html` is a rendered asset used by `404-page` handling. Stage 2 needs explicit budgets and coverage for per-Worker copies of these controls. There is no generated `_redirects` file.

The loopback preview returned these results for 31 GETs (status, selected headers, byte length and SHA-256 in `stage-1-preview.jsonl`). Every 200 and 404 body matched its corresponding client file byte for byte.

| Request | Observed behavior |
| --- | --- |
| `/civilization/5/base/en-US/home/home/`, `/civilization/6/standard/en-US/concepts/intro/`, `/civilization/7/antiquity/en-US/concepts/intro/` | 200 HTML. The V page has a self-canonical and five same-origin language alternates. |
| V deep link without final slash, with `?lang=fr&x=1` | 308, empty body, relative Location adds the slash and preserves the entire query. Following it returns identical article bytes. |
| `/civilization/{5,6,7}?a=1&b=2` | Each returns 308 to its slash form, query intact. Each slash form returns the same 22,638-byte HTML 404. |
| `/missing?x=1`, `/missing/?x=1`, `/missing.json`, `/civilization/50/?x=1`, `/civilization/6/missing/` | First redirects to slash form. All other requests return the rendered 404 with HTML content type. |
| Home, offline, manifest, library, worker, icon, notices, robots, sitemap index and shard, JS, CSS, WebP and catalog JSON | 200 with corresponding MIME type, no-cache and nosniff. Preview implements its own headers. The deployed immutable-cache and referrer-policy rules still need independent validation. |
| `/_headers` | Preview applies its extensionless 308 rule. Wrangler handles the control outside the public asset manifest. |

## Cloudflare conditions to carry forward

- Core can be the Custom Domain origin. A matching game Route takes precedence. Use trailing-wildcard patterns such as `civilopedia.app/civilization/5/*` with proxied DNS. Route matching includes query strings. The bare prefix falls to Core, so the redirect there needs explicit coverage when the subtree moves. A pattern ending in `5*` also matches `50`. [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) · [Routes](https://developers.cloudflare.com/workers/configuration/routing/routes/)
- The caps apply per Worker version: 100,000 static files on Paid, 20,000 on Free and 25 MiB per file. Retained immutable resources and duplicated fallback assets consume capacity. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- Bootstrap and route changes are separate from routine releases. For an existing Worker, `versions upload` creates a version and `versions deploy` changes traffic. Each Worker has its own version ID. A request can see a different manifest from the preceding HTML request during propagation or after rollback. A previous upload alone does not make an immutable asset reachable in the selected version. [Gradual deployments](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/) · [Static asset version skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)
- Workers Builds lists 20 minutes, 8 GB RAM and 20 GB disk per build, with 4 vCPUs and six concurrent builds per Paid account. Another full byte copy or retained release materially affects disk fit. Verify fresh-checkout install, packaging, retention, upload and peak aggregate memory/disk on the actual runner. [Builds limits](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)
- At authorized staging, measure one cold upload per new Worker, an unchanged repeat and a genuinely changed release. Record per-Worker file/byte deltas, files reused/requested by Wrangler, elapsed upload and activation times, version IDs, and transmitted bytes where observable. Time the whole serialized job. Raw HTML size is a churn measure, not an estimate of transferred bytes. Probe redirect ownership, 404 bodies, deployed headers and propagation separately. This baseline has no edge or network-upload measurements.

## Local verification and resources

- The complete combined build passed preparation, compile, prerender and the existing integrity and capacity verifier. Only the 90% capacity warning fired. Build time was 204.89 s (7.90 / 1.96 / 108.43 / 76.41 s respectively). The outer macOS timer recorded 205.07 s wall, then exited 1 because sandbox policy denied its `kern.clockrate` query. The successful build wrote fresh `artifacts/solid/{build-timing,build-report,prerender-report}.json`. The prerender process measured its own peak RSS at **2,422.80 MiB**, concurrency four. Aggregate process-tree peak RSS is unmeasured. This was a local run with dependencies installed. Independent checks overlapped part of the run.
- After rendering, `du -sk dist/client dist/server generated/public data node_modules` reported **7,909,872 / 397,620 / 351,048 / 313,592 / 464,636 KiB** allocated respectively. This is an endpoint measurement. It excludes focused outputs, history, packaging copies and upload temporaries. The raw-byte inventory uses file sizes, independent of filesystem allocation.
- Node tests passed 87/87. Typecheck passed. Python assets ran 22 with three skips and snapshots ran 24 with one skip. Chrome 158.0.8127.108 passed 78 combined-preview checks, including offline restart, with zero recorded errors (`artifacts/solid/browser-report.json`). The optional two-release transition scenario requires a separate combined release and was outside this single-candidate run.
- Local Wrangler validation: `WRANGLER_SEND_METRICS=false pnpm exec wrangler deploy --dry-run --config wrangler.jsonc` exited 0 using the current top-level `civilopedia` configuration. Its environment-selection warning reflects the three focused environments. The “Read 196941 files” traversal count includes directories. Its “Total Upload” field does not measure transfer of this asset tree. The config currently has no game Routes or Custom Domain declarations and enables preview URLs. No route or deployment was changed.

**Next eligible stage: 2.** Stage 1 acceptance passed. Use the same checkout and confirm release `2a662b6a4514210c` in both `dist/client/library.json` and `artifacts/solid/build-report.json`. Package the combined bytes using the ownership table above. The existing focused builds are separate release artifacts. There are no open Stage 1 acceptance failures.
