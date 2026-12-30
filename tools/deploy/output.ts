import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { getWorkerAssetsDir, readBuildOutput, writeRootConfig, writeWorkerConfig } from '@cloudflare/build-output-utils';
import { loadAndParseConfig, WorkerConfigSchema } from '@cloudflare/config';
import { configFor, releaseProject, type releaseJob, type Worker } from './config.ts';

const buildContext = { isPreview: false, mode: undefined };

export async function checkProject(worker: Worker | typeof releaseJob) {
  const dir = worker.id === 'core' ? '.' : 'workers/' + worker.id;
  const { config } = await loadAndParseConfig(resolve(dir, 'cloudflare.config.ts'), buildContext);
  assert.deepEqual(config, 'prefix' in worker ? { worker: configFor(worker) } : releaseProject,
    'Unexpected cf project for ' + worker.name);
}

// Keep the immutable archives independent of the CLI's build output layout.
// Read only data from an archive, never execute project code from it.
export function writeConfig(directory: string, worker: Worker) {
  const config = WorkerConfigSchema.parse(configFor(worker));
  writeFileSync(join(directory, 'worker.config.json'), JSON.stringify(config, null, 2) + '\n');
}

export function checkConfig(directory: string, worker: Worker) {
  const config = JSON.parse(readFileSync(join(directory, 'worker.config.json'), 'utf8'));
  assert.deepEqual(config, configFor(worker), 'Unexpected canonical Worker config');
  return WorkerConfigSchema.parse(config);
}

type Config = ReturnType<typeof WorkerConfigSchema.parse>;
export async function writeOutput(root: string, config: Config) {
  await writeRootConfig({ root, buildContext });
  await writeWorkerConfig({ root, config });
  return getWorkerAssetsDir(root);
}

export async function checkOutput(root: string, config: Config) {
  const output = await readBuildOutput(root);
  assert.deepEqual(output.rootConfig, { buildContext: { isPreview: false } });
  assert.deepEqual(output.containers, []);
  assert.deepEqual(Object.keys(output.workers), ['default']);
  const worker = output.workers.default;
  assert.deepEqual(worker.config, config, 'Unexpected cf build configuration');
  assert.equal(worker.bundleDir, undefined);
  assert.equal(worker.assetsDir, resolve(getWorkerAssetsDir(root)));
  return worker.assetsDir;
}
