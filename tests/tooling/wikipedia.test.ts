import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refreshChineseTitles, refreshWikipedia } from '../../tools/data/refresh-wikipedia.ts';

test('refreshes reviewed mappings in batches of 50 and replaces localized titles', async () => {
  const entries = Object.fromEntries(Array.from({ length: 51 }, (_, index) => [
    `Q${index + 1}`, { identities: { '7': [`wonders/example-${index}`] }, titles: { en: 'Old title', fr: 'Missing title' } },
  ]));
  const batches: string[][] = [];
  const result = await refreshWikipedia(entries, async input => {
    const query = new URL(String(input)).searchParams;
    const ids = query.get('ids')!.split('|');
    batches.push(ids);
    assert.equal(query.get('action'), 'wbgetentities');
    assert.equal(query.get('props'), 'sitelinks');
    assert.ok(query.get('sitefilter')!.split('|').includes('zhwiki'));
    const sitelinks = { enwiki: { title: 'English title' }, dewiki: { title: 'German title' }, commonswiki: { title: 'Commons page' } };
    return Response.json({ entities: Object.fromEntries(ids.map(id => [id, { id, sitelinks }])) });
  });
  assert.deepEqual(batches.map(batch => batch.length), [50, 1]);
  assert.deepEqual(batches.flat(), Object.keys(entries));
  assert.deepEqual(result.Q51, {
    identities: entries.Q51.identities, titles: { en: 'English title', de: 'German title' },
  });
  assert.equal(entries.Q51.titles.en, 'Old title');
});

test('requires review when a mapped Wikidata item is missing or has no English sitelink', async () => {
  const entries = { Q42: { identities: { '5': ['Leaders/LEADER_EXAMPLE'] } } };
  await assert.rejects(refreshWikipedia(entries, async () =>
    Response.json({ entities: { Q42: { id: 'Q42', missing: true } } })), /Q42 is missing or redirected/);
  await assert.rejects(refreshWikipedia(entries, async () =>
    Response.json({ entities: { Q42: { id: 'Q42', sitelinks: { dewiki: { title: 'German title' } } } } })), /Q42 has no English Wikipedia sitelink/);
});

test('fetches both Chinese title variants in a batch and preserves the sitelink title', async () => {
  const entries = {
    Q243: { identities: { '7': ['wonders/wonder-eiffel-tower'] }, titles: { zh: '艾菲爾鐵塔' } },
    Q435: { identities: { '7': ['wonders/wonder-great-library'] }, titles: { zh: '亚历山大图书馆' } },
  };
  let requests = 0;
  const result = await refreshChineseTitles(entries, async input => {
    requests++;
    const url = new URL(String(input));
    assert.equal(url.hostname, 'zh.wikipedia.org');
    assert.equal(url.searchParams.get('inprop'), 'varianttitles');
    assert.equal(url.searchParams.get('titles'), '艾菲爾鐵塔|亚历山大图书馆');
    return Response.json({ query: { pages: [
      { title: '艾菲爾鐵塔', varianttitles: { 'zh-cn': '埃菲尔铁塔', 'zh-hk': '艾菲爾鐵塔' } },
      { title: '亞歷山大圖書館', varianttitles: { 'zh-cn': '亚历山大图书馆', 'zh-hk': '亞歷山大圖書館' } },
    ], redirects: [{ from: '亚历山大图书馆', to: '亞歷山大圖書館' }] } });
  });
  assert.equal(requests, 1);
  assert.deepEqual(result.Q243.titles, { zh: '艾菲爾鐵塔', 'zh-cn': '埃菲尔铁塔', 'zh-hk': '艾菲爾鐵塔' });
  assert.deepEqual(result.Q435.titles, { zh: '亚历山大图书馆', 'zh-cn': '亚历山大图书馆', 'zh-hk': '亞歷山大圖書館' });
});
