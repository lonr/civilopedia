import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import { loadDatasets } from '../../tools/data/load.ts';
import { assertInlineIcons } from '../../tools/data/inline-icons.ts';
import type { Article } from '../../src/app/model.ts';

test('V, VI and VII resolve every localized inline token to native artwork', async () => {
  const datasets = await loadDatasets('all');
  assert.deepEqual(new Set(datasets.map(dataset => dataset.game)), new Set(['5', '6', '7']));
  let tokens = 0;
  for (const dataset of datasets) for (const [index, articles] of dataset.articles.entries()) {
    for (const article of articles.values()) {
      assertInlineIcons(article, `${dataset.game}/${dataset.profile.id}/${dataset.catalogs[index].locale}/${article.path}`);
      for (const match of JSON.stringify({ ...article, icons: {} }).matchAll(/\[(ICON_[\w]+|icon:[\w]+)\]/gi)) {
        const icon = article.icons[match[1].toUpperCase()];
        assert.ok(icon.src.startsWith(`/media/${dataset.game}/`));
        if (icon.cell) {
          assert.ok(icon.x! >= 0 && icon.y! >= 0);
          assert.ok(icon.x! + icon.cell <= icon.width! && icon.y! + icon.cell <= icon.height!);
        }
        tokens++;
      }
    }
  }
  assert.ok(tokens > 200000);
  for (const [profile, path, token, cell, x, y] of [
    ['rise-and-fall', 'buildings/building-gov-science', 'ICON_GOVERNOR', 64, 192, 256],
    ['gathering-storm', 'buildings/building-gov-citystates', 'ICON_FAVOR', 64, 512, 256],
    ['gathering-storm', 'governments/government-autocracy', 'ICON_TURN', 64, 384, 0],
  ] as const) {
    const dataset = datasets.find(dataset => dataset.game === '6' && dataset.profile.id === profile)!;
    const locale = dataset.catalogs.findIndex(catalog => catalog.locale === 'en-US');
    const article = dataset.articles[locale].get(path)!;
    const icon = article.icons[token];
    assert.ok(icon, `${profile}/${path}: ${token}`);
    const art=JSON.parse(readFileSync(`data/civ6/profiles/${profile}/artwork.json`,'utf8'));
    const cellArt=art.icons['ICON_FONT_'+token.slice(5)]?.small ?? art.icons[token]?.small;
    assert.ok(icon.src.includes(cellArt.src.split('/')[1].split('.')[0]));
    assert.deepEqual([icon.cell, icon.x, icon.y], [cell, x, y]);
  }
});

test('missing artwork fails validation with an actionable article and token', () => {
  const article = { chapters: [{ paragraphs: ['Gain [ICON_Gold].'] }], icons: {} } as Article;
  assert.throws(() => assertInlineIcons(article, '6/test/en-US/example'), /Missing inline artwork: 6\/test\/en-US\/example: ICON_Gold/);
});
