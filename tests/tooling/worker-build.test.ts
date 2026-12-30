import assert from 'node:assert/strict';
import test from 'node:test';
import { libraryPath, restorePage, serialize, snapshot } from '../../src/app/page-data.ts';
import { gameVersion } from '../../tools/build/release.ts';
import { renderedRoutes, targetPaths, workerPaths } from '../../tools/build/target.ts';
import { partitions } from '../../tools/deploy/partitions.ts';
import { releaseJob } from '../../tools/deploy/config.ts';
import { checkProject } from '../../tools/deploy/output.ts';
import { marker } from '../../tools/deploy/rollout.ts';

test('each connected job owns one route group and keeps the common shell and combined release target', async () => {
  const shared = ['/', '/fr-FR/', '/offline/'];
  const routes = [...shared, ...partitions.slice(1).map(w => w.prefix + 'test/')];
  const clients = new Set([targetPaths('all').client]);
  for (const worker of partitions) {
    const { id } = worker;
    await checkProject(worker);
    assert.equal(workerPaths(id).target, 'all');
    clients.add(workerPaths(id).client);
    assert.deepEqual(renderedRoutes(routes, id), id === 'core' ? shared : [...shared, worker.prefix + 'test/']);
  }
  assert.equal(clients.size, 5);
  for (const invalid of ['all', 'civ8', '5', '../core']) assert.throws(() => workerPaths(invalid));
});

test('build markers bind the revision, release, Worker and verified tree bytes', () => {
  const input = { revision: '0'.repeat(40), releaseId: 'a'.repeat(16), worker: { ...partitions[1], digest: 'd'.repeat(64) } };
  const value = marker(input);
  for (const change of [{ revision: '1'.repeat(40) }, { releaseId: 'b'.repeat(16) },
    { worker: { ...input.worker, digest: 'e'.repeat(64) } }, { worker: { ...input.worker, ...partitions[2] } }])
    assert.notEqual(marker({ ...input, ...change }), value);
});

test('game pages survive an unrelated data release, reject incompatible libraries and keep offline startup self-contained', () => {
  const game = { id: '5', name: 'V', profiles: [] } as const;
  const make = (version: string, ownHash: string, peerHash: string) => {
    const packs = ['5', '6'].map(id => ({ id: id + '/base/en-US', version, assets: [
      { url: '/content/' + version + '/' + id + '/base/en-US/catalog.json', sha256: id === '5' ? ownHash : peerHash },
    ] }));
    return { version, gameVersions: { '5': gameVersion('shared', game, packs) }, downloads: {}, games: [game] };
  };
  const before = make('1'.repeat(16), 'v', 'vi');
  const after = make('2'.repeat(16), 'v', 'changed');
  const incompatible = make('3'.repeat(16), 'changed', 'vi');
  const page = { status: 200, library: before, route: { game: '5' }, article: { title: '</script>' } };
  const data = snapshot(page);
  assert.equal(serialize(data), serialize(snapshot({ ...page, library: after })));
  assert.doesNotMatch(serialize(data), /downloads|<\/script>/);
  assert.equal(data.libraryPath, libraryPath(before, '5'));
  assert.deepEqual(restorePage(data, after), { ...page, library: after });
  assert.throws(() => restorePage(data, incompatible), /versions do not match/);
  for (const shell of [{ ...page, route: null, offline: true }, { ...page, status: 404 }])
    assert.deepEqual(snapshot(shell), shell);
});

test('Builds migration preflights all owners, preserves unrelated settings and is safe to retry', async () => {
  const { configure, settings } = await import('../../tools/deploy/builds.ts');
  const repo = { provider_type: 'github', provider_account_name: 'lonr', provider_account_id: '2',
    repo_name: 'civilopedia', repo_id: '3', branch: 'main' };
  const tags = new Map([...partitions, releaseJob].map((worker, i) => [worker.name, String(i + 1).repeat(32)]));
  const endpoint = '/builds/workers';
  const path = (id: number) => endpoint + '/' + tags.get(partitions[id].name);
  const current = { git_repository: repo, previews_enabled: false, production_settings: {
    root_directory: '/', build_command: 'old', build_token_uuid: 'token-reference',
    environment_variables: { PRIVATE: { value: 'do-not-copy' } },
  } };
  const state = new Map<string, any>([[path(0), current], [path(3), { ...current, git_repository: { ...repo, branch: 'other' } }]]);
  const changes: string[] = [];
  const api = async (url: string, method = 'GET', body?: any) => {
    if (url.startsWith('/workers/services/')) return { default_environment: { script: { tag: tags.get(url.split('/').at(-1)!) } } };
    if (method === 'GET') return state.get(url) ?? null;
    changes.push(method);
    assert.ok(!JSON.stringify(body).includes('do-not-copy'));
    if (method === 'POST') {
      assert.equal(url, endpoint);
      assert.deepEqual(body.git_repository, repo);
      assert.equal(body.production_settings.build_token_uuid, 'token-reference');
      assert.deepEqual(body.previews_base_config, { ...body.production_settings, deploy_command: 'echo Previews disabled' });
      state.set(endpoint + '/' + body.script_tag, body);
    } else {
      assert.equal(url, path(0));
      state.set(url, { ...current, ...body, production_settings: { ...current.production_settings, ...body.production_settings } });
    }
  };
  await assert.rejects(configure(api, true), /Unexpected repository/);
  state.delete(path(3));
  await configure(api, false);
  assert.deepEqual(changes, []);
  await configure(api, true);
  await configure(api, true);
  assert.deepEqual(changes, ['PATCH', 'POST', 'POST', 'POST', 'POST']);
  const release = settings(releaseJob);
  assert.equal(release.root_directory, 'workers/release');
  assert.equal(release.deploy_command, 'cd ../.. && node tools/deploy/coordinator.ts');
  assert.deepEqual(release.path_excludes, settings(partitions[0]).path_excludes);
  for (const worker of partitions) {
    const desired = settings(worker);
    assert.ok(desired.build_command.endsWith('pnpm build:worker ' + worker.id));
    assert.ok(desired.deploy_command.endsWith('pnpm upload:worker ' + worker.id));
    assert.deepEqual(desired.path_includes, ['*']);
    assert.ok(desired.path_excludes.includes('docs/*'));
  }
});
