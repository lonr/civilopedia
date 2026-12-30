# Civilopedia

[Civilopedia](https://civilopedia.app) is a multilingual encyclopedia for Civilization V, VI and VII. Browse articles by ruleset or Age, search in your language and save editions for offline reading.

## Run locally

Use the Node version in [.node-version](.node-version) and the pnpm version in [package.json](package.json). The checkout includes all three normalized datasets and their artwork. You can build the site without installing the games or running the extractors.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://127.0.0.1:4420>. Vite runs in the background. Use `pnpm dev:status`, `pnpm dev:logs` and `pnpm dev:stop` to manage it.

Components and CSS update through Vite. Changes to datasets, adapters, shared data code or public assets trigger validation and regeneration under `generated/dev/`. If regeneration fails, the previous data stays available. Check the browser overlay or dev logs for the error.

## Build and preview

```sh
pnpm build
pnpm preview
```

The build prerenders and verifies the static site. Preview runs in the foreground at <http://127.0.0.1:4421>. Use this separate origin to test the service worker and offline downloads. Local builds default to `noindex`.

To work on one game, set `BUILD_GAME` to `5`, `6` or `7` for each command, including checks in another terminal. The default is `all`. Each target has its own [build outputs](tools/README.md#build-targets).

## How the site works

The site uses Solid 2 with Start Mode in `@solidjs/vite-plugin`. Each game has its own [data adapter](tools/README.md#data-preparation). The games share [navigation and rendering](src/app/), [search](src/app/search.ts) and [offline storage](src/offline/).

Article URLs preserve the game, profile or Age, language, chapter and article. For example, [Warrior in Gathering Storm](https://civilopedia.app/civilization/6/gathering-storm/en-US/units/unit-warrior/) opens the English article for that ruleset. Solid hydrates prerendered HTML and loads catalogs and chapter JSON as readers navigate. Game strings render as text and structured icons.

Offline downloads include the catalog, chapter data and referenced artwork. V and VI save one ruleset in one language. VII saves all three Ages together in the selected language. The installer verifies sizes and hashes before registering a download. A cached application shell opens saved articles by URL after a browser restart.

## Contributing

- [Run tests and verify a build](tests/README.md), including Chrome offline checks.
- [Edit interface translations, Wikipedia links or game data](data/README.md).
- Cloudflare builds and stages four Workers on pushes to `main`. Run [`pnpm deploy`](docs/cloudflare-builds.md#local-activation) locally to activate the verified versions.
- [Browse all guides and audit references](docs/README.md).

## Copyright and license

This is an unofficial fan project. Game text and artwork belong to their respective owners.

The source code in this repository is licensed under [CC BY-NC-SA 4.0 International](https://creativecommons.org/licenses/by-nc-sa/4.0/). The website logo and article-landscape assets are excluded from this license. See [LICENSE](LICENSE) for the full text.
