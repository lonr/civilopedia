# Local upgrade and rollback protocol

Keep two verified **canonical combined releases**, A and B. Each has four Worker packages. Retain at most one peer release per Core. A+ serves every stable A byte and both immutable sets. B+ does the same with B stable. The game Workers serve the canonical packages unchanged. Each uses its own version of the replicated 404 and header controls. A failed game request stays with its owner.

Build each combined release once. Archive its four exact Worker directories and inventory outside the upload roots. Pin the inventory SHA-256 in an independently retained release record. Restore both archives from private artifact storage on a fresh runner. Look up the digests from that record before accepting the archives. Missing archives, wrong pins, a changed asset, an immutable URL collision, a missing pinned shell or an over-budget Worker stops preparation. A source revision by itself cannot recover the verified release bytes. Never use an earlier transitional Core as the source of another union.

From the repository root, run the following local checks with the two restored canonical directories, their trusted inventory digests and a new output path.

```sh
node tools/deploy/retention.ts "$A" "$A_SHA256" "$B" "$B_SHA256" "$TRANSITION"
node tools/verify/partition-transition.ts "$A" "$B" "$TRANSITION"
```

The union includes only the peer's missing files under `/assets/`, `/content/` and `/media/`. Shared immutable paths must have identical sizes and SHA-256. The builder independently rehashes both complete canonical packages and both new Core trees, budgets the four owners, and publishes the local transition directory only after both unions pass. The inventory outside the two Core roots identifies the canonical pins, tree digests, retained bytes and Paid headroom. Set `ASSET_FILE_LIMIT=20000` to check Free capacity.

## States and recovery

Let S be the starting release and T the destination. Read the table with S=A and T=B for upgrade. For a rollback from fully activated B, read it with S=B and T=A, retaining both immutable sets throughout. A new rollback starts with B+ already available. Use the serialized version release commands in the [operator guide](cloudflare-builds.md#serialized-version-releases).

| State | Stable Core | V | VI | VII | Next action or recovery |
| --- | --- | --- | --- | --- | --- |
| Settled | S only | S | S | S | Select S+ and wait for the availability gate. |
| Bridge ready | S+ | S | S | S | Select V at T. Hold S+ if stopped. |
| V changed | S+ | T | S | S | Select VI at T or restore V. |
| VI changed | S+ | T | T | S | Select VII at T or restore VI then V. |
| All pages changed | S+ | T | T | T | Select T+ or reverse the games in VII, VI, V order. |
| Destination active | T+ | T | T | T | Hold both immutable sets. Reverse with the same protocol. |
| Window closed | T only | T | T | T | An immediate one-Worker rollback is unsafe. Reconstruct and verify the pair before starting a new transition. |

On failure, keep serving the last observed row. If a selection's outcome is unknown, observe the owner before advancing or reversing it. Reversing a partial change walks the applied game steps back while keeping S+. A restored all-S deployment still needs S+ once any T pages reached readers.

The recovery window covers the current release and one explicitly designated peer until the operator closes the pair, before admitting a third release. Keep the verified artifacts and version references for the entire open window. Cleanup is eligible only when all game owners and stable Core have converged on the chosen survivor, activation and propagation gates have passed, and the pair has been explicitly retired for rollback. A failed gate or uncertain routing extends the window. Cleanup selects the already verified canonical survivor. It never edits an active upload tree or browser storage. Existing offline editions keep their own version and bytes. An unsupported old online tab that needs removed data uses the application's existing reload/recovery flow. An incomplete download that outlives the window can fail and must be retried from the current page.

Each supported service worker pins its complete shell at build time using request integrity. If installation crosses the stable switch, a changed response rejects the atomic cache addition and the client can retry. Old installations and published edition caches survive a failed update. A fresh mixed-version page can read and hydrate through the bridge. Its existing offline setup gates a new download on a shell for that page's release. If that shell has never been installed, retry offline setup after stable Core converges. Already-running downloads keep their checksummed inputs across the switch. The legacy Stage 3 worker lacks shell integrity. Establish a pinned-shell baseline before using this two-release protocol. An in-flight legacy first installation during initial bootstrap is outside this proof.

## Edge availability gate for staging

Before switching the first game, observe the intended Core version as active, then fetch over the public origin from multiple independent locations. Compare the stable library, service worker and offline HTML against S's inventory. For each release, check a release-distinct JS and versioned content file by **body SHA-256** and verify immutable cache headers. Include retained-only media when present. Probe cold URLs and ordinary cache keys. Repeat the probes before advancing after any timeout or inconsistent response. Probe changed articles and the other owners after each game switch. After switching stable Core, verify T's stable hashes, both immutable sets and all game owners again. Use the same gates in reverse. A control-plane success or one warm response cannot establish worldwide propagation. CDN caches, unsampled locations and requests already in flight leave residual skew risk until staging measures it.
