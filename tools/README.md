# Repository tooling

Package commands are the operational entry points. Internal modules are organized
by responsibility; old paths have no forwarding wrappers.

| Directory | Responsibility |
| --- | --- |
| `build/` | Target selection, runtime preparation, compilation, prerendering and CI. |
| `dev/` | Background development-server lifecycle and static preview. |
| `deploy/` | Package, verify and dry-run a combined release across four Worker directories. |
| `verify/` | Static output, browser/offline, per-game content and target-parity checks. |
| `data/` | Normalized dataset import, adapter orchestration and shared media registration. |
| `data/capture/` | Capture and verify native snapshots without changing installed games. |
| `data/civ5/`, `data/civ6/`, `data/civ7/` | Each game's capture, extraction, localization, import and runtime adapter. |
| `data/shared/` | Binary extraction, WebP encoding and strict XML localization operations shared by games. |
| `paths.ts`, `paths.py` | Repository-root resolution for tooling. |

## Build and release commands

Use `pnpm dev`, `pnpm dev:status`, `pnpm dev:logs`, `pnpm dev:stop`, `pnpm build`,
`pnpm preview`, `pnpm test:browser`, `pnpm verify:build`, `pnpm verify:targets`,
and `pnpm workers package|verify|dry-run <build-source-commit>`. Build and preview use the selected `BUILD_GAME`. Workers Builds uses `pnpm build:workers` for combined packaging and `pnpm deploy:all` for production. See [Cloudflare builds](../docs/cloudflare-builds.md).

Data preparation in `data/load.ts` validates selected datasets with
`src/lib/game-data.ts`, invokes their individual `adapter.ts` modules, then checks
article/locale/chapter inventories, inline artwork and cross-profile links.
Adapters interpret native content without owning offline storage or deployment.
`data/runtime.ts` registers media and records adapter/runtime dependencies for the
release fingerprint; changing an adapter invalidates the resulting offline release.

## Native data operations

Use `pnpm data:import 5|6|7` for complete normalized imports. The dispatcher calls
the selected game's `import_data` module. `data/bundle.py` encodes original PNGs through the shared lossy-WebP quality-85 policy, records source/output hashes, and stages a complete
output and invokes the same validator as builds before replacing any dataset.
See the [dataset contract](../data/README.md) for input options and provenance.

Use `pnpm snapshot --help` for native snapshot capture/verification, and
`pnpm capture:civ6` for VI's cache-to-candidate extractor. Other native extraction
and audit operations are explicit Python module commands, for example:

```sh
python3 -m tools.data.civ6.artwork --help
python3 -m tools.data.civ6.audit_artwork --help
python3 -m tools.data.civ7.portraits --help
python3 -m tools.data.shared.batch_extract --help
```

Run them from the repository root with the Python environment required by that
extractor. Pillow and Lupa remain optional native-extraction dependencies; they
are not needed to build already-normalized datasets. Python modules use package
imports; do not add `sys.path` patches or filename-based module loading.

Native image exporters require an explicit private `--output` directory. V/VII sprite exporters place original PNGs in `images/` with a checksum manifest in the same export; VI publishes only into its capture candidate's `data/artwork/` directory. They never write game images into `public/`.

Checked-in V/VII extraction manifests under `data/civ<game>/manifests/` retain native source metadata for regression checks. The unused VI fixture-image generators and duplicate source images have been removed. Optimized lossy-WebP `data/civ<game>/images/` payloads are the sole game-image inputs to builds and image-integrity tests.

## Validation

`pnpm typecheck` covers all TypeScript tools. Node tests are grouped under
`tests/app/`, `tests/data/` and `tests/tooling/` (see the [test guide](../tests/README.md)).
Native extraction tests are in `tests/assets/`, and snapshot/localization tests in
`tests/snapshots/`. Browser tests run against the corresponding built preview and
exercise offline restart behavior. Verify combined/per-game parity after changing
adapter or build boundaries. Documentation contains the current module paths;
private historical artifacts retain their original provenance.
