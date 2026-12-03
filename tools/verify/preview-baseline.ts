// Replay the combined preview capture against the same release's partitioned origin.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sha256 } from '../deploy/partitions.ts';

const [origin, capture] = process.argv.slice(2);
assert.ok(origin && capture, 'Usage: node tools/verify/preview-baseline.ts <origin> <baseline.jsonl>');
const baseline = readFileSync(capture, 'utf8').trim().split('\n');
for (const line of baseline) {
  const expected = JSON.parse(line);
  const url = new URL(expected.path, origin);
  const response = await fetch(url, { redirect: 'manual' });
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, expected.status, expected.path);
  assert.equal(sha256(bytes), expected.sha256, expected.path);
  const immutable = /^\/(assets|content|media)\//.test(url.pathname);
  for (const name of ['Location', 'Content-Type', 'Cache-Control', 'X-Content-Type-Options']) {
    const value = name === 'Cache-Control' && immutable ? 'public, max-age=31536000, immutable' : expected.headers[name];
    if (value !== undefined) assert.equal(response.headers.get(name), value, expected.path + ' ' + name);
  }
  if (response.status !== 308) {
    assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin', expected.path);
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff', expected.path);
  }
  if (response.ok && url.pathname.startsWith('/civilization/')) {
    const html = bytes.toString();
    const canonical = 'https://civilopedia.app' + url.pathname;
    assert.ok(html.includes('rel="canonical" href="' + canonical + '"'), expected.path);
    const languages = [...html.matchAll(/rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)];
    assert.ok(languages.length > 1, expected.path);
    for (const [, language, href] of languages) assert.equal(href, canonical.replace('/en-US/', '/' + language + '/'));
  }
  if (url.pathname === '/manifest.webmanifest') {
    const { id, scope, start_url } = JSON.parse(bytes.toString());
    assert.deepEqual({ id, scope, start_url }, { id: '/', scope: '/', start_url: '/?source=pwa' });
  }
  console.log(response.status, expected.path, expected.sha256);
}
console.log('Matched', baseline.length, 'baseline responses at', origin);
