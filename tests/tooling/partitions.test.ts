import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { capacity, distribution, owner, redirects, scan, verifyTree } from '../../tools/deploy/partitions.ts';

test('only the three slash-bounded native routes override Core', () => {
  for (const game of ['5','6','7']) {
    for (const path of ['/civilization/' + game, '/civilization/' + game + '0/', '/media/' + game + '/image.webp']) assert.equal(owner(path).id, 'core');
    assert.equal(owner('/civilization/' + game + '/').id, 'civ' + game);
    assert.ok(redirects.includes('/civilization/' + game + ' /civilization/' + game + '/ 308\n'));
  }
});

test('combined inventories can exceed Paid capacity while every artifact fits', () => {
  const entries = Array.from({ length: 100001 }, (_, i) => ({ path: 'civilization/' + (5 + i % 3) + '/' + i + '/index.html', bytes: 1, sha256: 'a' }));
  for (const path of ['_headers', '404.html']) entries.push({ path, bytes: 1, sha256: 'b' });
  assert.throws(() => capacity(entries, 100000), /file limit/);
  const groups = distribution(entries);
  for (const files of Object.values(groups)) assert.ok(capacity(files, 100000).remainingFiles > 0);
  assert.equal(groups.core.length, 3);
  assert.throws(() => capacity(groups.civ6, 20000), /file limit/);
  assert.throws(() => capacity([{ ...entries[0], bytes: 25 * 1024 * 1024 + 1 }], 100000), /25 MiB/);
});

test('artifact verification detects missing, altered, duplicate, misplaced and extra bytes', t => {
  const root = mkdtempSync(join(tmpdir(), 'worker-partitions-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const core = join(root, 'core'), game = join(root, 'civ5');
  mkdirSync(core);
  mkdirSync(game);
  const file = join(game, 'index.html');
  writeFileSync(file, 'original');
  const expectedCore = scan(core), expectedGame = scan(game);
  function verify() {
    verifyTree(core, expectedCore);
    verifyTree(game, expectedGame);
  }
  verify();
  writeFileSync(file, 'altered!');
  assert.throws(verify);
  writeFileSync(file, 'original');
  const copy = join(core, 'index.html');
  cpSync(file, copy);
  assert.throws(verify);
  rmSync(copy);
  renameSync(file, copy);
  assert.throws(verify);
  rmSync(copy);
  assert.throws(verify);
  writeFileSync(file, 'original');
  writeFileSync(join(game, '.assetsignore'), '');
  assert.throws(verify);
});

test('all production artifact commands reject focused builds before reading files', () => {
  for (const action of ['package', 'verify', 'dry-run']) {
    const result = spawnSync(process.execPath, ['tools/deploy/assets.ts', action], { env: { ...process.env, BUILD_GAME: '5' }, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /requires a combined build/);
  }
});
