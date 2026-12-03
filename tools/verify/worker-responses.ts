// Probe each artifact directly in the locked local Workers runtime.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createTestHarness } from 'wrangler';
import { games, partitions, sha256 } from '../deploy/partitions.ts';

const [directory] = process.argv.slice(2);
assert.ok(directory, 'Pass the packaged release directory');
const release = resolve(directory);
const manifest = JSON.parse(readFileSync(join(release, 'inventory.json'), 'utf8'));
for (const partition of partitions) {
  const dir = join(release, partition.id);
  const server = createTestHarness({ workers: [{ configPath: join(dir, 'wrangler.json') }] });
  try {
    await server.listen();
    // Use the HTTP entry point to include the runtime’s static asset router.
    async function check(path: string, status: number, file: string, cache?: string) {
      const response = await server.fetch(path, { redirect: 'manual' });
      assert.equal(response.status, status, path);
      console.log(partition.name, status, path, Object.fromEntries(response.headers));
      assert.equal(sha256(Buffer.from(await response.arrayBuffer())), sha256(readFileSync(join(dir, 'assets', file))), path);
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff', path);
      assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin', path);
      if (cache) assert.equal(response.headers.get('Cache-Control'), cache, path);
    }
    await check(partition.prefix + 'missing/', 404, '404.html');
    const entries: { path: string }[] = manifest.workers.find((w: { id: string }) => w.id === partition.id).entries;
    if (partition.id === 'core') {
      await check('/', 200, 'index.html');
      await check('/sw.js', 200, 'sw.js', 'no-cache');
      for (const prefix of ['assets/', 'content/', 'media/']) {
        const file = entries.find(entry => entry.path.startsWith(prefix))!.path;
        await check('/' + file, 200, file, 'public, max-age=31536000, immutable');
      }
      for (const { prefix } of games) {
        const response = await server.fetch(prefix.slice(0, -1) + '?a=1&b=2', { redirect: 'manual' });
        assert.equal(response.status, 308);
        const location = new URL(response.headers.get('location')!, 'http://localhost');
        assert.equal(location.pathname + location.search, prefix + '?a=1&b=2');
        console.log(partition.name, 308, location.pathname + location.search);
      }
    } else {
      const file = entries.find(entry => entry.path.endsWith('/index.html'))!.path;
      await check('/' + file.slice(0, -'index.html'.length), 200, file);
    }
  } finally {
    await server.close();
  }
}
