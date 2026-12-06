import assert from 'node:assert/strict';
import test from 'node:test';
import { developmentPaths, targetPaths } from '../../tools/build/target.ts';
test('targets isolate inputs, compiled artifacts and verification evidence', () => {
  assert.equal(targetPaths('all').client, 'dist/client');
  const targets = ['all', '5', '6', '7'].map(targetPaths);
  for (const key of ['generated', 'public', 'client', 'server', 'reports'] as const) assert.equal(new Set(targets.map(paths => paths[key])).size, 4);
  assert.equal(targetPaths('6').client, 'dist/civ6/client');
});
test('invalid scope fails rather than silently building or deploying everything', () => {
  for (const value of ['', 'vi', '5,6', '../5', 'ALL']) assert.throws(() => targetPaths(value), /BUILD_GAME/);
});

test('development data survives production preparation for every target', () => {
  for (const target of ['all', '5', '6', '7']) {
    const dev = developmentPaths(target), build = targetPaths(target);
    assert.notEqual(dev.generated, build.generated);
    assert.notEqual(dev.public, build.public);
    assert.ok(!dev.public.startsWith(build.public + '/'));
    assert.equal(dev.target, build.target);
    assert.equal(dev.client, build.client);
  }
  assert.equal(developmentPaths('6').public, 'generated/dev/civ6/public');
});
