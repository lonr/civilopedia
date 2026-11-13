# Cloudflare Workers Builds

## Design and release goals

A clean Git checkout is the source of a release. Cloudflare installs the pinned dependencies, generates compact locale dictionaries, checks the source, renders all localized HTML, validates the output, and deploys that exact output. Builds use the committed game snapshot, translations, catalogs, and selected WebP artwork. No installed game, Lua interpreter, image conversion, local extraction output, database binding, or SSR adapter is involved.

`data/runtime/` is a build/test input. It is never published. Unversioned HTML and search catalogs revalidate; fingerprinted JS, CSS, and artwork use immutable browser caching. Keep file counts within the selected plan's budget and record build duration separately from request serving costs.

## Dashboard configuration

Connect this repository to **Workers Builds**, using the Worker named `civilopedia` in `wrangler.jsonc`. This workflow is for Workers Static Assets; it does not use Cloudflare Pages settings. Select the intended production branch, normally `main` after merging the reviewed `dev` changes. Use preview builds for development branches.

| Setting | Value |
|---|---|
| Root directory | Repository root |
| Build command | `pnpm run ci:build` |
| Deploy command | `pnpm run deploy:assets` |
| Preview command | `pnpm run preview:assets` |
| `SKIP_DEPENDENCY_INSTALL` | `1` (the CI entry point installs with the frozen lockfile) |
| `SITE_URL` | Actual public HTTPS origin, with no path, query, or fragment |
| `SITE_NOINDEX` | `0` for production; `1` for preview builds |
| `ASSET_FILE_LIMIT` | Omit for Free (20,000); set `100000` after upgrading to Paid |

The exact Node and pnpm versions come from `.node-version` and `package.json` respectively. Python 3 is required for decoder tests and is provided by the build image. Keep developer dependencies installed: Astro's checker and Wrangler are used during CI. Workers Builds manages deployment authentication; do not run interactive `wrangler login` in a build.

Configure production and preview build variables independently. If the dashboard configuration does not provide the required separation, use a separate preview Worker/build connection. Never set `SITE_NOINDEX=1` globally on the production build. Preview builds can keep the production `SITE_URL` for canonicals; their HTTP origin does not need to match it. The noindex flag generates both HTML robots metadata and a global `X-Robots-Tag: noindex` rule in the output `_headers`. It is an indexing instruction, not access control.

The CI entry point requires `SITE_URL` before doing any work. Local `pnpm build` still supports an omitted origin: canonical/alternate links and sitemap files are then absent. `SITE_URL` and indexing settings must be build variables, since this static site has no runtime environment-variable reader.

Workers Builds runs build and deployment as separate commands. Do not select `pnpm deploy` as its deploy command: that local convenience command rebuilds. Do not add a Wrangler custom `[build]` command to duplicate the dashboard build stage. Publish `dist/` only after the CI command succeeds.

## workers.dev Preview URLs

`wrangler.jsonc` explicitly enables `preview_urls` for workers.dev preview hosting and includes `previews: {}`. Preview setup must leave the existing production build and hosting settings unchanged. For the normal development workflow, set the preview build's `SITE_URL` to the existing production canonical origin (`https://civilopedia.app`) and `SITE_NOINDEX=1`. The dev preview is served at `https://dev-civilopedia.lonr.workers.dev`; the production canonical origin may intentionally differ from that serving hostname. If testing preview-specific absolute URLs, use the preview hostname as `SITE_URL` for that build instead. The empty block enables the `wrangler preview` workflow for this assets-only site. Assets and compatibility settings stay at the top level; there are no runtime variables or storage bindings to duplicate under `previews`.

Cloudflare provides the hostname and HTTPS certificate using the account's configured workers.dev subdomain. No custom DNS record or custom domain is needed. A branch Preview URL is `<preview-name>-civilopedia.<account-subdomain>.workers.dev`; each deployment also receives a unique URL. The production `workers_dev` route and Preview URL setting are separate, so production can use a custom domain while previews use workers.dev.

In the dashboard, enable Builds for Preview branches and select `pnpm run preview:assets` as the Preview command. Configure build variables in the Builds section's Previews Base tab: `SKIP_DEPENDENCY_INSTALL=1`, `SITE_NOINDEX=1`, and `SITE_URL` equal to the production canonical origin. Do not put these build-time variables in runtime `previews.vars`. Keep production `SITE_NOINDEX=0` and use the same canonical origin.

Cloudflare's workers.dev Preview responses already include a noindex header. The explicit build flag also emits HTML metadata and protects preview output when served through another host or local tooling. `preview_urls` also governs the older Version URL routing; our branch workflow uses `wrangler preview`, rather than `wrangler versions upload`.

References: [Preview configuration](https://developers.cloudflare.com/workers/previews/configuration/), [workers.dev Preview hosting](https://developers.cloudflare.com/workers/previews/custom-domains/#enable-workersdev-preview-urls).

## Build stages

`pnpm run ci:build` performs these steps in order and stops on the first failure:

1. Validate the public origin, indexing setting, and asset budget.
2. Install dependencies with `pnpm install --frozen-lockfile`.
3. Generate runtime dictionaries from the committed snapshot and translations.
4. Run Node tests, Astro type checking, and Python decoder tests.
5. Run Astro once to produce `dist/`.
6. Validate the rendered output and save `artifacts/build-report.json`.

The report is a local/build-log artifact, not a deployed asset. Logs include each stage's duration, the total CI duration, HTML/sitemap counts, total bytes, and the remaining file budget. Cloudflare's build log also captures dependency bootstrap and deployment/upload time; measure the first clean cloud build before estimating monthly build usage.

`pnpm run verify:build` can check existing output without rebuilding. Run it with the same `SITE_URL`, `SITE_NOINDEX`, and `ASSET_FILE_LIMIT` used to build that output. It checks every HTML route, canonical and language alternate, local HTML/CSS asset reference, generated JS/CSS names, search catalog inventory, sitemap XML inventory at current and legacy URLs, cache rules, and preview indexing. It rejects runtime dictionaries, translations, server bundles, source maps, environment files, symlinks, oversized files, and output over the file budget. The file budget conservatively counts every output file, including configuration files.

## Test plan

| Check | When | Acceptance criteria |
|---|---|---|
| Node, Astro, Python tests | Every Cloudflare build | All pass; runtime generation precedes localization tests |
| Output verification | Every Cloudflare build | Complete snapshot route inventory, valid SEO/XML, all referenced local assets present, no build-only data, correct cache/indexing rules, within plan limits |
| SEO-disabled build and HTTP smoke | Routing/build changes | No canonicals, alternates, or sitemap files; sitemap and runtime dictionary requests return 404 |
| Production build and HTTP smoke | Routing/build changes and release verification | Correct canonical origin, all language alternates and both sitemap URL sets, catalogs/artwork load, removed assets return 404 |
| Preview noindex build | Indexing/build changes | Noindex HTML metadata and Cloudflare response header; production build remains indexable |
| Cloudflare HTTP smoke | First setup, release, host/header/routing changes | Actual MIME types, statuses, immutable JS/CSS/image caching, HTML/JSON revalidation, noindex behavior |
| Clean checkout reproduction | Toolchain/dependency/build changes | No reliance on existing `dist/`, `.astro/`, `.wrangler/`, ignored assets, or preinstalled node_modules |

For local builds without SEO:

```sh
pnpm build
pnpm run verify:build
pnpm astro preview --background --port 4322
node tools/smoke-worker.ts http://localhost:4322
pnpm astro preview stop
```

To reproduce Cloudflare's production build (replace the example origin):

```sh
SITE_URL=https://your-public-origin.example pnpm run ci:build
pnpm exec wrangler deploy --config wrangler.jsonc --dry-run
```

To test a preview output, add `SITE_NOINDEX=1` to the build command and pass `--noindex` to the HTTP smoke command. Astro preview does not apply `_headers`; use `--check-headers` with local Wrangler, or test the actual Cloudflare preview URL. Public-origin smoke runs always check headers. For example:

```sh
node tools/smoke-worker.ts https://your-preview-host.example --site https://your-public-origin.example --noindex --worker-preview
node tools/smoke-worker.ts https://your-public-origin.example --site https://your-public-origin.example
```

On 2026-11-01, the branch Preview runtime returned the exact body `Not found` for missing paths despite the deployed assets configuration reporting `not_found_handling: "404-page"`. The custom `/404.html` asset canonicalized to `/404` and was served correctly at that URL. `--worker-preview` (which requires `--noindex`) permits only that exact generic fallback for expected HTTP 404 responses and verifies the custom asset separately. Status codes, removed-data checks, and all successful-page/header/SEO checks remain strict. Production smoke checks retain the custom 404-body requirement.

Cloudflare HTTP checks occur after a preview or production deployment; output verification is the pre-deployment gate. Keep the previous successful Worker version available for rollback. If a deployment fails smoke checks, investigate and roll back explicitly; the build scripts do not silently publish a replacement or trigger a rollback.

## Publishing the three-preset release

Confirm that the target account has the Workers Paid Static Assets limit. The
three-preset output exceeds the Free limit. The normalized inputs live in
`data/profiles/`. A Git-based build must receive that directory before
`prepare:data` runs. For the prepared local candidate, use the checked output
in the release workspace. Run these checks from that workspace before approval
to publish.

```sh
(cd dist && shasum -a 256 --check --status ../dist.sha256)
pnpm exec wrangler deployments status --config wrangler.jsonc --json
pnpm exec wrangler deploy --config wrangler.jsonc --dry-run
```

Record the version currently serving production and resolve it with
`wrangler versions view <previous-version-id> --config wrangler.jsonc`.
After approval, deploy the already verified output with
`pnpm run deploy:assets` and run the HTTP smoke check from the release workspace.
That check reads the three installed profiles to verify the expected catalogs and
sitemaps.

```sh
node tools/smoke-worker.ts https://civilopedia.app --site https://civilopedia.app
```

If that check fails after deployment, restore the recorded version with
`pnpm exec wrangler rollback <previous-version-id> --config wrangler.jsonc`.
Confirm the restored version serves 100% of traffic and run the HTTP smoke check
with the restored release's profile inputs. [Cloudflare rollback procedure](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## Limits and operational decisions

Start with the Free asset budget. Upgrading does not change the SSG design: update `ASSET_FILE_LIMIT` only after changing the account plan. A new ruleset or language increases the route count and can require an upgrade before traffic does. Static asset serving and CI build allowances are separate.

Workers Builds currently documents 3,000 Free build minutes per month, one concurrent build, and a 20-minute timeout. Free Static Assets supports 20,000 files; Paid supports 100,000; the per-file maximum is 25 MiB on both. Recheck the linked limits before changing the configured budgets. Avoid importing/re-encoding game assets in CI or building both SEO variants for every routine production push. Dependency caches may speed up CI, but correctness must not depend on cached generated output.

References: [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/), [build image/tool versions](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/), [build limits](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/), [Static Assets limits](https://developers.cloudflare.com/workers/platform/limits/#static-assets), [headers](https://developers.cloudflare.com/workers/static-assets/headers/).
