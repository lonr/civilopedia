import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {loadGameData, profileFile, readJSON, type Artwork} from '../../src/lib/game-data.ts';
import { loadDatasets } from '../../tools/data/load.ts';

test('VII uses native font artwork for inline tokens and sidebar costs in every Age and locale', async () => {
  const report = JSON.parse(readFileSync('tools/data/civ7/manifests/inline-icons.json', 'utf8'));
  const input=loadGameData('7');
  const art=readJSON<Artwork>(profileFile(input,'antiquity','artwork.json'));
  const file=input.files.get(art.icons.YIELD_GOLD.small.src)!;
  const bytes=readFileSync(input.directory+'/'+file.path);
  assert.equal(bytes.length,file.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);
  assert.equal(report.icons.YIELD_GOLD.reference, 'blp:fi_Yield_Gold_64');
  assert.equal(report.icons.YIELD_PRODUCTION.reference, 'blp:fi_Yield_Production_64');
  assert.equal(report.icons.DIPLOMACY.aliasOf, 'YIELD_DIPLOMACY');
  const datasets = await loadDatasets('7');
  assert.equal(datasets.length, 3);
  let count = 0;
  for (const dataset of datasets) for (const articles of dataset.articles) {
    for (const article of articles.values()) {
      for (const match of JSON.stringify({ ...article, icons: {} }).matchAll(/\[(icon:[\w]+|ICON_[\w]+)\]/gi)) {
        const icon = article.icons[match[1].toUpperCase()];
        assert.ok(icon, `${dataset.profile.id}/${article.path}: ${match[1]}`);
        assert.ok(icon.src.startsWith('/media/7/' + file.sha256));
        assert.equal(icon.cell, 64);
        assert.ok(icon.x! + icon.cell <= icon.width! && icon.y! + icon.cell <= icon.height!);
        count++;
      }
    }
    const warrior = articles.get('units/unit-warrior');
    if (warrior) {
      const costs = warrior.facts.flatMap(box => box.rows).filter(row => /\[icon:YIELD_/.test(row.text));
      assert.ok(costs.length >= 2, 'Production and gold costs both have artwork');
      assert.ok(costs.every(row => row.value === undefined && !row.images?.length), 'Costs render as one inline phrase');
      const icons = costs.map(row => warrior.icons[row.text.match(/\[(icon:YIELD_\w+)\]/)![1].toUpperCase()]);
      assert.ok(icons.every(icon => icon.cell === 64));
      assert.ok(new Set(icons.map(icon => `${icon.x},${icon.y}`)).size >= 2);
    }
    const hawelt = articles.get('improvements/improvement-hawelt')!;
    const cost = hawelt.facts.flatMap(box => box.rows).find(row => row.text.includes('[icon:YIELD_PRODUCTION]'))!;
    assert.ok(cost, 'Hawelt has a production cost in every Age and locale');
    assert.match(cost.text, /^.+ \[icon:YIELD_PRODUCTION\] 40$/);
    assert.equal(cost.value, undefined);
    assert.equal(cost.images, undefined, 'The hammer replaces the yield name at its inline position');
  }
  assert.ok(count > 50000, 'Check localized content coverage, including translated token aliases');
});
