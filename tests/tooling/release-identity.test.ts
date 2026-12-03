import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readReleaseIcons, releaseVersion, renderServiceWorker } from '../../tools/build/release.ts';

test('an icon-only edit changes the release and installed shell cache identity', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'civilopedia-icons-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  cpSync('public/images/icons', directory, { recursive: true });
  const settings = { target: 'all', site: null, noindex: true } as const;
  const version = () => releaseVersion([], [], readReleaseIcons(directory), settings);
  const original = version();
  assert.equal(version(), original);

  const icon = readReleaseIcons(directory)[0];
  writeFileSync(join(directory, 'icon-192.png'), Buffer.concat([icon.bytes, Buffer.from('changed')]));
  const changed = version();
  assert.notEqual(changed, original);
  assert.equal(version(), changed);
  const opened: string[] = [];
  for (const release of [original, changed]) {
    let install: Promise<void> | undefined;
    runInNewContext(renderServiceWorker(release, { [icon.url]: 'expected-integrity' }), {
      Request: class {
        constructor(url: string, options: RequestInit) {
          assert.equal(url, icon.url);
          assert.equal(options.cache, 'reload');
          assert.equal(options.integrity, 'expected-integrity');
        }
      },
      caches: {
        has: async () => false,
        open: async (name: string) => {
          opened.push(name);
          return { addAll: async (requests: unknown[]) => assert.equal(requests.length, 1) };
        },
      },
      self: {
        navigator: {},
        addEventListener(name: string, listener: (event: { waitUntil(operation: Promise<void>): void }) => void) {
          if (name === 'install') listener({ waitUntil: operation => { install = operation; } });
        },
        skipWaiting: async () => {},
      },
    });
    assert.ok(install);
    await install;
  }
  assert.deepEqual(opened, [`civilopedia-shell-${original}`, `civilopedia-shell-${changed}`]);
});
