import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { previewResponse } from '../../tools/dev/preview-response.ts';
import { partitions, redirects } from '../../tools/deploy/partitions.ts';

test('split preview resolves redirects, headers, files and missing pages in the selected owner', async t => {
  const release = await mkdtemp(join(tmpdir(), 'civilopedia-preview-'));
  t.after(() => rm(release, { recursive: true, force: true }));
  const combined = join(release, 'combined');
  const article = 'civilization/6/missing/';
  for (const root of [combined, join(release, 'core/assets')]) {
    await mkdir(join(root, article), { recursive: true });
    await writeFile(join(root, article, 'index.html'), 'wrong owner');
  }
  for (const { id } of partitions) {
    const root = join(release, id, 'assets');
    await mkdir(root, { recursive: true });
    await writeFile(join(root, '404.html'), id);
    await writeFile(join(root, '_headers'), '/*\n  X-Test-Owner: ' + id + '\n');
    if (id === 'core') await writeFile(join(root, '_redirects'), redirects + '/test /elsewhere/ 308\n');
  }
  const serve = await previewResponse(combined, release);
  for (const [path, expected] of [['/' + article, 'civ6'], ['/civilization/5/', 'civ5'], ['/civilization/7/', 'civ7'], ['/civilization/60/', 'core']]) {
    const result = await serve(new URL(path, 'http://localhost'));
    assert.equal(result.status, 404);
    assert.equal(result.body?.toString(), expected);
    assert.equal(new Headers(result.headers as Record<string, string>).get('X-Test-Owner'), expected);
  }
  const redirect = await serve(new URL('http://localhost/test?a=1&b=2'));
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.Location, '/elsewhere/?a=1&b=2');
});
