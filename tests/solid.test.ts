import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { href, parseRoute, variantPath, type Pack, type Article } from '../src/app/model.ts';
import { installPack, installedPacks, removePack } from '../src/offline/packs.ts';

test('routes retain game, profile, locale, section and article identity', () => {
  for (const game of ['5', '6', '7'] as const) {
    const route = { game, profile: 'standard', locale: 'zh-Hans-CN', section: 'units', id: 'unit-warrior' };
    assert.deepEqual(parseRoute(href(route)), route);
  }
  assert.equal(parseRoute('/civilization/6/standard/en-US/../secret/'), null);
  assert.equal(parseRoute('/en-US/standard/UNITS/UNIT_WARRIOR/'), null);
});
test('profile switches keep exact placement before resolving moved entities', () => {
  const unit = { path: 'units/general', identity: 'Units/GENERAL' } as Article;
  const person = { ...unit, path: 'people/general' };
  const target = new Map([[unit.path, unit], [person.path, person]]);
  assert.equal(variantPath(target, unit), unit.path);
  assert.equal(variantPath(target, person), person.path);
  assert.equal(variantPath(target, { path: 'old/general', identity: unit.identity }), undefined);
  target.delete(unit.path);
  assert.equal(variantPath(target, { path: 'old/general', identity: unit.identity }), person.path);
});
function storage() {
  const stores = new Map<string, Map<string, Response>>();
  const normalize = (key: string | Request) => new URL(typeof key === 'string' ? key : key.url, 'https://test').pathname;
  return { stores, api: { open: async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return { put: async (key: string | Request, response: Response) => { store.set(normalize(key), response.clone()); }, match: async (key: string | Request) => store.get(normalize(key))?.clone(), keys: async () => [...store.keys()].map(path => new Request('https://test' + path)), delete: async (key: string | Request) => store.delete(normalize(key)) };
  }, delete: async (name: string) => stores.delete(name) } as unknown as CacheStorage };
}
const bytes = Buffer.from('{"article":"Warrior"}');
const asset = { url: '/content/test/units.json', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
const pack: Pack = { id: '7/antiquity/en-US', title: 'Antiquity', version: 'test', assets: [asset], bytes: bytes.length };
test('failed replacement retains the installed edition; removal is independent', async () => {
  const { api } = storage();
  const options = { storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => new Response(bytes) };
  await installPack(pack, options);
  await installPack({ ...pack, id: '6/standard/en-US' }, options);
  const original = (await installedPacks(api)).find(row => row.id === pack.id)!;
  await assert.rejects(installPack(pack, { ...options, request: async () => new Response('corrupt') }), /checksum/);
  assert.equal((await installedPacks(api)).find(row => row.id === pack.id)!.cache, original.cache);
  await removePack(pack.id, api);
  assert.deepEqual((await installedPacks(api)).map(row => row.id), ['6/standard/en-US']);
});
test('cancelled download never commits an incomplete edition', async () => {
  const { api, stores } = storage(), abort = new AbortController(); abort.abort();
  await assert.rejects(installPack(pack, { signal: abort.signal, storage: api, progress: () => {} }));
  assert.deepEqual(await installedPacks(api), []);
  assert.equal([...stores.keys()].filter(name => name.startsWith('civilopedia-edition-')).length, 0);
});
