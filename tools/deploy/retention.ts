import assert from 'node:assert/strict';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkConfig, writeConfig } from './output.ts';
import { capacity, comparePaths, configFor, partitions, routesFor, sha256, verifyTree, type Entry } from './partitions.ts';

const immutable = /^(assets|content|media)\//;
export function retentionUnion(current: Entry[], other: Entry[]) {
  const files = new Map(current.map(entry => [entry.path, entry]));
  const retained = [];
  for (const entry of other) {
    // A shared game key can refer to either generation of the combined
    // library. Prefer the stable Core's copy whenever both are compatible.
    if (/^page-libraries\/[567]\/[0-9a-f]{16}\.json$/.test(entry.path)) {
      if (files.has(entry.path)) continue;
    } else if (!immutable.test(entry.path)) continue;
    const shared = files.get(entry.path);
    if (shared) assert.deepEqual(shared, entry, 'Immutable collision: ' + entry.path);
    else {
      retained.push(entry);
      files.set(entry.path, entry);
    }
  }
  return { entries: [...files.values()].sort(comparePaths), retained };
}

export function readRelease(root: string, checksum: string) {
  const bytes = readFileSync(join(root, 'inventory.json'));
  assert.equal(sha256(bytes), checksum, 'Untrusted release inventory: ' + root);
  const inventory: { format?: string; revision: string; releaseId: string; workers: { id: string; digest: string; entries: Entry[] }[] } = JSON.parse(bytes.toString());
  assert.deepEqual(inventory.workers.map(worker => worker.id), partitions.map(partition => partition.id));
  assert.match(inventory.releaseId, /^[a-f0-9]{16}$/);
  for (const [index, worker] of inventory.workers.entries()) {
    const partition = partitions[index];
    if (inventory.format === undefined) {
      // Read-only verification of the pinned pre-cf release for the first transition.
      const config = configFor(partition);
      assert.deepEqual(JSON.parse(readFileSync(join(root, worker.id, 'wrangler.json'), 'utf8')), {
        name: config.name, compatibility_date: config.compatibilityDate, compatibility_flags: config.compatibilityFlags,
        workers_dev: config.workersDev, preview_urls: config.previewUrls, previews: {}, observability: config.observability,
        routes: routesFor(partition), assets: { directory: './assets', not_found_handling: config.assets.notFoundHandling },
      }, 'Unexpected previous Worker config');
    } else {
      assert.equal(inventory.format, 'cf');
      checkConfig(join(root, worker.id), partition);
    }
    assert.equal(sha256(JSON.stringify(worker.entries)), worker.digest);
    verifyTree(join(root, worker.id, 'assets'), worker.entries);
  }
  const core = inventory.workers[0].entries;
  // Only accept a canonical single-release package as a retention input.
  assert.ok(core.filter(entry => entry.path.startsWith('content/')).every(entry => entry.path.startsWith('content/' + inventory.releaseId + '/')));
  // A legacy installer can publish a mixed shell under a valid release ID.
  // Require both members of the pair to have build-pinned shell integrity.
  const sw = readFileSync(join(root, 'core/assets/sw.js'), 'utf8');
  const shell: string[] = JSON.parse(sw.match(/^const SHELL_ASSETS = (.*);$/m)?.[1] ?? 'null');
  const integrity = JSON.parse(sw.match(/^const SHELL_INTEGRITY = (.*);$/m)?.[1] ?? 'null');
  assert.ok(integrity && Array.isArray(shell) && shell.includes('/offline/') && shell.includes('/library.json'), 'Missing release-pinned shell');
  assert.deepEqual(Object.keys(integrity), shell);
  for (const url of shell) {
    const file = core.find(entry => entry.path === url.slice(1) + (url.endsWith('/') ? 'index.html' : ''));
    assert.ok(file, 'Missing shell member ' + url);
    assert.equal(integrity[url], 'sha256-' + Buffer.from(file.sha256, 'hex').toString('base64'), url);
  }
  return { root, checksum, ...inventory, core };
}

export function buildTransition(a: ReturnType<typeof readRelease>, b: ReturnType<typeof readRelease>, output: string, limit: number) {
  assert.notEqual(a.releaseId, b.releaseId);
  for (const release of [a, b]) assert.ok(!resolve(output).startsWith(resolve(release.root) + sep), 'Output overlaps release input');
  assert.ok(!existsSync(output), 'Choose a new transition output directory');
  mkdirSync(dirname(output), { recursive: true });
  const stage = mkdtempSync(join(dirname(output), '.retain-'));
  try {
    const cores = [a, b].map((release, index) => {
      const other = index ? a : b;
      const { entries, retained } = retentionUnion(release.core, other.core);
      const budget = capacity(entries, limit);
      const directory = join(stage, release.releaseId, 'core');
      for (const [source, files] of [[release, release.core], [other, retained]] as const) {
        for (const file of files) {
          const dest = join(directory, 'assets', file.path);
          mkdirSync(dirname(dest), { recursive: true });
          copyFileSync(join(source.root, 'core/assets', file.path), dest, constants.COPYFILE_FICLONE);
        }
      }
      verifyTree(join(directory, 'assets'), entries);
      writeConfig(directory, partitions[0]);
      return { stable: release.releaseId, inventory: release.checksum, retainedFrom: other.releaseId, ...budget,
        retainedFiles: retained.length, retainedBytes: retained.reduce((sum, file) => sum + file.bytes, 0),
        digest: sha256(JSON.stringify(entries)), entries,
        games: release.workers.slice(1).map(worker => ({ id: worker.id, digest: worker.digest, ...capacity(worker.entries, limit) })) };
    });
    writeFileSync(join(stage, 'inventory.json'), JSON.stringify({ cores }) + '\n');
    renameSync(stage, output);
    for (const { entries, ...summary } of cores) console.log(JSON.stringify(summary));
  } finally { rmSync(stage, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [a, aHash, b, bHash, output, ...extra] = process.argv.slice(2);
  assert.ok(output && !extra.length, 'Usage: node tools/deploy/retention.ts <A directory> <A inventory SHA256> <B directory> <B inventory SHA256> <new output directory>');
  buildTransition(readRelease(a, aHash), readRelease(b, bHash), resolve(output), Number(process.env.ASSET_FILE_LIMIT ?? 100000));
}
