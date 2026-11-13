import assert from 'node:assert/strict';
import test from 'node:test';
import { targetPaths } from '../tools/build-target.ts';
test('targets isolate inputs, compiled artifacts and verification evidence', () => {
  assert.equal(targetPaths('all').client, 'dist/client');
  const targets = ['all', '5', '6', '7'].map(targetPaths);
  for (const key of ['generated', 'public', 'client', 'server', 'reports'] as const) assert.equal(new Set(targets.map(paths => paths[key])).size, 4);
  assert.equal(targetPaths('6').client, 'dist/civ6/client');
});
test('invalid scope fails rather than silently building or deploying everything', () => {
  for (const value of ['', 'vi', '5,6', '../5', 'ALL']) assert.throws(() => targetPaths(value), /BUILD_GAME/);
});
