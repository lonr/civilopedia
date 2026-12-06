import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { capacity, distribution, scan } from '../../tools/deploy/partitions.ts';
import { fileURLToPath } from 'node:url';

test('release gate rejects invalid manifests, unlisted files and invalid HTML asset references', t => {
  const root = mkdtempSync(join(tmpdir(), 'civilopedia-verify-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function json(path: string, value: unknown) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    const data = JSON.stringify(value);
    writeFileSync(file, data);
    return data;
  }
  const id = '6/standard/en-US';
  const base = '/content/test/' + id;
  const client = 'dist/client';
  const messages = { brand: 'Civilopedia', ruleset: 'Ruleset' };
  const catalog = json(client + base + '/catalog.json', { sections: [], messages });
  const asset = { url: base + '/catalog.json', bytes: Buffer.byteLength(catalog), sha256: createHash('sha256').update(catalog).digest('hex') };
  const pack = { id, version: 'test', title: 'Standard', assets: [asset], bytes: asset.bytes };
  const library = { version: 'test', noindex: false, games: [{ id: '6', profiles: [{ id: 'standard', articles: 0, locales: [{ id: 'en-US' }] }] }], downloads: { [id]: { files: 1, bytes: asset.bytes } } };
  json('generated/public/library.json', library);
  json('generated/routes.json', ['/']);
  json('generated/packs.json', [pack]);
  json('generated/public-files.json', ['/_headers', '/library.json', '/content/test/site-messages.json']);
  const notice = '/third-party-notices.txt';
  json('generated/compiler-files.json', ['/assets/site.css', notice]);
  json('generated/shell-files.json', ['/404.html', '/sw.js']);
  const noticeText = 'Example dependency notice';
  writeFileSync(join(root, 'generated', notice), noticeText);
  json(client + '/library.json', library);
  json(client + '/content/test/site-messages.json', { 'en-US': messages });
  writeFileSync(join(root, client, '_headers'), '/*\n  X-Content-Type-Options: nosniff\n');
  writeFileSync(join(root, client, notice), noticeText);
  const worker = (assets: string[]) => `const RELEASE = 'test';\nconst SHELL_ASSETS = ${JSON.stringify(assets)};\n`;
  writeFileSync(join(root, client, 'sw.js'), worker([notice]));
  writeFileSync(join(root, client, '404.html'), '<h1>Not found</h1>');
  mkdirSync(join(root, client, 'assets', 'directory.css'), { recursive: true });
  writeFileSync(join(root, client, 'assets', 'site.css'), 'body {}');
  function renderPage(asset: string) {
    const page = { library, route: null, catalog: null, article: null, status: 200 };
    writeFileSync(join(root, client, 'index.html'), `<html lang="en-US"><title>Civilopedia</title><link rel="stylesheet" href="${asset}"><h1>Civilopedia</h1><script id="page-data">${JSON.stringify(page)}</script></html>`);
  }
  renderPage('/assets/site.css');
  const manifest = client + base + '/pack.json';
  function verify(failure?: RegExp, artifact?: string) {
    const script = fileURLToPath(new URL('../../tools/verify/build.ts', import.meta.url));
    const result = spawnSync(process.execPath, [script, ...(artifact ? [artifact] : [])], { cwd: root, encoding: 'utf8', env: { ...process.env, BUILD_GAME: 'all', CIVILOPEDIA_DEV: '0', ASSET_FILE_LIMIT: '20000' } });
    if (failure) {
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, failure);
    } else assert.equal(result.status, 0, result.stderr);
  }
  json(manifest, pack);
  verify();
  cpSync(join(root, client), join(root, 'upload'), { recursive: true });
  writeFileSync(join(root, 'upload', '.DS_Store'), '');
  verify(/Unexpected deployed file: .*upload\/\.DS_Store/, 'upload');
  rmSync(join(root, 'upload', '.DS_Store'));
  verify(undefined, 'upload');
  writeFileSync(join(root, client, notice), 'Incomplete notice');
  verify(/Deployed third-party notices differ/);
  writeFileSync(join(root, client, notice), noticeText);
  writeFileSync(join(root, client, 'sw.js'), worker([]));
  verify(/Third-party notices missing from the offline shell/);
  writeFileSync(join(root, client, 'sw.js'), worker([notice]));
  const report = JSON.parse(readFileSync(join(root, 'artifacts/solid/build-report.json'), 'utf8'));
  assert.deepEqual(report.inventories, { '6/standard': 0 });
  renderPage('/assets/missing.css');
  verify(/Missing deployed HTML asset: \/ -> \/assets\/missing\.css/);
  renderPage('/assets/directory.css');
  verify(/Missing deployed HTML asset: \/ -> \/assets\/directory\.css/);
  renderPage('/assets/site.css');
  json(client + '/library.json', { ...library, version: 'different' });
  verify(/Expected values to be strictly deep-equal/);
  json(client + '/library.json', library);
  rmSync(join(root, manifest));
  verify(/ENOENT.*pack\.json/);
  json(manifest, { ...pack, assets: [] });
  verify(/Incorrect deployed manifest/);
  json(manifest, pack);
  const translations = client + base + '/translations.json';
  json(translations, {});
  verify(/Unexpected deployed file: .*translations\.json/);
  rmSync(join(root, translations));

  const duplicatePack = { ...pack, assets: [asset, asset], bytes: 2 * asset.bytes };
  const duplicateLibrary = { ...library, downloads: { [id]: { files: 2, bytes: duplicatePack.bytes } } };
  json('generated/packs.json', [duplicatePack]);
  json(manifest, duplicatePack);
  json('generated/public/library.json', duplicateLibrary);
  json(client + '/library.json', duplicateLibrary);
  verify(/Duplicate asset URL in offline pack: 6\/standard\/en-US/);

  // The logical verifier must accept a complete combined tree over one Worker’s limit.
  json(manifest, pack);
  json('generated/packs.json', [pack]);
  json('generated/public/library.json', library);
  json(client + '/library.json', library);
  const compilerFiles = ['/assets/site.css', notice];
  for (const game of ['5', '6']) {
    const prefix = '/civilization/' + game + '/';
    mkdirSync(join(root, client, prefix), { recursive: true });
    for (let i = 0; i < 10000; i++) {
      const name = prefix + i + '.txt';
      compilerFiles.push(name);
      writeFileSync(join(root, client, name), '');
    }
  }
  json('generated/compiler-files.json', compilerFiles);
  verify();
  const entries = scan(join(root, client));
  assert.ok(entries.length > 20000);
  for (const files of Object.values(distribution(entries))) assert.ok(capacity(files, 20000).remainingFiles > 0);
});
