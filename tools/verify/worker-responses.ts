// Probe each artifact directly in the locked local Workers runtime.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { checkConfig } from '../deploy/output.ts';
import { editionStartHref, type Library } from '../../src/app/model.ts';
import { libraryPath } from '../../src/app/page-data.ts';
import { games, partitions, sha256 } from '../deploy/partitions.ts';

const [directory] = process.argv.slice(2);
assert.ok(directory, 'Pass the packaged release directory');
const release = resolve(directory);
const manifest = JSON.parse(readFileSync(join(release, 'inventory.json'), 'utf8'));
const library: Library = JSON.parse(readFileSync(join(release, 'core', 'assets', 'library.json'), 'utf8'));
for (const partition of partitions) {
  const dir = join(release, partition.id);
  const { name, compatibilityDate, compatibilityFlags, assets } = checkConfig(dir, partition);
  // Miniflare needs a module even in assets-only mode. Fail the probe if
  // the static asset router ever delegates to it. This never ships.
  const server = new Miniflare({ logRequests: false, workers: [{ config: { name, compatibilityDate, compatibilityFlags,
    manifest: { modulesRoot: dir, mainModule: 'unexpected.js', modules: {
      'unexpected.js': { type: 'esm', contents: 'export default {fetch(){throw Error("Unexpected Worker fallback")}}' },
    } },
    assets: { ...assets, directory: join(dir, 'assets'), hasUserWorker: false } } }] });
  try {
    const origin = await server.ready;
    // Use the HTTP entry point to include the runtime’s static asset router.
    async function check(path: string, status: number, file: string, cache?: string, robots?: string) {
      const response = await fetch(new URL(path, origin), { redirect: 'manual' });
      assert.equal(response.status, status, path);
      console.log(partition.name, status, path, Object.fromEntries(response.headers));
      assert.equal(sha256(Buffer.from(await response.arrayBuffer())), sha256(readFileSync(join(dir, 'assets', file))), path);
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff', path);
      assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin', path);
      if (cache) assert.equal(response.headers.get('Cache-Control'), cache, path);
      if (robots) assert.equal(response.headers.get('X-Robots-Tag'), robots, path);
    }
    async function checkRedirect(path: string, target: string) {
      const response = await fetch(new URL(path, origin), { redirect: 'manual' });
      assert.equal(response.status, 308, path);
      const location = new URL(response.headers.get('location')!, 'http://localhost');
      assert.equal(location.pathname + location.search, target, path);
      console.log(partition.name, 308, path, '->', location.pathname + location.search);
    }
    await check(partition.prefix + 'missing/', 404, '404.html');
    const entries: { path: string }[] = manifest.workers.find((w: { id: string }) => w.id === partition.id).entries;
    if (partition.id === 'core') {
      await check('/', 200, 'index.html');
      await check('/fr-FR/', 200, 'fr-FR/index.html');
      await check('/sw.js', 200, 'sw.js', 'no-cache');
      await check('/social-preview.png', 200, 'social-preview.png', 'public, max-age=86400');
      await check('/library.json', 200, 'library.json', undefined, 'noindex');
      for (const game of library.games) {
        const path = libraryPath(library, game.id);
        await check(path, 200, path.slice(1), 'no-cache', 'noindex');
      }
      await check('/third-party-notices.txt', 200, 'third-party-notices.txt', undefined, 'noindex');
      await checkRedirect('/en-US/?a=1', '/?a=1');
      await checkRedirect('/civilization/?a=1', '/?a=1');
      for (const prefix of ['assets/', 'content/', 'media/']) {
        const file = entries.find(entry => entry.path.startsWith(prefix))!.path;
        await check('/' + file, 200, file, 'public, max-age=31536000, immutable', prefix === 'content/' ? 'noindex' : undefined);
      }
      for (const { prefix } of games) {
        const game = library.games.find(row => row.id === prefix.split('/')[2])!;
        const primary = game.profiles[0];
        const expected = editionStartHref({ game: game.id, profile: primary.id, locale: 'en-US', section: '', id: '' }, primary);
        await checkRedirect(prefix.slice(0, -1) + '?a=1&b=2', expected + '?a=1&b=2');
      }
    } else {
      const game = library.games.find(row => 'civ' + row.id === partition.id)!;
      const primary = game.profiles[0];
      const expected = editionStartHref({ game: game.id, profile: primary.id, locale: 'en-US', section: '', id: '' }, primary);
      const frExpected = editionStartHref({ game: game.id, profile: primary.id, locale: 'fr-FR', section: '', id: '' }, primary);
      await checkRedirect(partition.prefix + '?a=1', expected + '?a=1');
      await checkRedirect(`/civilization/${game.id}/${primary.id}/?a=1`, expected + '?a=1');
      await checkRedirect(`/civilization/${game.id}/${primary.id}/fr-FR/?a=1`, frExpected + '?a=1');
      const file = entries.find(entry => entry.path.endsWith('/index.html'))!.path;
      await check('/' + file.slice(0, -'index.html'.length), 200, file);
    }
  } finally {
    await server.dispose();
  }
}
