# Commit readiness review — 2026-10-29

Reviewed the Astro routes/components, browser controls and persistence, localization/content pipeline, cache middleware, asset preparation/extraction tools, deployment configuration, tests, and repository documentation. This review prepares the working tree; it does not stage, commit, push, or deploy it.

## Findings resolved

| Finding | Resolution |
|---|---|
| Miniflare pinned Undici 7.29.1, with eight reported advisories (four high, four moderate). These are toolchain dependencies; the audit alone does not establish an exploitable deployed Worker. | Added a narrowly scoped override to Undici 7.30.1 and regenerated the lockfile. The full dependency audit now reports no known vulnerabilities. See the [upstream advisory](https://github.com/nodejs/undici/security/advisories/GHSA-4w7w-5xrc-9h26). |
| A malformed percent escape in saved navigation history passed validation, then threw while drawing titles, aborting UI initialization. | Validate stored routes and title values before restoration; recover to the current visit for invalid records. Added a regression test. |
| The asset publisher accumulated obsolete content-addressed PNGs after regeneration. | Prune obsolete generated PNG filenames after replacement manifest/report generation succeeds. Added checks that every current artwork file exists and every sprite fits its PNG dimensions. |
| Asset inventory reports embedded personal installation paths and machine-only links. | Use game-relative paths and an explicit extraction-root placeholder; updated the generator and regenerated the inventory from local source XML/manifests. |
| Environment ignores covered only two names and artifact ignores covered selected directories. | Ignore `.env*` while retaining `.env.example`, and ignore the complete local `artifacts/` directory. Verified these patterns. |
| Build tool versions were not pinned for contributors. | Added `.node-version` (24.18.0) and `packageManager` (pnpm 12.15.0). Frozen installs succeed. |
| README/native UI notes described removed downloads, saved-entry menus, default adapter bindings, and an obsolete browser-verification limitation. | Updated current behavior, data responsibilities, build-time SITE_URL, deployment/rollback commands, checks, and limitations. Historical verification entries remain a dated record. |

## Validation

- 72 Node tests pass, including all detailed-page/localization checks and the new storage/artwork regressions.
- Astro check: 0 errors, 0 warnings, 0 hints.
- Seven Python decoder tests pass; all asset-tool Python files compile.
- All JSON commit candidates parse; local Markdown links resolve.
- `pnpm audit --registry=https://registry.npmjs.org`: no known vulnerabilities. The configured mirror lacks an audit endpoint, so the public npm advisory service was used.
- Frozen offline install succeeds in the working tree and in an isolated copy containing only Git-tracked and non-ignored candidate files, with a fresh node_modules directory and no installed game/extraction artifacts.
- That isolated copy passes tests, type checking, an SEO-enabled build, and full HTTP smoke checks against a separate local Worker preview.
- The working tree passes the default build and SEO-disabled smoke checks. Both modes cover 12 languages, 17 section samples, 89 current PNGs, catalogs, JS/CSS, cache HIT/bypasses, and expected 404s; enabled mode also covers all locale sitemap inventories and canonical/alternate URLs.
- Wrangler deployment dry run passes and reports only the ASSETS binding. No remote deployment was performed during this review.
- Credential-signature scan of commit candidates found no matches; this is a heuristic scan, not a guarantee that every possible secret format was detected.
- `git diff --check` passes. Most implementation/data files are still untracked and must be included deliberately when staging.

## Commit contents

Include source, tests, tools, docs, original translations, the saved content snapshot, generated browser catalogs/runtime dictionaries/cache version, selected artwork, package/lock/workspace configuration, and the Node version pin. Checked-in data/artwork fixtures support extraction regression checks. Builds require complete normalized private datasets; no game receives an implicit fixture fallback.

Exclude dependencies, `.astro/`, `dist/`, `.wrangler/`, private environment files, local game/extraction output, and screenshots. The candidate tree is approximately 102 MB in raw file bytes; the largest file is a 5.5 MB localization JSON. Generated runtime dictionaries duplicate some build inputs intentionally; they support direct tests from a checkout.

## Remaining limits and follow-ups

- Measure CPU, errors, and cache behavior on the deployed Cloudflare runtime; local smoke tests do not establish Free-plan capacity.
- This review did not repeat browser visual QA, every native-game screenshot comparison, a fresh database import, or full BLP re-extraction. Earlier verification entries describe those checks and their limits.
- Expansion snapshots, full game grammar, and complete UI translation remain documented product limitations.
- CI/Git deployment automation remains optional follow-up work. Revisit the Undici override once the upstream Miniflare pin includes the security fixes.
- The existing third-party game-content attribution remains in README; no game Lua/XML source files or font files are added.

No unresolved commit-blocking correctness findings were identified within this review's scope. The current local preview remains at http://localhost:4321; production origin/deployment state is not changed by this review.
