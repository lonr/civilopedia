import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';

test('serialized release journal recovers uploads and rollback across process death and rejects stale jobs', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'worker-journal-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const args = ['tests/tooling/release_driver.py', dir];
  function run(action: string, receipt?: object, env = {}, expected = 0) {
    const result = spawnSync('python3', [...args, action, ...(receipt ? [JSON.stringify(receipt)] : [])],
      {encoding: 'utf8', env: {...process.env, ...env}});
    assert.equal(result.status, expected, result.stderr || result.stdout);
    return expected || !result.stdout.trim() ? result.stderr : JSON.parse(result.stdout);
  }
  const read = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const write = (name: string, data: unknown) => writeFileSync(join(dir, name), JSON.stringify(data));
  const evidence = (action: string) => ({challenge: run('status').challenges[action], report: 'fixture gate observation'});
  run('setup');
  const baseline = read('remote.json');
  run('transport');
  run('dry-run');
  assert.deepEqual(read('remote.json'), baseline);
  assert.ok(!existsSync(join(dir, 'ledger.json')));
  for (const key of ['WRANGLER_CI_MATCH_TAG', 'WRANGLER_CI_OVERRIDE_NAME', 'CLOUDFLARE_CI_OVERRIDE_WORKER_NAME', 'CLOUDFLARE_CI_MATCH_WORKER_TAG'])
    assert.match(run('begin', undefined, {[key]: 'another-worker'}, 1), /binds this runner/);

  const first = spawn('python3', [...args, 'begin'], {env: {...process.env, HOLD: '1'}});
  const finished = once(first, 'exit');
  for (let i = 0; i < 100 && !existsSync(join(dir, 'locked')); i++) await setTimeout(25);
  assert.match(run('begin', undefined, {}, 1), /BlockingIOError/);
  assert.deepEqual(await finished, [0, null]);
  run('begin', undefined, {}, 1);
  const original = read('plan.json');
  write('plan.json', {...original, job: randomUUID(), parent: original.job});
  assert.match(run('begin', undefined, {}, 1), /window open/);
  write('plan.json', original);

  run('upload', undefined, {DIE_AFTER: 'destination'}, 75);
  const wrongTag = read('remote.json');
  wrongTag.state.core.tag = wrongTag.state.civ5.tag;
  const interrupted = read('remote.json');
  write('remote.json', wrongTag);
  assert.match(run('resume', undefined, {}, 1), /Worker identity/);
  write('remote.json', interrupted);
  run('resume');
  assert.equal(Object.keys(run('status').versions).length, 2);
  run('upload', undefined, {FAIL_BEFORE: 'civ5'}, 1);
  assert.match(run('resume', undefined, {}, 1), /fresh evidence/);
  run('resume', evidence('resume'));
  run('upload');
  const staged = read('remote.json');
  assert.deepEqual(staged.state, baseline.state);
  assert.equal(staged.versions.core.length, 3);
  assert.equal(staged.versions.civ5.length, 1);

  const staleGate = evidence('activate');
  assert.match(run('activate', staleGate, {TIMEOUT_AFTER: 'core'}, 1), /TimeoutError/);
  run('resume');
  assert.match(run('activate', staleGate, {}, 1), /fresh evidence/);
  for (let i = 0; i < 4; i++) run('activate', evidence('activate'));
  const live = read('remote.json');
  assert.deepEqual(live.selections, ['core','civ5','civ6','civ7','core']);
  const drift = structuredClone(live);
  drift.state.civ5.deployment = randomUUID();
  write('remote.json', drift);
  assert.match(run('rollback', undefined, {}, 1), /Unexpected active deployment/);
  write('remote.json', live);

  run('rollback', evidence('rollback'), {DIE_AFTER: 'civ5'}, 75);
  run('resume');
  for (let i = 0; i < 3; i++) run('rollback', evidence('rollback'));
  assert.deepEqual(read('remote.json').selections.slice(-4), ['civ5','civ6','civ7','core']);
  assert.equal(run('status').active.core.version, staged.versions.core[0].id);
  run('close', evidence('close'));
  assert.equal(run('close', evidence('close')).closed, true);

  const old = read('plan.json');
  const next = {...old, parent: old.job, job: randomUUID(), workers: run('status').active};
  write('plan.json', next);
  run('begin');
  write('plan.json', old);
  assert.match(run('rollback', undefined, {}, 1), /does not own the release head/);
});

test('production adopts only a complete, matching four-Worker build before staging or selecting anything', t => {
  const dir = mkdtempSync(join(tmpdir(), 'worker-builds-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function run(command: string, failure?: RegExp, evidence?: object) {
    const result = spawnSync('python3', ['tests/tooling/release_driver.py', dir, command,
      ...(evidence ? [JSON.stringify(evidence)] : [])], { encoding: 'utf8' });
    assert.equal(result.status, failure ? 1 : 0, result.stderr || result.stdout);
    if (failure) assert.match(result.stderr, failure);
    else if (result.stdout.trim()) return JSON.parse(result.stdout);
  }
  const read = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const write = (name: string, data: unknown) => writeFileSync(join(dir, name), JSON.stringify(data));
  run('setup');
  const plan = { ...read('plan.json'), host: 'civilopedia.app' };
  write('plan.json', plan);
  const remote = read('remote.json');
  run('begin', /Pin all four/);
  for (const id of Object.keys(plan.workers)) {
    run('candidates', /Missing, mismatched or ambiguous/);
    remote.versions[id] = [{ id: randomUUID(), annotations: { 'workers/message': 'verified-' + id } }];
    write('remote.json', remote);
  }
  const { builds } = run('candidates');
  write('plan.json', { ...plan, builds: { ...builds, civ5: builds.civ6 } });
  run('begin', /Pin all four/);
  write('plan.json', { ...plan, builds });
  const stale = structuredClone(remote);
  stale.versions.civ5[0].annotations['workers/message'] = 'wrong-commit';
  write('remote.json', stale);
  run('begin', /mismatched.*civ5/);
  assert.ok(!existsSync(join(dir, 'ledger.json')));
  remote.versions.civ6.push({ ...remote.versions.civ6[0], id: randomUUID() });
  write('remote.json', remote);
  run('candidates', /ambiguous.*civ6/);
  assert.deepEqual(run('begin').versions, builds);
  run('activate', /Stage all versions/);
  const staged = run('upload');
  assert.equal(Object.keys(staged).length, 6);
  const after = read('remote.json');
  assert.deepEqual(after.state, remote.state);
  assert.equal(after.versions.core.length, 3);
  for (const id of ['civ5', 'civ6', 'civ7']) assert.deepEqual(after.versions[id], remote.versions[id]);
  const receipt = { challenge: run('status').challenges.activate, report: 'baseline probes' };
  write('remote.json', { ...after, versions: { ...after.versions, civ5: [] } });
  run('activate', /mismatched.*civ5/, receipt);
  assert.deepEqual(read('remote.json').selections, []);
  write('remote.json', after);
  assert.deepEqual(run('activate', undefined, receipt).selected, ['core', staged.bridge]);
});
