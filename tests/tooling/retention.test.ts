import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeConfig } from '../../tools/deploy/output.ts';
import { partitions, scan, sha256 } from '../../tools/deploy/partitions.ts';
import { readRelease, retentionUnion } from '../../tools/deploy/retention.ts';
const file = (path: string, sha256 = 'current') => ({ path, bytes: 1, sha256 });

test('only missing immutable entries survive from the single pinned peer', () => {
  const current = [file('library.json'), file('assets/shared.js')];
  const prior = ['library.json', 'sw.js', '404.html', '_headers', '_redirects', 'icons/icon.png', 'assets/old.js', 'content/old/page.json', 'media/icon.webp'].map(path => file(path, 'prior'));
  const { entries, retained } = retentionUnion(current, [...prior, file('assets/shared.js')]);
  assert.deepEqual(retained.map(entry => entry.path), ['assets/old.js', 'content/old/page.json', 'media/icon.webp']);
  assert.deepEqual(entries.map(entry => entry.path), ['assets/old.js', 'assets/shared.js', 'content/old/page.json', 'library.json', 'media/icon.webp']);
  for (const path of ['content/same/page.json', 'assets/shared.js', 'media/icon.webp'])
    assert.throws(() => retentionUnion([file(path)], [file(path, 'different')]), /Immutable collision/);
});

test('prior bytes must match the independently selected inventory pin', t => {
  const root = mkdtempSync(join(tmpdir(), 'retention-input-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workers = partitions.map(partition => {
    const { id } = partition;
    const directory = join(root, id, 'assets');
    mkdirSync(directory, { recursive: true });
    writeConfig(join(root, id), partition);
    writeFileSync(join(directory, '404.html'), 'original');
    const entries = scan(directory);
    return { id, entries, digest: sha256(JSON.stringify(entries)) };
  });
  const bytes = JSON.stringify({ format: 'cf', releaseId: 'a'.repeat(16), workers });
  writeFileSync(join(root, 'inventory.json'), bytes);
  assert.throws(() => readRelease(root, sha256(bytes + ' ')), /Untrusted release inventory/);
  writeFileSync(join(root, 'civ6/assets/404.html'), 'modified');
  assert.throws(() => readRelease(root, sha256(bytes)), /Unexpected artifact entry/);
});

test('retained game pages resolve both libraries and shared game keys follow the stable Core', () => {
  const path = 'page-libraries/5/1234567890abcdef.json';
  const retained = 'page-libraries/7/abcdef1234567890.json';
  const { entries } = retentionUnion([file(path)], [file(path, 'other'), file(retained, 'other'), file('page-libraries/other')]);
  assert.deepEqual(entries, [file(path), file(retained, 'other')]);
});
