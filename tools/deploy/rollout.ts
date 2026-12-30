import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { configFor, partitions, sha256 } from './partitions.ts';

type Worker = typeof partitions[number];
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
  assert.ok(!entries.some(entry => entry.type === 'error'), 'Wrangler reported an error');
  const uploads = entries.filter(entry => entry.type === 'version-upload');
  assert.equal(uploads.length, 1, 'Expected exactly one version-upload receipt for ' + name);
  const [entry] = uploads;
  assert.equal(entry.worker_name, name, 'Wrong Worker in upload receipt');
  if (tag) assert.equal(entry.worker_tag, tag, 'Wrong Worker tag in upload receipt');
  assert.ok(!entry.worker_name_overridden, 'Worker name overridden');
  assert.match(entry.version_id, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/, 'Invalid Worker version ID');
  return entry.version_id as string;
}

// Wrangler 4.152.0's bin/wrangler.js maps a signalled grandchild to exit 0.
// Invoke the pinned CLI directly, and require independent evidence of an upload.
export const cli = resolve('node_modules/wrangler/wrangler-dist/cli.js');
export async function runUpload(directory: string, worker: Worker, message?: string,
  environment = process.env, executable = cli) {
  const { name } = worker;
  const temp = mkdtempSync(join(tmpdir(), 'civilopedia-wrangler-'));
  const output = join(temp, 'result.ndjson');
  try {
    const env: NodeJS.ProcessEnv = { ...environment, WRANGLER_SEND_METRICS: 'false', WRANGLER_OUTPUT_FILE_PATH: output };
    delete env.WRANGLER_OUTPUT_FILE_DIRECTORY;
    if (message) {
      assert.equal(env.WORKERS_CI, '1', 'Live uploads require Workers Builds');
      // Builds can supply the connected identity by name or by script tag.
      // Leave Wrangler's account and tag checks enabled in either case.
      if (env.WRANGLER_CI_OVERRIDE_NAME) assert.equal(env.WRANGLER_CI_OVERRIDE_NAME, name, 'Connected Worker mismatch');
      else assert.ok(env.WRANGLER_CI_MATCH_TAG, 'Missing connected Worker identity');
    } else {
      for (const key of ['WRANGLER_CI_MATCH_TAG', 'WRANGLER_CI_OVERRIDE_NAME', 'CLOUDFLARE_API_TOKEN']) delete env[key];
    }
    const metrics = executable === cli ? ['--import', resolve('tools/build/metrics.ts')] : [];
    env.CIVILOPEDIA_STAGE = message ? 'upload' : 'dry-run';
    const args = ['--no-warnings', ...metrics, executable, 'versions', 'upload', '--keep-vars', '--config', resolve(directory, 'wrangler.json'),
      ...(message ? ['--message', message] : ['--dry-run'])];
    const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    const closed = once(child, 'close');
    createInterface({ input: child.stdout }).on('line', line => console.log(`[${name}] ${line}`));
    createInterface({ input: child.stderr }).on('line', line => console.error(`[${name}] ${line}`));
    const [code, signal] = await closed;
    if (signal !== null || code !== 0) throw new Error(`${name} failed with ${signal ?? 'exit code ' + code}`);
    if (!message) return;
    const text = readFileSync(output, 'utf8');
    const version = uploadReceipt(text, name, env.WRANGLER_CI_MATCH_TAG);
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

export async function dryRun(release: string) {
  for (const worker of partitions) await runUpload(join(release, worker.id), worker);
}
