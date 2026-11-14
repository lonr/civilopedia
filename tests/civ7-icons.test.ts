import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadDatasets } from '../tools/game-adapters.ts';

test('VII uses native font artwork for inline tokens and sidebar costs in every Age and locale', async () => {
  const report = JSON.parse(readFileSync('data/civ7-inline-icons.json', 'utf8'));
  const bytes = readFileSync('public' + report.image.path);
  assert.equal(bytes.length, report.image.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), report.image.sha256);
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
        assert.match(icon.src, /\/media\/7\/.*civ7-inline-/);
        assert.equal(icon.cell, 64);
        assert.ok(icon.x! + icon.cell <= icon.width! && icon.y! + icon.cell <= icon.height!);
        count++;
      }
    }
    const warrior = articles.get('units/unit-warrior');
    if (warrior) {
      const costs = warrior.facts.flatMap(box => box.rows).filter(row => row.images?.length);
      assert.ok(costs.length >= 2, 'Production and gold costs both have artwork');
      assert.ok(costs.every(row => row.images!.every(icon => icon.cell === 64)));
      assert.ok(new Set(costs.flatMap(row => row.images!.map(icon => `${icon.x},${icon.y}`))).size >= 2);
    }
  }
  assert.ok(count > 50000, 'Check localized content coverage, including translated token aliases');
});
