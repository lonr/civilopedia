# Repository tooling

Run package scripts from the repository root. Check [package.json](../package.json) for the entry points.

## Build targets

[Target selection](build/target.ts) accepts `BUILD_GAME=all` (default), `5`, `6` or `7`. A single-game build includes every profile or Age and language for that game. Keep the target consistent across build, preview, static verification and browser tests.

| Output | Combined | Single game, using VI as an example |
| --- | --- | --- |
| Development public files | `generated/dev/public/` | `generated/dev/civ6/public/` |
| Build public files | `generated/public/` | `generated/civ6/public/` |
| Static client | `dist/client/` | `dist/civ6/client/` |
| Prerender server | `dist/server/` | `dist/civ6/server/` |
| Verification reports | `artifacts/solid/` | `artifacts/solid/civ6/` |

[Development](dev/server.ts) runs Vite on port 4420. The [data plugin](dev/data-plugin.ts) stages regenerated files before swapping them into place. [Preview](dev/preview.ts) serves an existing client on port 4421 by default. Set `PORT` to change the preview port.

## Data preparation

1. [The loader](data/load.ts) validates each selected [dataset](../data/README.md) and runs the [V](data/civ5/adapter.ts), [VI](data/civ6/adapter.ts) or [VII](data/civ7/adapter.ts) adapter. It checks inventories, icons and links across profiles.
2. [Runtime helpers](data/runtime.ts) register referenced images and collect adapter dependencies. [Release hashing](build/release.ts) includes these inputs, application sources, shared assets and build settings.
3. [Preparation](build/prepare.ts) writes the library, localized catalogs, chapter JSON, media, offline pack manifests and shared site files. `pnpm prepare:data` runs this step alone.

The [build driver](build/build.ts) runs preparation, Vite compilation, [prerendering](build/prerender.ts) and [static verification](verify/build.ts). Keep the generated inventories alongside the matching client for verification. Only the combined, indexable client is eligible for [Worker packaging](../docs/cloudflare-builds.md).

## Indexing

Builds default to `noindex`. For an indexable build, set `SITE_NOINDEX=0` and supply an HTTP or HTTPS origin in `SITE_URL`. Prerendering includes self-canonical, indexable pages in sitemaps. When page content changes, review `lastmodByScope` in [prerender.ts](build/prerender.ts). The dates are explicit for the home pages and each game.

## Other tools

- [Native capture](../docs/snapshot-workflow.md) uses `data/capture/` and the game-specific Python, Lua and Node tools in `data/civ5/`, `data/civ6/` and `data/civ7/`. Run Python modules from the repository root, for example `python3 -m tools.data.civ6.artwork --help`.
- [Import dispatch](data/import_game.py) selects a game's `import_data.py`. [Bundle creation](data/bundle.py) and [image encoding](data/shared/webp.py) are shared.
- [Verification](../tests/README.md) covers the checked-in tests, built pages, browser behavior and target comparisons. [Deployment](deploy/) handles Worker packaging, retention and release operations.

To preserve a working checkout before extraction, run `pnpm snapshot baseline --output artifacts/baselines/my-baseline` and `pnpm snapshot verify artifacts/baselines/my-baseline`. Use a new directory. The baseline includes tracked changes and non-ignored untracked files. Keep the copy and its manifest private.
