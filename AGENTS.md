## Development

This project uses Solid 2 + Start Mode in `@solidjs/vite-plugin`.

Start the local server in the background with `pnpm dev`. Manage it with `pnpm dev:status`, `pnpm dev:logs`, and `pnpm dev:stop`. The dev server uses port 4420. `pnpm preview` serves the built static artifact.

The dev server automatically regenerates normalized application data when `data/`, extraction adapters, shared data libraries, public assets, or `tools/build/prepare.ts` change, then reloads the browser. Regeneration is validated and staged; failures retain the previous generation and appear in the browser error overlay and dev logs. Component and CSS edits use normal Vite hot reload.

## Architecture

One application serves Civilization V, VI and VII. Keep game extraction adapters separate, preserve profile/Age article variants, and share navigation, safe text rendering and offline storage. No pnpm workspace is needed while there is one application.

All selected games require complete normalized datasets under `data/civ<game>/`, using the common manifest, `profiles/<id>/{content,artwork,provenance}.json`, canonical `locales/`, and content-addressed `images/` contract in `src/lib/game-data.ts`. Import with `pnpm data:import 5|6|7`; import and build use the same validator. Do not add snapshot fallbacks, alternate bundle readers, environment gates or path-migration compatibility. Native capture schemas belong to extraction adapters; checked-in regression fixtures are not build inputs.

`public/` holds shared application icons and site assets, not game artwork. Native image exporters write explicit private export directories; game images enter the application only through normalized datasets. The combined client directory is `dist/client/`, built using `generated/public/`. `BUILD_GAME=5|6|7` isolates a complete game into `generated/civ<game>/`, `dist/civ<game>/client/` and `artifacts/solid/civ<game>/`. Keep the same target for build, preview and logical verification. Package only a combined indexable release for the four production Workers on civilopedia.app. See docs/cloudflare-builds.md for artifact verification and local Wrangler dry runs. Do not publish raw game files, source maps, SQLite databases or translation sources.

## Verification

Use `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm test:browser` against `pnpm preview`. Python extraction tests remain under `tests/assets` and `tests/snapshots`. Run the complete static build verifier before deployment. Browser tests require installed Chrome and validate offline restart behavior.

## Documentation

Solid 2 differs from Solid 1: use the installed runtime's `CHEATSHEET.md` and the `@solidjs/vite-plugin` README for matching APIs. Start Mode is not `@solidjs/start`. Pin compatible runtime/compiler versions and consult official documentation before changing them.
