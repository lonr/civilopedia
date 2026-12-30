# Testing and verification

Run commands from the repository root after [installing dependencies](../README.md#run-locally). The checkout includes all three datasets and the [VI Standard fixtures](fixtures/README.md). The full test suite uses all three games even when the build selects just one.

## Source checks

```sh
pnpm test
pnpm typecheck
python3 -m unittest discover -s tests/assets -v
pnpm test:snapshots
```

| Location | Coverage |
| --- | --- |
| [app/](app/) | Search, rich text, routing, chapter grouping, sidebar artwork, metadata, language preferences and offline pack transactions |
| [data/](data/) | Game adapters, localization, article order, facts, navigation, datasets and artwork |
| [tooling/](tooling/) | Build isolation, data regeneration, preview, Wikipedia updates, Worker packaging and release recovery |
| [assets/](assets/) | Texture decoding, image extraction, import validation and encoding policy |
| [snapshots/](snapshots/) | Snapshot integrity, localization replay, V navigation, content and panels |

`pnpm test` runs Node tests in the first three directories. To focus on a file, run `node --test tests/app/search.test.ts`. The release recovery test also invokes `python3` and uses POSIX file locks. `pnpm typecheck` checks the application, TypeScript tools and Vite configuration.

The two Python suites use `unittest`. Install Pillow and Lupa with Lua 5.1 support (`lupa.lua51`) in the Python environment to include the V image and Lua checks. Review skipped tests before drawing conclusions about extraction coverage.

## Built application verification

```sh
pnpm build
pnpm preview
```

With preview running at <http://127.0.0.1:4421>, run `pnpm test:browser` in another terminal. Use installed Chrome. Set `CHROME_PATH` if the executable is outside the default macOS location. If you change the preview port with `PORT`, set `PROTOTYPE_ORIGIN` to the matching origin for the test.

For a single game, use the [same target](../tools/README.md#build-targets) in both terminals. For example, run `BUILD_GAME=5 pnpm build`, `BUILD_GAME=5 pnpm preview` and `BUILD_GAME=5 pnpm test:browser`.

- `pnpm build` includes the static verifier. `pnpm verify:build` reruns it against the existing client and matching generated inventories. It checks routes, rendered HTML, asset references, metadata and offline pack integrity.
- `pnpm verify:civ5` checks rendered V articles, panels, portraits, fallback text and indexing against a combined or V build.
- `pnpm test:browser` checks navigation, localization, layout and recovery from failed requests. It installs offline content, restarts Chrome without networking and checks deep links, search, artwork and removal.
- `pnpm verify:targets` compares routes, profile counts and pack contents after building all four targets from the same inputs.
- `pnpm ci:build` installs the frozen lockfile, runs Node and Python tests, builds and verifies the selected target, then typechecks. Run the browser suite separately. For production packaging and per-Worker limits, see [Cloudflare builds](../docs/cloudflare-builds.md).

The [chapter loading checks](../tools/verify/chapter-loading.ts) hold artwork requests open to verify concurrency and article priority. They verify a three-request limit and a pause during navigation, both with and without a service worker. The same suite checks that Data Saver suppresses speculative chapter downloads. For throttled measurements, apply the same network conditions to both the page and its service worker. In Chromium, page throttling alone can leave worker fetches at full speed.

## Reports

Look in `artifacts/solid/` for combined results or `artifacts/solid/civ<game>/` for a single game. Match reports to the build under review. These files are local and can be replaced by later runs.

| File | Contents |
| --- | --- |
| `build-report.json` | Release ID, article inventories, pages, pack counts and output sizes |
| `prerender-report.json`, `build-timing.json` | Render measurements and time spent in each build stage |
| `browser-report.json`, `*.png` | Chrome checks and screenshots |
| `civ5-pages.json` | Dedicated V page audit |
| `target-comparison.json` | Combined and single-game comparisons in the combined report directory |

## Manual accessibility checks

Check representative articles in multiple languages, including a long title and a non-Latin script. Record the release ID, browser, viewport and assistive technology with any findings.

1. Use the keyboard to reach chapter controls and article content via skip links. Check focus after navigation, after closing Settings and when leaving mobile search.
2. Test narrow and landscape layouts, then zoom to 200% and 400%. Look for clipped selectors, obscured focus, text overlap and horizontal page scrolling.
3. Check loading, empty search, failed navigation, retry and offline status with a screen reader. Verify spoken announcements and reading order directly. A browser accessibility tree alone cannot confirm them.
