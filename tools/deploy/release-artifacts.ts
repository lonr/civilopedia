import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkConfig } from './output.ts';
import { capacity, partitions, sha256, verifyTree } from './partitions.ts';
import { marker } from './rollout.ts';
import { readRelease, retentionUnion } from './retention.ts';

type Pin = { root: string; sha256: string };
const plan: { a: Pin; b: Pin; transition: Pin } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const [a, b] = [plan.a, plan.b].map(pin => readRelease(pin.root, pin.sha256));
assert.notEqual(a.releaseId, b.releaseId);
assert.equal(b.format, 'cf', 'Only the previous archive may predate cf');
const bytes = readFileSync(join(plan.transition.root, 'inventory.json'));
assert.equal(sha256(bytes), plan.transition.sha256);
const { cores } = JSON.parse(bytes.toString());
assert.equal(cores.length, 2);
const artifacts: Record<string, {owner: string; directory: string; digest: string}> = {};
const limit = Number(process.env.ASSET_FILE_LIMIT ?? 100000);
for (const [index, release] of [a, b].entries()) {
  const peer = index ? a : b;
  const core = cores[index];
  const { entries } = retentionUnion(release.core, peer.core);
  const digest = sha256(JSON.stringify(entries));
  assert.equal(core.stable, release.releaseId);
  assert.equal(core.retainedFrom, peer.releaseId);
  assert.equal(core.inventory, release.checksum);
  assert.equal(core.digest, digest);
  assert.deepEqual(core.entries, entries);
  capacity(entries, limit);
  const directory = join(plan.transition.root, release.releaseId, 'core');
  checkConfig(directory, partitions[0]);
  verifyTree(join(directory, 'assets'), entries);
  artifacts[index ? 'destination' : 'bridge'] = {owner: 'core', directory, digest};
  for (const worker of release.workers) {
    capacity(worker.entries, limit);
    if (index) artifacts[worker.id] = {owner: worker.id, directory: join(release.root, worker.id), digest: worker.digest};
  }
}
console.log(JSON.stringify({ previous: a.releaseId, candidate: b.releaseId, revisions: [a.revision, b.revision], artifacts,
  markers: Object.fromEntries(partitions.map(worker => [worker.id, marker({ revision: b.revision, releaseId: b.releaseId,
    worker: { ...worker, digest: artifacts[worker.id].digest } })])),
  previousDigests: Object.fromEntries(a.workers.map(worker => [worker.id, worker.digest])) }));
