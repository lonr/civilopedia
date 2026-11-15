import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { targetPaths } from '../build/target.ts';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const combined = read('artifacts/solid/build-report.json');
assert.equal(combined.target, 'all');
assert.equal(read('dist/client/library.json').version, combined.version);
const combinedPacks = read('generated/packs.json');
const reports = ['5', '6', '7'].map(game => read(`${targetPaths(game).reports}/build-report.json`));
const union = new Set<string>(['/', '/offline/']);
for (const report of reports) {
  assert.equal(report.target, Object.keys(report.inventories)[0].split('/')[0]);
  const paths = targetPaths(report.target);
  assert.equal(read(`${paths.client}/library.json`).version, report.version);
  for (const pack of read(`${paths.generated}/packs.json`)) {
    const complete = combinedPacks.find((candidate: { id: string }) => candidate.id === pack.id);
    assert.ok(complete, pack.id);
    assert.deepEqual({ ...pack, version: combined.version, assets: pack.assets.map((asset: { url: string }) => ({ ...asset, url: asset.url.replace(`/content/${report.version}/`, `/content/${combined.version}/`) })) }, complete, `Offline content changed in ${pack.id}`);
  }
  for (const route of read(`${paths.generated}/routes.json`)) union.add(route);
  for (const [profile, count] of Object.entries(report.inventories)) assert.equal(count, combined.inventories[profile]);
}
assert.deepEqual(Object.assign({}, ...reports.map(report => report.inventories)), combined.inventories);
assert.deepEqual([...union].sort(), read('generated/routes.json').sort());
assert.equal(reports.reduce((n, report) => n + report.offlinePacks, 0), combined.offlinePacks);
const comparison = { combined, games: reports, preservedRoutes: union.size, preservedOfflineEditions: combined.offlinePacks };
writeFileSync('artifacts/solid/target-comparison.json', JSON.stringify(comparison, null, 2) + '\n');
console.log(`Verified split/combined parity: ${union.size} routes, ${combined.offlinePacks} offline editions, every profile/Age inventory preserved.`);
