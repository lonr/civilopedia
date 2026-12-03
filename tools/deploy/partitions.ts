import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';

export const host = 'civilopedia.app';
export const partitions = [
  { id: 'core', name: 'civilopedia', prefix: '/' },
  ...['5', '6', '7'].map(game => ({ id: 'civ' + game, name: 'civilopedia-civ' + game, prefix: '/civilization/' + game + '/' })),
];
export const games = partitions.slice(1);
export function owner(pathname: string) {
  return games.find(game => pathname.startsWith(game.prefix)) ?? partitions[0];
}
export const redirects = games.map(({ prefix }) => prefix.slice(0, -1) + ' ' + prefix + ' 308\n').join('');
export const replicated = ['_headers', '404.html'];
export function routesFor(partition: typeof partitions[number]) {
  return partition.id === 'core' ? [{ pattern: host, custom_domain: true }] : [{ pattern: host + partition.prefix + '*', zone_name: host }];
}
export function configFor(worker: typeof partitions[number]) {
  const template = JSON.parse(readFileSync(new URL('./wrangler-template.json', import.meta.url), 'utf8'));
  return { ...template, name: worker.name, routes: routesFor(worker), assets: { directory: './assets', not_found_handling: '404-page' } };
}
export function sha256(bytes: string | Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}
export type Entry = { path: string; bytes: number; sha256: string };
export function comparePaths(a: Entry, b: Entry) {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}
export function scan(root: string): Entry[] {
  assert.ok(lstatSync(root).isDirectory(), root);
  const entries: Entry[] = [];
  function walk(dir: string) {
    for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = posix.join(dir, item.name);
      if (item.isDirectory()) walk(path);
      else {
        assert.ok(item.isFile(), 'Unexpected non-regular file: ' + path);
        const bytes = readFileSync(join(root, path));
        entries.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
      }
    }
  }
  walk('');
  return entries.sort(comparePaths);
}
export function distribution(entries: Entry[]) {
  assert.ok(!entries.some(entry => entry.path === '_redirects'), 'Conflicting redirect control');
  for (const path of replicated) assert.ok(entries.some(entry => entry.path === path), 'Missing ' + path);
  const groups = Object.fromEntries(partitions.map(({ id }) => [id, [] as Entry[]]));
  for (const entry of entries) {
    if (replicated.includes(entry.path)) {
      for (const group of Object.values(groups)) group.push(entry);
    } else groups[owner('/' + entry.path).id].push(entry);
  }
  groups.core.push({ path: '_redirects', bytes: Buffer.byteLength(redirects), sha256: sha256(redirects) });
  groups.core.sort(comparePaths);
  return groups;
}
export function capacity(entries: Entry[], limit: number) {
  assert.ok([20000, 100000].includes(limit), 'Unsupported Worker file limit');
  assert.ok(entries.length <= limit, 'Worker file limit exceeded: ' + entries.length);
  const largestFileBytes = entries.reduce((max, file) => Math.max(max, file.bytes), 0);
  assert.ok(largestFileBytes <= 25 * 1024 * 1024, 'Worker file exceeds 25 MiB');
  if (entries.length > limit * 0.9) console.warn('Worker exceeds 90% of file budget');
  return { files: entries.length, bytes: entries.reduce((sum, file) => sum + file.bytes, 0), largestFileBytes, limit, remainingFiles: limit - entries.length };
}
export function verifyTree(root: string, expected: Entry[]) {
  const actual = scan(root);
  for (const [index, entry] of actual.entries()) assert.deepEqual(entry, expected[index], 'Unexpected artifact entry: ' + join(root, entry.path));
  assert.equal(actual.length, expected.length, 'Incomplete artifact: ' + root);
}
