import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, constants, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import type { Worker } from './config.ts';
import { checkConfig, checkOutput, writeOutput } from './output.ts';
import { configFor, partitions, sha256 } from './partitions.ts';

export type Candidate = { revision: string; releaseId: string; worker: Worker & { digest: string } };

// Also checked by the serialized controller against the verified combined archive.
export function marker({ revision, releaseId, worker }: Candidate) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  assert.match(releaseId, /^[0-9a-f]{16}$/);
  assert.match(worker.digest, /^[0-9a-f]{64}$/);
  assert.equal(partitions.find(p => p.id === worker.id)?.name, worker.name);
  const digest = sha256(JSON.stringify([revision, releaseId, configFor(worker), worker.digest]));
  return ['civilopedia', worker.id, releaseId, digest].join('/');
}

export function uploadReceipt(text: string, name: string, tag?: string) {
  const entries = text.split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
  assert.ok(!entries.some(entry => entry.type === 'error'), 'cf reported an error');
  const uploads = entries.filter(entry => entry.type === 'version-upload');
  assert.equal(uploads.length, 1, 'Expected exactly one version-upload receipt for ' + name);
  const [entry] = uploads;
  assert.equal(entry.worker_name, name, 'Wrong Worker in upload receipt');
  if (tag) assert.equal(entry.worker_tag, tag, 'Wrong Worker tag in upload receipt');
  assert.ok(!entry.worker_name_overridden, 'Worker name overridden');
  assert.match(entry.version_id, uuid, 'Invalid Worker version ID');
  return entry.version_id as string;
}

// Workers Builds still consumes the NDJSON report through WRANGLER_OUTPUT_FILE_*.
// Run the pinned CLI directly so a signal or missing receipt always fails the job.
export const cli = resolve('node_modules/cf/bin/cf');
const nameKeys = ['CLOUDFLARE_CI_OVERRIDE_WORKER_NAME', 'WRANGLER_CI_OVERRIDE_NAME'];
const tagKeys = ['CLOUDFLARE_CI_MATCH_WORKER_TAG', 'WRANGLER_CI_MATCH_TAG'];

export function connectedIdentity(env: NodeJS.ProcessEnv, name: string) {
  const names = nameKeys.map(key => env[key]).filter(Boolean);
  const tags = tagKeys.map(key => env[key]).filter(Boolean);
  assert.ok(names.length || tags.length, 'Missing connected Worker identity');
  assert.ok(names.every(item => item === name), 'Connected Worker mismatch');
  assert.ok(new Set(tags).size <= 1, 'Conflicting Worker tags');
  return tags[0];
}

export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

// Cloudflare reports this build UUID to GitHub as the check's external_id.
// Bind the successful attempt to the exact cf upload, including on retries.
export function buildTag(revision: string, build: string, message: string) {
  assert.match(revision, /^[a-f0-9]{40}$/);
  assert.match(build, uuid, 'Invalid Workers Builds UUID');
  return sha256(JSON.stringify([revision, build, message])).slice(0, 20);
}

export async function runUpload(directory: string, worker: Worker, message?: string,
  environment = process.env, executable = cli) {
  let tag;
  if (message) {
    assert.equal(environment.WORKERS_CI, '1', 'Live uploads require Workers Builds');
    tag = connectedIdentity(environment, worker.name);
  }
  await checkOutput(directory, configFor(worker));
  const attempt = message ? buildTag(environment.WORKERS_CI_COMMIT_SHA ?? '', environment.WORKERS_CI_BUILD_UUID ?? '', message) : undefined;
  return invoke(directory, worker.name, environment, executable, message, tag, attempt);
}

async function invoke(directory: string, name: string, environment: NodeJS.ProcessEnv, executable: string,
  message?: string, tag?: string, attempt?: string) {
  const temp = mkdtempSync(join(tmpdir(), 'civilopedia-cf-'));
  const output = join(temp, 'result.ndjson');
  try {
    const env: NodeJS.ProcessEnv = { ...environment, CF_SEND_TELEMETRY: 'false', WRANGLER_SEND_METRICS: 'false',
      WRANGLER_OUTPUT_FILE_PATH: output };
    delete env.WRANGLER_OUTPUT_FILE_DIRECTORY;
    if (!message) {
      for (const key of [...nameKeys, ...tagKeys, 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_API_KEY']) delete env[key];
    }
    const metrics = executable === cli ? ['--import', resolve('tools/build/metrics.ts')] : [];
    env.CIVILOPEDIA_STAGE = message ? 'upload' : 'dry-run';
    const args = ['--no-warnings', ...metrics, executable, 'workers', 'versions', 'create', '--prebuilt',
      ...(message ? ['--message', message] : ['--dry-run']), ...(attempt ? ['--tag', attempt] : [])];
    const child = spawn(process.execPath, args, { cwd: directory, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const closed = once(child, 'close');
    createInterface({ input: child.stdout }).on('line', line => console.log(`[${name}] ${line}`));
    createInterface({ input: child.stderr }).on('line', line => console.error(`[${name}] ${line}`));
    const [code, signal] = await closed;
    if (signal !== null || code !== 0) throw new Error(`${name} failed with ${signal ?? 'exit code ' + code}`);
    if (!message) return;
    const text = readFileSync(output, 'utf8');
    const version = uploadReceipt(text, name, tag);
    // Forward the validated result to the connected Worker's reporting channel.
    const report = environment.WRANGLER_OUTPUT_FILE_PATH || (environment.WRANGLER_OUTPUT_FILE_DIRECTORY &&
      join(environment.WRANGLER_OUTPUT_FILE_DIRECTORY, 'wrangler-output-' + crypto.randomUUID() + '.json'));
    if (report) {
      mkdirSync(dirname(report), { recursive: true });
      appendFileSync(report, text.trimEnd() + '\n');
    }
    console.log(JSON.stringify({ worker: name, version, message }));
    return version;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

// The controller can stage the two retained Cores and the isolated staging site.
// Build a temporary, route-free tree without mutating either pinned archive.
async function archiveUpload(directory: string, worker: Worker, name: string, message?: string) {
  assert.ok(name === worker.name || name === worker.name.replace('civilopedia', 'civilopedia-staging'));
  const { domains, triggers, ...config } = checkConfig(directory, worker);
  const root = mkdtempSync(join(tmpdir(), 'civilopedia-archive-'));
  try {
    const target = { ...config, name };
    const assets = await writeOutput(root, target);
    cpSync(join(directory, 'assets'), assets, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    await checkOutput(root, target);
    return await invoke(root, name, process.env, cli, message);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export async function dryRun(release: string) {
  for (const worker of partitions) await archiveUpload(join(release, worker.id), worker, worker.name);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [directory, id, name, message, ...extra] = process.argv.slice(2);
  const worker = partitions.find(item => item.id === id);
  assert.ok(worker && name && !extra.length && !process.env.WORKERS_CI);
  assert.match(process.env.CLOUDFLARE_ACCOUNT_ID ?? '', /^[0-9a-f]{32}$/);
  if (message) {
    assert.ok(process.env.CLOUDFLARE_API_TOKEN && process.env.WRANGLER_OUTPUT_FILE_PATH);
    if (name === worker.name)
      assert.ok(worker.id === 'core' && /\/(bridge|destination)$/.test(message), 'Production packages require Workers Builds');
  }
  await archiveUpload(directory, worker, name, message);
}
