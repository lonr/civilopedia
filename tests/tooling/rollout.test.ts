import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { writeOutput, checkOutput } from '../../tools/deploy/output.ts';
import { configFor, partitions } from '../../tools/deploy/partitions.ts';
import { buildTag, marker, runUpload, uploadReceipt } from '../../tools/deploy/rollout.ts';

const worker = partitions[1];
const version = '8b2adcf1-cacf-4df1-9dfc-5fc03cac64c7';
const receipt = { type: 'version-upload', worker_name: worker.name, version_id: version };
const message = marker({ revision: 'a'.repeat(40), releaseId: 'b'.repeat(16), worker: { ...worker, digest: 'c'.repeat(64) } });

test('cf receipt is unique and specific to the Worker and operation', () => {
  const line = JSON.stringify(receipt);
  assert.equal(uploadReceipt(line + '\n', worker.name), version);
  assert.throws(() => uploadReceipt(line, worker.name, 'expected'), /Worker tag/);
  assert.equal(uploadReceipt(JSON.stringify({ ...receipt, worker_tag: 'expected' }), worker.name, 'expected'), version);
  for (const invalid of ['', 'truncated', line + '\n' + line, '{"type":"error"}\n' + line,
    ...[{ type: 'deploy' }, { worker_name_overridden: true }, { worker_name: 'civilopedia' }, { version_id: null }, { version_id: 'bad' }]
      .map(fields => JSON.stringify({ ...receipt, ...fields }))])
    assert.throws(() => uploadReceipt(invalid, worker.name));
});

test('a killed inner CLI, a false zero and stale reports cannot pass the upload gate', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'worker-rollout-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const assets = await writeOutput(dir, configFor(worker));
  mkdirSync(assets);
  writeFileSync(join(assets, 'index.html'), 'test');
  const fake = join(dir, 'cli.cjs');
  const report = join(dir, 'report.ndjson');
  const env = { WRANGLER_OUTPUT_FILE_PATH: report, WRANGLER_CI_OVERRIDE_NAME: worker.name, WORKERS_CI: '1',
    WORKERS_CI_BUILD_UUID: crypto.randomUUID(), WORKERS_CI_COMMIT_SHA: 'a'.repeat(40) };
  const run = () => runUpload(dir, worker, message, env, fake);
  await assert.rejects(runUpload(dir, partitions[0], message, env, fake), /Worker mismatch/);
  await assert.rejects(runUpload(dir, worker, message, { ...env, WORKERS_CI_BUILD_UUID: '' }, fake), /Builds UUID/);
  await assert.rejects(runUpload(dir, worker, message,
    { ...env, CLOUDFLARE_CI_OVERRIDE_WORKER_NAME: 'other' }, fake), /Worker mismatch/);
  await assert.rejects(runUpload(dir, worker, message,
    { ...env, CLOUDFLARE_CI_MATCH_WORKER_TAG: 'one', WRANGLER_CI_MATCH_TAG: 'two' }, fake), /Conflicting Worker tags/);
  assert.ok(!existsSync(report));
  writeFileSync(report, JSON.stringify(receipt) + '\n');
  for (const signal of ['SIGKILL', 'SIGTERM']) {
    writeFileSync(fake, `process.kill(process.pid, '${signal}')`);
    await assert.rejects(run(), new RegExp(signal));
  }
  writeFileSync(fake, 'process.exit(4)');
  await assert.rejects(run(), /exit code 4/);
  writeFileSync(fake, 'process.exit(0)');
  await assert.rejects(run(), /ENOENT/);
  writeFileSync(fake, `const {writeFileSync}=require('node:fs');
    const assert = require('node:assert/strict');
    assert.deepEqual(process.argv.slice(2,7), ['workers','versions','create','--prebuilt','--message']);
    assert.equal(require('node:fs').readFileSync('.cloudflare/output/v1/workers/default/assets/index.html','utf8'), 'test');
    assert.equal(process.env.WRANGLER_CI_OVERRIDE_NAME, '${worker.name}');
    assert.deepEqual(process.argv.slice(-3), ['${message}', '--tag', '${buildTag(env.WORKERS_CI_COMMIT_SHA, env.WORKERS_CI_BUILD_UUID, message)}']);
    writeFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH, JSON.stringify(${JSON.stringify(receipt)})+'\\n');`);
  assert.equal(await run(), version);
  assert.equal(readFileSync(report,'utf8'), (JSON.stringify(receipt) + '\n').repeat(2));
});

test('prebuilt uploads reject a different owner, injected settings and linked assets', async t => {
  const root = mkdtempSync(join(tmpdir(), 'worker-output-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const config = configFor(worker);
  const assets = await writeOutput(root, config);
  mkdirSync(assets);
  assert.equal(await checkOutput(root, config), assets);
  await assert.rejects(checkOutput(root, configFor(partitions[0])), /build configuration/);
  symlinkSync(root, join(assets, 'unexpected'));
  await assert.rejects(checkOutput(root, config), /symlink/);
  rmSync(join(assets, 'unexpected'));
  writeFileSync(join(root, '.cloudflare/output/v1/config.json'),
    JSON.stringify({ buildContext: { isPreview: true } }));
  await assert.rejects(checkOutput(root, config));
});

test('the retired multi-Worker deploy path, local uploads and stale or preview jobs are blocked', () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  function fails(args: string[], env: NodeJS.ProcessEnv, expected: RegExp) {
    const child = spawnSync(process.execPath, args, { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
    assert.equal(child.status, 1);
    assert.match(child.stderr, expected);
  }
  const upload = ['tools/deploy/worker.ts', 'upload', 'civ5'];
  fails(['tools/deploy/assets.ts', 'deploy', head], {}, /Usage:/);
  fails(upload, {}, /require Workers Builds/);
  fails(upload, { WORKERS_CI: '1', WORKERS_CI_COMMIT_SHA: 'stale' }, /commit mismatch/);
  fails(upload, { WORKERS_CI: '1', WORKERS_CI_COMMIT_SHA: head, WORKERS_CI_BRANCH: 'preview' }, /production branch/);
});
