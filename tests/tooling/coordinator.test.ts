import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { partitions, releaseJob } from '../../tools/deploy/config.ts';
import { coordinate } from '../../tools/deploy/coordinator.ts';
import { buildTag, marker } from '../../tools/deploy/rollout.ts';

function fixture() {
  const run = { revision: 'a'.repeat(40), account: '1'.repeat(32), build: randomUUID() };
  const checks = [...partitions, releaseJob].map(({ name, id }) => {
    const build = id === 'release' ? run.build : randomUUID();
    return { app: { id: 85455, slug: 'cloudflare-workers-and-pages' }, head_sha: run.revision,
      name: 'Workers Builds: ' + name, external_id: build, started_at: new Date().toISOString(),
      details_url: 'https://dash.cloudflare.com/' + run.account + '/workers/services/view/' + name + '/production/builds/' + build,
      status: id === 'release' ? 'in_progress' : 'completed', conclusion: id === 'release' ? null : 'success' };
  });
  function upload(i: number, releaseId = 'c'.repeat(16), build = checks[i].external_id) {
    const message = marker({ revision: run.revision, releaseId, worker: { ...partitions[i], digest: 'f'.repeat(64) } });
    return { id: randomUUID(), annotations: { 'workers/message': message, 'workers/tag': buildTag(run.revision, build, message) } };
  }
  const versions = partitions.map((_, i) => [upload(i), upload(i, undefined, randomUUID())]);
  const desired = versions.map(pair => pair[0].id);
  const original = versions.map(pair => pair[1].id);
  const live = original.map(version_id => ({ id: randomUUID(), versions: [{ version_id, percentage: 100 }], annotations: {} }));
  const writes: number[] = [];
  const current = () => live.map(row => row.versions[0].version_id);
  const client = {
    checks: async () => structuredClone(checks),
    main: () => run.revision,
    wait: async () => { throw new Error('still waiting'); },
    async api(path: string, body?: any) {
      const i = partitions.findIndex(p => path.startsWith('/workers/scripts/' + p.name + '/'));
      assert.ok(i >= 0);
      if (path.endsWith('/versions?deployable=true')) return { items: structuredClone(versions[i]) };
      assert.ok(path.endsWith('/deployments'));
      if (!body) return { deployments: [structuredClone(live[i])] };
      writes.push(i);
      assert.equal(body.strategy, 'percentage');
      assert.equal(body.versions.length, 1);
      assert.equal(body.versions[0].percentage, 100);
      live[i] = { id: randomUUID(), versions: body.versions, annotations: body.annotations };
      return live[i];
    },
  };
  return { run, checks, versions, upload, live, writes, original, desired, current, client, start: () => coordinate(run, client) };
}

test('all four successful jobs select their own verified attempt, Core first, and a retry is a no-op', async () => {
  const f = fixture();
  f.versions[2].reverse();
  await f.start();
  assert.deepEqual(f.writes, [0, 1, 2, 3]);
  assert.deepEqual(f.current(), f.desired);
  await f.start();
  assert.equal(f.writes.length, 4);
});

test('staged versions alone cannot change traffic before the last check passes', async () => {
  const f = fixture();
  const pending = f.checks[1];
  pending.status = 'in_progress';
  pending.conclusion = null;
  f.client.wait = async () => {
    assert.deepEqual(f.writes, []);
    pending.status = 'completed';
    pending.conclusion = 'success';
  };
  await f.start();
  assert.deepEqual(f.current(), f.desired);
});

test('a retry starting during final verification invalidates the release', async () => {
  const f = fixture();
  const api = f.client.api;
  f.client.api = async (path, body) => {
    const result = await api(path, body);
    if (path.endsWith('/deployments')) f.checks[1].status = 'in_progress';
    return result;
  };
  await assert.rejects(f.start(), /Build changed/);
  assert.deepEqual(f.writes, []);
});

test('rejects stale, failed, ambiguous or incomplete evidence before the first write', async () => {
  const cases: [string, (f: ReturnType<typeof fixture>) => void][] = [
    ['failed build', f => f.checks[1].conclusion = 'failure'],
    ['canceled', f => f.checks[1].conclusion = 'cancelled'],
    ['mixed commits', f => f.checks[3].head_sha = 'b'.repeat(40)],
    ['missing check', f => f.checks.splice(0, 1)],
    ['different app', f => f.checks[0].app.id++],
    ['different account', f => f.checks[2].details_url = 'https://example.org/'],
    ['duplicate check', f => f.checks.push(f.checks[0])],
    ['release retry', f => f.run.build = randomUUID()],
    ['time limit', f => f.checks[4].started_at = new Date(0).toISOString()],
    ['main advanced', f => f.client.main = () => 'b'.repeat(40)],
    ['missing upload', f => f.versions[1].shift()],
    ['duplicate upload', f => f.versions[2].push(f.upload(2))],
    ['wrong attempt', f => f.versions[1][0] = f.upload(1, undefined, randomUUID())],
    ['changed marker', f => f.versions[1][0].annotations['workers/message'] += 'x'],
    ['mixed releases', f => f.versions[1][0] = f.upload(1, 'e'.repeat(16))],
    ['split traffic', f => f.live[3].versions[0].percentage = 50],
    ['previous version unavailable', f => f.versions[1].pop()],
  ];
  for (const [name, change] of cases) {
    const f = fixture();
    change(f);
    await assert.rejects(f.start(), name);
    assert.deepEqual(f.writes, [], name);
  }
});

test('waits for sibling writes to finish and restores games before Core on a rejected deployment', async () => {
  const f = fixture();
  const api = f.client.api;
  f.client.api = async (path, body) => {
    if (body && path.includes('civ5')) throw new Error('rejected');
    if (body && path.includes('civ6')) await new Promise(resolve => setImmediate(resolve));
    return api(path, body);
  };
  await assert.rejects(f.start(), /rejected/);
  assert.deepEqual(f.current(), f.original);
  assert.deepEqual(f.writes, [0, 3, 2, 3, 2, 0]);
});

test('reads back a lost write response without replaying it', async () => {
  const f = fixture();
  const api = f.client.api;
  f.client.api = async (path, body) => {
    const result = await api(path, body);
    if (body) throw new Error('lost response');
    return result;
  };
  await f.start();
  assert.deepEqual(f.current(), f.desired);
  assert.equal(f.writes.length, 4);
});

test('refuses to roll back a different deployment or remove Core under a stranded game', async () => {
  const f = fixture();
  const api = f.client.api;
  f.client.api = async (path, body) => {
    const result = await api(path, body);
    if (body && path.includes('civ6')) f.live[2].annotations = { 'workers/message': 'another operator' };
    return result;
  };
  await assert.rejects(f.start(), /Recovery incomplete/);
  assert.deepEqual(f.current(), [f.desired[0], f.original[1], f.desired[2], f.original[3]]);
  assert.deepEqual(f.writes, [0, 1, 2, 3, 1, 3]);
});
