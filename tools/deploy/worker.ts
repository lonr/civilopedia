import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { getWorkerAssetsDir } from '@cloudflare/build-output-utils';
import type { Library } from '../../src/app/model.ts';
import { measure } from '../build/metrics.ts';
import { removeDirectory, workerPaths } from '../build/target.ts';
import { renderHeaders } from '../build/release.ts';
import { capacity, configFor, host, owner, partitions, redirectsFor, replicated, scan, sha256, verifyTree } from './partitions.ts';
import { checkProject, writeOutput } from './output.ts';
import { marker, runUpload } from './rollout.ts';

const [action, id, ...extra] = process.argv.slice(2);
const worker = partitions.find(p => p.id === id);
assert.ok(worker && !extra.length && ['build', 'upload', 'dry-run'].includes(action), 'Expected a single Worker: core, civ5, civ6 or civ7');
assert.ok(!process.env.CIVILOPEDIA_WORKER && process.env.CIVILOPEDIA_DEV !== '1' && (process.env.BUILD_GAME ?? 'all') === 'all',
  'Start the job from an unscoped checkout');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (action === 'upload' || process.env.WORKERS_CI === '1') {
  assert.equal(process.env.WORKERS_CI, '1', 'Live uploads require Workers Builds');
  assert.equal(process.env.WORKERS_CI_COMMIT_SHA, revision, 'Build commit mismatch');
  assert.equal(process.env.WORKERS_CI_BRANCH, 'main', 'Only the production branch may stage Worker versions');
}
const paths = workerPaths(id);
const dir = resolve(paths.reports, 'package');
const assets = getWorkerAssetsDir(dir);
const inventory = join(dir, 'inventory.json');
await checkProject(worker);
const limit = Number(process.env.ASSET_FILE_LIMIT ?? 100000);
const read = (file: string) => readFileSync(file, 'utf8');
const write = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value) + '\n');

if (action === 'build') {
  removeDirectory(dir);
  execFileSync(process.execPath, ['tools/build/build.ts'], { stdio: 'inherit', env: { ...process.env,
    CIVILOPEDIA_WORKER: id, BUILD_GAME: 'all', SITE_URL: 'https://' + host, SITE_NOINDEX: '0' } });
  measure('package');
  const library: Library = JSON.parse(read(join(paths.client, 'library.json')));
  assert.equal(read(join(paths.client, '_headers')), renderHeaders(false));
  const fallback = read(join(paths.client, '404.html')).match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(fallback && JSON.parse(fallback).status === 404, 'Invalid rendered 404');
  // Only move files out of this job’s private build. Never copy a second
  // multi-gigabyte snapshot or modify the combined local release.
  await writeOutput(dir, configFor(worker));
  const subtree = worker.prefix.slice(1, -1);
  mkdirSync(dirname(join(assets, subtree)), { recursive: true });
  renameSync(join(paths.client, subtree), join(assets, subtree));
  if (id !== 'core') for (const name of replicated) copyFileSync(join(paths.client, name), join(assets, name));
  writeFileSync(join(assets, '_redirects'), redirectsFor(id, library));
  const entries = scan(assets);
  for (const entry of entries) {
    if (!replicated.includes(entry.path) && entry.path !== '_redirects')
      assert.equal(owner('/' + entry.path).id, id, 'Wrong Worker asset: ' + entry.path);
  }
  const candidate = { revision, releaseId: library.version, worker: { ...worker, digest: sha256(JSON.stringify(entries)) } };
  const message = marker(candidate);
  console.log({ ...candidate, ...capacity(entries, limit), message });
  // Publish the inventory last so interrupted builds cannot be uploaded.
  write(inventory, { ...candidate, entries });
} else {
  const candidate = JSON.parse(read(inventory));
  assert.equal(candidate.revision, revision, 'Stale Worker build');
  assert.deepEqual(candidate.worker, { ...worker, digest: sha256(JSON.stringify(candidate.entries)) });
  const message = marker(candidate);
  capacity(candidate.entries, limit);
  verifyTree(assets, candidate.entries);
  await runUpload(dir, worker, action === 'upload' ? message : undefined);
}
