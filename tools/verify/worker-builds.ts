// Compare local runs of the four independent jobs with a verified combined site.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { paths, workerId, workerPaths } from '../build/target.ts';
import { configFor, distribution, partitions, scan, sha256, verifyTree } from '../deploy/partitions.ts';
import { checkOutput } from '../deploy/output.ts';
import { marker } from '../deploy/rollout.ts';

assert.ok(!workerId && paths.target === 'all', 'Use a combined build');
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const library = read(join(paths.client, 'library.json'));
const groups = distribution(scan(paths.client), library);
const revisions = new Set<string>();
for (const worker of partitions) {
  const dir = join(workerPaths(worker.id).reports, 'package');
  const job = read(join(dir, 'inventory.json'));
  revisions.add(job.revision);
  const files = groups[worker.id];
  assert.equal(job.releaseId, library.version);
  assert.deepEqual(job.worker, { ...worker, digest: sha256(JSON.stringify(files)) });
  const assets = await checkOutput(dir, configFor(worker));
  assert.deepEqual(job.entries, files);
  verifyTree(assets, files);
  console.log(worker.name, files.length, 'files match', marker(job));
}
assert.equal(revisions.size, 1, 'Mixed job revisions');
