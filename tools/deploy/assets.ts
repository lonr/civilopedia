import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { unstable_readConfig } from 'wrangler';
import { paths } from '../build/target.ts';
import { capacity, distribution, games, host, partitions, redirects, replicated, routesFor, scan, sha256, verifyTree } from './partitions.ts';

const usage = 'Usage: pnpm workers <package|verify|dry-run> <combined-build-source-commit>';
assert.equal(paths.target, 'all', 'Worker packaging requires a combined build (BUILD_GAME=all)');
const [action, source, ...extra] = process.argv.slice(2);
assert.ok(['package', 'verify', 'dry-run'].includes(action) && /^[a-f0-9]{40}$/.test(source ?? '') && !extra.length, usage);
const revision = execFileSync('git', ['rev-parse', '--verify', source + '^{commit}'], { encoding: 'utf8' }).trim();
const library = JSON.parse(readFileSync(join(paths.client, 'library.json'), 'utf8'));
assert.deepEqual(library.games.map((g: { id: string }) => g.id).sort(), ['5', '6', '7']);
assert.equal(library.site, 'https://' + host);
assert.equal(library.noindex, false);
assert.match(library.version, /^[0-9a-f]{16}$/);
const releases = resolve(paths.reports, 'worker-releases');
const release = join(releases, library.version);
const limit = Number(process.env.ASSET_FILE_LIMIT ?? 100000);
const copyMode = constants.COPYFILE_FICLONE;
const template = JSON.parse(readFileSync('tools/deploy/wrangler-template.json', 'utf8'));
function read(path: string) { return readFileSync(path, 'utf8'); }
function run(command: string, args: string[]) {
  execFileSync(command, args, { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
}

function inventory(combined: string) {
  assert.deepEqual(JSON.parse(read(join(combined, 'library.json'))), library, 'Combined candidate changed during packaging');
  const entries = scan(combined);
  const groups = distribution(entries);
  const immutable = '  Cache-Control: public, max-age=31536000, immutable\n';
  assert.equal(read(join(combined, '_headers')), '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n' +
    ['/assets/*', '/media/*', '/content/*'].map(path => path + '\n' + immutable).join('') + '/sw.js\n  Cache-Control: no-cache\n');
  const fallback = read(join(combined, '404.html')).match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(fallback && JSON.parse(fallback).status === 404, 'Invalid rendered 404');
  return {
    revision,
    releaseId: library.version,
    combinedDigest: sha256(JSON.stringify(entries)),
    combinedFiles: entries.length,
    controls: { replicated, coreOnly: ['_redirects'] },
    workers: partitions.map(partition => {
      const files = groups[partition.id];
      return { ...partition, routes: routesFor(partition), ...capacity(files, limit), digest: sha256(JSON.stringify(files)), entries: files };
    }),
  };
}

function configFor(worker: typeof partitions[number]) {
  return { ...template, name: worker.name, routes: routesFor(worker), assets: { directory: './assets', not_found_handling: '404-page' } };
}
function verify(root: string, manifest: ReturnType<typeof inventory>) {
  assert.equal(read(join(root, 'inventory.json')), JSON.stringify(manifest) + '\n', 'Release inventory differs');
  for (const worker of manifest.workers) {
    const dir = join(root, worker.id);
    const file = join(dir, 'wrangler.json');
    assert.deepEqual(JSON.parse(read(file)), configFor(worker));
    const config = unstable_readConfig({ config: file });
    assert.equal(config.name, worker.name);
    assert.deepEqual(config.routes, worker.routes);
    assert.equal(config.main, undefined);
    assert.equal(config.assets?.not_found_handling, '404-page');
    assert.equal(resolve(dir, config.assets!.directory!), join(dir, 'assets'));
    verifyTree(join(dir, 'assets'), worker.entries);
    console.log(worker.name, worker.files, worker.bytes, worker.digest);
  }
}

if (action === 'package') {
  mkdirSync(releases, { recursive: true });
  const staging = mkdtempSync(join(releases, '.package-'));
  try {
    const combined = join(staging, 'core', 'assets');
    mkdirSync(dirname(combined), { recursive: true });
    const start = performance.now();
    cpSync(paths.client, combined, { recursive: true, verbatimSymlinks: true, mode: copyMode });
    console.log('Client snapshot copy seconds:', ((performance.now() - start) / 1000).toFixed(2));
    run(process.execPath, ['tools/verify/build.ts', combined]);
    const manifest = inventory(combined);
    for (const game of games) {
      const root = join(staging, game.id, 'assets');
      const subtree = game.prefix.slice(1, -1);
      mkdirSync(dirname(join(root, subtree)), { recursive: true });
      renameSync(join(combined, subtree), join(root, subtree));
      for (const control of manifest.controls.replicated) copyFileSync(join(combined, control), join(root, control), copyMode);
    }
    writeFileSync(join(combined, '_redirects'), redirects);
    for (const worker of partitions) writeFileSync(join(staging, worker.id, 'wrangler.json'), JSON.stringify(configFor(worker), null, 2) + '\n');
    writeFileSync(join(staging, 'inventory.json'), JSON.stringify(manifest) + '\n');
    verify(staging, manifest);
    if (existsSync(release)) verify(release, manifest);
    else renameSync(staging, release);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
} else {
  run(process.execPath, ['tools/verify/build.ts']);
  verify(release, inventory(paths.client));
  if (action === 'dry-run') {
    assert.ok(!process.env.WRANGLER_CI_OVERRIDE_NAME, 'Worker name override is unsupported');
    for (const worker of partitions) run('pnpm', ['exec', 'wrangler', 'deploy', '--dry-run', '--config', join(release, worker.id, 'wrangler.json')]);
  }
}
console.log(action, basename(release), release);
