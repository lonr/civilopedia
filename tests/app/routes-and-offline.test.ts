import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { href, parseRoute, catalogVariantPath, variantPath, type Pack, type Article, type Library } from '../../src/app/model.ts';
import { installPack, installPacks, downloadRoutes, installedPacks, removePack } from '../../src/offline/packs.ts';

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
test('catalog variants resolve shared, moved and legacy paths and omit unavailable profiles', () => {
  const path = 'units/general';
  const item = { path, variants: { standard: true, 'rise-and-fall': 'people/general', 'gathering-storm': path } } as const;
  assert.equal(catalogVariantPath(item, 'standard'), path);
  assert.equal(catalogVariantPath(item, 'rise-and-fall'), 'people/general');
  assert.equal(catalogVariantPath(item, 'gathering-storm'), path);
  assert.equal(catalogVariantPath(item, 'unknown'), undefined);
  assert.equal(catalogVariantPath(item, 'toString'), undefined);
});
function storage() {
  const stores = new Map<string, Map<string, Response>>();
  const normalize = (key: string | Request) => new URL(typeof key === 'string' ? key : key.url, 'https://test').pathname;
  return { stores, api: { open: async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return { put: async (key: string | Request, response: Response) => { store.set(normalize(key), response.clone()); }, match: async (key: string | Request) => store.get(normalize(key))?.clone(), keys: async () => [...store.keys()].map(path => new Request('https://test' + path)), delete: async (key: string | Request) => store.delete(normalize(key)) };
  }, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) } as unknown as CacheStorage };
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
  await assert.rejects(installPack({ ...pack, version: 'replacement' }, { ...options, request: async () => new Response('corrupt') }), /checksum/);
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

const ages = ['antiquity', 'exploration', 'modern'];
const agePacks = ages.map(age => ({ ...pack, id: `7/${age}/en-US`, title: age, assets: [{ ...asset, url: `/content/test/${age}.json` }] }));
test('VII downloads always include all three Ages in the selected language; other games retain their ruleset', () => {
  const library = { games: ['5', '6', '7'].map(id => ({ id, profiles: [...ages, 'standard'].map(id => ({ id, locales: [{ id: 'en-US' }, { id: 'zh-Hans-CN' }] })) })) } as Library;
  for (const age of ages) {
    const route = { game: '7', profile: age, locale: 'zh-Hans-CN', section: '', id: '' } as const;
    assert.deepEqual(downloadRoutes(library, route).map(row => [row.profile, row.locale]), ages.map(age => [age, route.locale]));
  }
  for (const game of ['5', '6'] as const) {
    const route = { game, profile: 'standard', locale: 'en-US', section: '', id: '' };
    assert.deepEqual(downloadRoutes(library, route), [route]);
  }
  library.games[2].profiles = library.games[2].profiles.filter(profile => profile.id !== 'modern');
  assert.throws(() => downloadRoutes(library, { game: '7', profile: 'antiquity', locale: 'en-US', section: '', id: '' }), /complete download is unavailable/);
});
test('all Ages are staged before publication, with combined progress and reuse of saved Ages', async () => {
  const { api } = storage();
  const options = { storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => new Response(bytes) };
  await installPack(agePacks[0], options);
  const original = (await installedPacks(api))[0];
  let requests = 0;
  const progress: number[] = [];
  await installPacks(agePacks, { ...options, request: async () => {
    requests++;
    assert.equal((await installedPacks(api)).length, 1, 'No partial group is published while downloading');
    return new Response(bytes);
  }, progress: (done, total) => { assert.equal(total, bytes.length * 3); progress.push(done); } });
  assert.equal(requests, 2);
  assert.deepEqual((await installedPacks(api)).map(row => row.id), agePacks.map(row => row.id));
  assert.equal((await installedPacks(api))[0].cache, original.cache);
  assert.equal(progress.at(-1), bytes.length * 3);
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
});
const sharedAgePacks = agePacks.map(age => ({ ...age, assets: [asset] }));
test('a transaction downloads a shared asset once and gives each Age its own copy', async () => {
  const { api, stores } = storage();
  let requests = 0;
  const records = await installPacks(sharedAgePacks, {
    storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => {
      requests++;
      return new Response(bytes, { headers: { 'Content-Type': 'application/json' } });
    },
  });
  assert.equal(requests, 1);
  await removePack(records[0].id, api);
  assert.equal(stores.has(records[0].cache), false);
  for (const record of records.slice(1)) {
    const response = await (await api.open(record.cache)).match(asset.url);
    assert.equal(response?.headers.get('Content-Type'), 'application/json');
    assert.equal(await response?.text(), bytes.toString());
  }
});
test('shared URLs with a different expected hash or size are checked independently', async () => {
  for (const mismatch of [{ sha256: '0'.repeat(64) }, { bytes: asset.bytes + 1 }]) {
    const { api, stores } = storage();
    const different = { ...sharedAgePacks[1], assets: [{ ...asset, ...mismatch }] };
    let requests = 0;
    await assert.rejects(installPacks([sharedAgePacks[0], different], {
      storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => {
        requests++;
        return new Response(bytes);
      },
    }), /checksum/);
    assert.equal(requests, 2);
    assert.deepEqual(await installedPacks(api), []);
    assert.equal([...stores.keys()].filter(name => name.startsWith('civilopedia-edition-')).length, 0);
  }
});
test('a manifest cannot alias a staged cache key through a dot segment', async () => {
  const { api } = storage();
  const alias = { ...asset, url: '/content/./test/units.json' };
  await assert.rejects(installPack({ ...pack, assets: [asset, alias] }, {
    storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => new Response(bytes),
  }), /Invalid edition asset/);
});
test('cancelling after a reused asset is copied discards every staged Age', async () => {
  const { api, stores } = storage(), abort = new AbortController();
  let requests = 0;
  await assert.rejects(installPacks(sharedAgePacks, {
    storage: api, signal: abort.signal, request: async () => { requests++; return new Response(bytes); },
    progress: done => { if (done === 2 * bytes.length) abort.abort(); },
  }), { name: 'AbortError' });
  assert.equal(requests, 1);
  assert.deepEqual(await installedPacks(api), []);
  assert.equal([...stores.keys()].filter(name => name.startsWith('civilopedia-edition-')).length, 0);
});
test('failure in the final Age discards staged updates and preserves every old Age', async () => {
  const { api, stores } = storage();
  const options = { storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => new Response(bytes) };
  await installPacks(agePacks, options);
  const original = await installedPacks(api);
  await assert.rejects(installPacks(agePacks.map(pack => ({ ...pack, version: 'new' })), { ...options, request: async url => new Response(String(url).includes('modern') ? 'corrupt' : bytes) }), /checksum/);
  assert.deepEqual(await installedPacks(api), original);
  assert.equal([...stores.keys()].filter(name => name.startsWith('civilopedia-edition-')).length, 3);
});
test('cancelling a later Age cleans up earlier staged Ages without committing any', async () => {
  const { api, stores } = storage(), abort = new AbortController();
  await assert.rejects(installPacks(agePacks, { storage: api, signal: abort.signal, progress: () => {}, request: async url => {
    if (String(url).includes('exploration')) abort.abort();
    return new Response(bytes);
  } }));
  assert.deepEqual(await installedPacks(api), []);
  assert.equal([...stores.keys()].filter(name => name.startsWith('civilopedia-edition-')).length, 0);
});
test('persistent registry publication failure preserves all previous Ages and deletes staged caches', async () => {
  const { api, stores } = storage();
  const options = { storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => new Response(bytes) };
  await installPacks(agePacks, options);
  const original = await installedPacks(api);
  const registry = await api.open('civilopedia-editions-v2');
  let writes = 0;
  const faultyStorage = { open: async (name: string) => name === 'civilopedia-editions-v2' ? {
    ...registry, put: async () => {
      writes++;
      throw new Error('Quota exceeded');
    },
  } : api.open(name), keys: api.keys.bind(api), delete: api.delete.bind(api) } as CacheStorage;
  await assert.rejects(installPacks(agePacks.map(pack => ({ ...pack, version: 'new' })), { ...options, storage: faultyStorage }), /Quota exceeded/);
  assert.equal(writes, 1);
  assert.deepEqual(await installedPacks(api), original);
  assert.equal([...stores.keys()].filter(name => name.startsWith('civilopedia-edition-')).length, 3);
});

test('first publication preserves legacy saves and removal does not restore a legacy record', async () => {
  const { api } = storage();
  const options = { storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => new Response(bytes) };
  const existing = await installPack(agePacks[0], options);
  const legacy = await api.open('civilopedia-editions-v1');
  await legacy.put('/__edition__/' + existing.id, Response.json(existing));
  await api.delete('civilopedia-editions-v2');
  assert.deepEqual(await installedPacks(api), [existing]);
  await installPack(agePacks[1], options);
  assert.deepEqual((await installedPacks(api)).map(record => record.id), [existing.id, agePacks[1].id]);
  await removePack(existing.id, api);
  assert.deepEqual((await installedPacks(api)).map(record => record.id), [agePacks[1].id]);
});

test('concurrent downloads both survive registry publication', async () => {
  const { api } = storage();
  const options = { storage: api, signal: new AbortController().signal, progress: () => {}, request: async () => new Response(bytes) };
  await Promise.all(agePacks.map(pack => installPack(pack, options)));
  assert.deepEqual((await installedPacks(api)).map(record => record.id).sort(), agePacks.map(pack => pack.id).sort());
});
