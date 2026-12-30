import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { rollout } from '../../tools/deploy/rollout.ts';

const identity = {
  WRANGLER_CI_OVERRIDE_NAME: 'civilopedia', WRANGLER_CI_MATCH_TAG: 'tag',
  WRANGLER_OUTPUT_FILE_DIRECTORY: 'reports', WRANGLER_OUTPUT_FILE_PATH: 'report.json',
};

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'workers-rollout-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // Use an isolated PATH. The fake pnpm waits for all three games at a barrier.
  symlinkSync(process.execPath, join(dir, 'node'));
  writeFileSync(join(dir, 'pnpm'), `#!/usr/bin/env node
const { existsSync, writeFileSync } = require('node:fs');
const { basename, dirname, join } = require('node:path');
const args = process.argv.slice(2);
const id = basename(dirname(args[4]));
const file = name => join(__dirname, name);
writeFileSync(file(id), JSON.stringify({ args, env: process.env }));
if (id === 'core') {
  if (process.env.FAIL === 'core') process.exit(2);
  writeFileSync(file('ready'), '');
} else {
  if (!existsSync(file('ready'))) process.exit(3);
  const timeout = setTimeout(() => process.exit(4), 5000);
  const check = setInterval(() => {
    if (!['civ5', 'civ6', 'civ7'].every(game => existsSync(file(game)))) return;
    clearInterval(check);
    clearTimeout(timeout);
    if (process.env.FAIL === 'games') {
      if (id === 'civ5') process.exit(5);
      if (id === 'civ6') process.kill(process.pid, 'SIGTERM');
      if (id === 'civ7') setTimeout(() => writeFileSync(file('finished'), ''), 100);
    }
  }, 10);
}
`, { mode: 0o755 });
  return { dir, env: { PATH: dir, ...identity } };
}

test('dry run starts games together after Core and isolates its CI identity', async t => {
  const { dir, env } = fixture(t);
  await rollout('dry-run', dir, env);
  for (const id of ['core', 'civ5', 'civ6', 'civ7']) {
    const invocation = JSON.parse(readFileSync(join(dir, id), 'utf8'));
    assert.deepEqual(invocation.args, ['exec', 'wrangler', 'deploy', '--config', join(dir, id, 'wrangler.json'), '--dry-run']);
    assert.equal(invocation.env.WRANGLER_SEND_METRICS, 'false');
    for (const [key, value] of Object.entries(identity)) assert.equal(invocation.env[key], id === 'core' ? value : undefined);
  }
});

test('invalid CI identity or failed Core blocks the game deployments', async t => {
  const { dir, env } = fixture(t);
  await assert.rejects(rollout('deploy', dir, { ...env, WRANGLER_CI_OVERRIDE_NAME: 'other' }), /Connect Workers Builds/);
  assert.ok(!existsSync(join(dir, 'core')));
  await assert.rejects(rollout('deploy', dir, { ...env, FAIL: 'core' }), /civilopedia failed with exit code 2/);
  for (const id of ['civ5', 'civ6', 'civ7']) assert.ok(!existsSync(join(dir, id)));
});

test('deployment waits for remaining games and reports all failed Workers', async t => {
  const { dir, env } = fixture(t);
  await assert.rejects(rollout('deploy', dir, { ...env, FAIL: 'games' }), (error: AggregateError) => {
    assert.match(error.message, /civilopedia-civ5, civilopedia-civ6/);
    assert.match(error.errors[0].message, /exit code 5/);
    assert.match(error.errors[1].message, /SIGTERM/);
    return true;
  });
  assert.ok(existsSync(join(dir, 'finished')));
  for (const id of ['core', 'civ5', 'civ6', 'civ7']) {
    const { args } = JSON.parse(readFileSync(join(dir, id), 'utf8'));
    assert.deepEqual(args, ['exec', 'wrangler', 'deploy', '--config', join(dir, id, 'wrangler.json')]);
  }
});
