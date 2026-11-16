# Tests

Run commands from the repository root with the pinned Node and pnpm versions. The application tests use Node's built-in test runner; Python extraction tests use `unittest`.

| Location | Responsibility |
| --- | --- |
| `app/` | Search, safe rich text, routes, variant selection and offline pack transactions. |
| `data/` | Normalized datasets, game adapters, localization, native facts, navigation and artwork. |
| `tooling/` | Build target isolation and development data regeneration/recovery. |
| `assets/` | Python binary extraction, image publication and bundle/encoding policy. |
| `snapshots/` | Python capture stability, profile comparison, localization replay and V native content/panels. |
| `fixtures/` | Fixed native-schema VI Standard regression inputs; see [fixture provenance and scope](fixtures/README.md). |

```sh
pnpm test
python3 -m unittest discover -s tests/assets -v
pnpm test:snapshots
pnpm typecheck
```

`pnpm test` explicitly includes all three TypeScript suite directories. Add tests to the appropriate directory; update discovery if introducing another suite directory. A focused run is, for example, `node --test tests/app/search.test.ts`.

Node tests require complete tracked normalized datasets for all three games, including when a release selects only one game. Some also read the VI regression fixtures and `docs/audits/civ6/research-facts-audit.json`. They do not need installed games or private captures. Fixtures retain native locale identifiers such as `en_US`; normalized datasets use canonical identifiers such as `en-US`.

Python tests use synthetic temporary inputs. Most need only the standard library. Artwork tests requiring Pillow and the V Lua navigation test requiring `lupa.lua51` skip when those dependencies are unavailable. Install them in a local extraction environment to exercise those checks; a skipped test is not a passed extraction check.

## Built application verification

Browser checks live in `tools/verify/browser.ts`, outside these unit/extraction suites. They require installed Chrome (`CHROME_PATH` can override the executable) and a built static preview:

```sh
pnpm build
pnpm preview
# In another terminal:
pnpm test:browser
```

Preview defaults to port 4421; development uses 4420. Set `PROTOTYPE_ORIGIN` when testing another preview origin. Keep the same `BUILD_GAME` for build, preview, static verification and browser checks. Reports and screenshots live under `artifacts/solid/` or its `civ<game>/` subdirectory. Browser checks validate navigation, native content and offline restart/removal behavior.

`pnpm build` includes complete static verification; `pnpm verify:build` reruns it against the selected artifact. `pnpm verify:targets` compares split/combined parity after all four candidates have been built. See the [release guide](../docs/cloudflare-builds.md) for the full release workflow. `pnpm ci:build` installs dependencies and runs Node tests, both Python suites, build verification and typechecking; browser checks run separately against preview.
