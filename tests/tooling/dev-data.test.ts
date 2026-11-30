import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { ViteDevServer } from 'vite';
import { dataPlugin } from '../../tools/dev/data-plugin.ts';
import { paths } from '../../tools/build/target.ts';

test('dev data publishes complete generations, queues edits and recovers from failures', async () => {
  const root = mkdtempSync(join(tmpdir(), 'civilopedia-watch-'));
  const watcher = Object.assign(new EventEmitter(), { add() {} });
  const messages: any[] = [], errors: string[] = [];
  let middleware: any, invalidations = 0;
  const plugin = dataPlugin();
  const read = () => readFileSync(join(root, paths.public, 'library.json'), 'utf8');
  const until = async (check: () => boolean) => {
    const deadline = Date.now() + 5000;
    while (!check()) { assert.ok(Date.now() < deadline, 'Watcher timed out'); await delay(20); }
  };
  const change = (value: string) => {
    writeFileSync(join(root, 'data/input'), value);
    watcher.emit('change', join(root, 'data/input'));
  };
  try {
    mkdirSync(join(root, 'tools/build'), { recursive: true });
    mkdirSync(join(root, 'data'));
    mkdirSync(join(root, paths.public), { recursive: true });
    writeFileSync(join(root, paths.public, 'library.json'), 'original');
    writeFileSync(join(root, paths.public, 'catalog.json'), 'original');
    // Use a real child process to test staging, process failures and queued saves.
    writeFileSync(join(root, 'tools/build/prepare.ts'), `
      import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
      import { setTimeout } from 'node:timers/promises';
      const value = readFileSync('data/input', 'utf8');
      writeFileSync('started', value);
      await setTimeout(150);
      const staging = ${JSON.stringify(paths.generated)} + '/.next';
      mkdirSync(staging, { recursive: true });
      writeFileSync(staging + '/catalog.json', value);
      writeFileSync(staging + '/library.json', value);
      if (value === 'invalid') process.exit(1);
      if (value === 'missing-staging') rmSync(staging, { recursive: true });
    `);
    const configure = plugin.configureServer as (server: ViteDevServer) => void;
    configure({
      config: { root, logger: { info() {}, error(message: string) { errors.push(message); } } },
      watcher, middlewares: { use(handler: any) { middleware = handler; } },
      environments: { client: { moduleGraph: { invalidateAll() { invalidations++; } }, hot: { send(message: any) { messages.push(message); } } } },
    } as unknown as ViteDevServer);
    change('first');
    await until(() => { try { return readFileSync(join(root, 'started'), 'utf8') === 'first'; } catch { return false; } });
    let released = false;
    middleware({}, {}, () => { released = true; });
    change('second');
    assert.equal(read(), 'original', 'In-flight preparation must preserve the current generation');
    assert.equal(released, false);
    await until(() => read() === 'second' && released);
    assert.equal(readFileSync(join(root, paths.public, 'catalog.json'), 'utf8'), 'second');
    assert.equal(invalidations, 2);
    assert.equal(messages.filter(message => message.type === 'full-reload').length, 2);
    change('invalid');
    await until(() => errors.length === 1);
    assert.equal(read(), 'second');
    assert.equal(readFileSync(join(root, paths.public, 'catalog.json'), 'utf8'), 'second');
    assert.equal(messages.at(-1).type, 'error');
    change('missing-staging');
    await until(() => errors.length === 2);
    assert.match(errors[1], /ENOENT:.*rename.*\.next/);
    assert.equal(read(), 'second', 'Failed promotion must restore the previous generation');
    assert.equal(readFileSync(join(root, paths.public, 'catalog.json'), 'utf8'), 'second');
    assert.equal(messages.at(-1).type, 'error');
    assert.equal(invalidations, 2);
    assert.equal(messages.filter(message => message.type === 'full-reload').length, 2);
    change('recovered');
    await until(() => read() === 'recovered');
    assert.equal(readFileSync(join(root, paths.public, 'catalog.json'), 'utf8'), 'recovered');
    assert.equal(invalidations, 3);
  } finally {
    const close = plugin.closeServer as () => Promise<void>;
    await close();
    rmSync(root, { recursive: true, force: true });
  }
});
