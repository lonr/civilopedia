// Local promotion of verified versions. No builds, uploads or polling.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { partitions } from './config.ts';
import { buildTag, uuid } from './rollout.ts';

const repository = 'lonr/civilopedia';
const app = 85455; // Cloudflare Workers and Pages GitHub App
const message = 'workers/message';
const scripts = '/workers/scripts/';
type Run = { account: string; revision: string; checkOnly?: boolean };
type Check = { app: { id: number; slug: string }; name: string; head_sha: string; external_id: string;
  details_url: string; status: string; conclusion: string | null };
type Version = { id: string; annotations?: Record<string, string> };
type Deployment = Version & { versions: { version_id: string; percentage: number }[] };
type Api = (path: string, body?: unknown) => Promise<any>;
type Client = { checks: () => Promise<Check[]>; main: () => string; api: Api;
  log?: typeof console.log };

// GitHub's latest check per name includes the Cloudflare build UUID. Never
// accept a status from another app, account, project, SHA or retry.
function readChecks(run: Run, checks: Check[]) {
  return partitions.map(({ name }) => {
    const rows = checks.filter(row => row.app?.id === app && row.app.slug === 'cloudflare-workers-and-pages'
      && row.head_sha === run.revision && row.name === 'Workers Builds: ' + name);
    assert.ok(rows.length <= 1, 'Ambiguous check for ' + name);
    const row = rows[0];
    assert.ok(row, 'Missing Workers Builds check for ' + name + ' at ' + run.revision);
    assert.match(row.external_id, uuid);
    assert.equal(row.details_url, 'https://dash.cloudflare.com/' + run.account + '/workers/services/view/' +
      name + '/production/builds/' + row.external_id, 'Unexpected Cloudflare check for ' + name);
    assert.equal(row.status, 'completed', name + ' is still building. Run pnpm deploy when all four builds finish.');
    assert.equal(row.conclusion, 'success', name + ' did not succeed. Retry that build before deploying.');
    return row.external_id;
  });
}

type Plan = { path: string; release: string; target: string; items: Version[]; build: string };
async function candidates(run: Run, builds: string[], api: Api): Promise<Plan[]> {
  const plans = await Promise.all(partitions.map(async ({ name, id }, i) => {
    const path = scripts + name;
    const { items }: { items: Version[] } = await api(path + '/versions?deployable=true');
    const matches = items.filter(v => {
      const note = v.annotations?.[message];
      return note && v.annotations?.['workers/tag'] === buildTag(run.revision, builds[i], note);
    });
    assert.ok(matches.length <= 1, 'Ambiguous upload for ' + name);
    const version = matches[0];
    assert.ok(version, 'No matching deployable version for ' + name);
    assert.match(version.id, uuid);
    const [site, owner, release, digest, ...extra] = version.annotations![message].split('/');
    assert.deepEqual([site, owner, ...extra], ['civilopedia', id]);
    assert.match(release, /^[a-f0-9]{16}$/);
    assert.match(digest, /^[a-f0-9]{64}$/);
    return { path, release, target: version.id, items, build: builds[i] };
  }));
  assert.equal(new Set(plans.map(p => p.release)).size, 1, 'Mixed Worker releases');
  assert.equal(new Set(plans.map(p => p.target)).size, partitions.length, 'Duplicate version IDs');
  return plans;
}

async function live(api: Api, plan: Plan) {
  const row: Deployment = (await api(plan.path + '/deployments')).deployments[0];
  assert.match(row.id, uuid);
  assert.ok(row.versions.length === 1 && row.versions[0].percentage === 100, 'Split traffic on ' + plan.path);
  const version = row.versions[0].version_id;
  assert.ok(plan.items.some(v => v.id === version), 'Active version unavailable for rollback on ' + plan.path);
  return { deployment: row.id, version, note: row.annotations?.[message] };
}

export async function activate(run: Run, client: Client) {
  assert.match(run.revision, /^[0-9a-f]{40}$/);
  assert.match(run.account, /^[0-9a-f]{32}$/);
  const { api } = client;
  const plans = await candidates(run, readChecks(run, await client.checks()), api);
  const before = await Promise.all(plans.map(p => live(api, p)));
  for (const [i, p] of plans.entries())
    client.log?.('Release', p.release, p.path, 'from', before[i].version, 'to', p.target);
  const final = readChecks(run, await client.checks());
  assert.deepEqual(final, plans.map(p => p.build), 'Build changed during release verification');
  assert.equal(client.main(), run.revision, 'Local HEAD must match the current GitHub main commit');
  if (plans.every((p, i) => before[i].version === p.target)) return 'Already live';
  if (run.checkOnly) return 'Ready to deploy';

  const attempt = randomUUID();
  const note = 'civilopedia/' + run.revision + '/' + attempt;

  async function select(i: number, rollback = false) {
    const p = plans[i];
    const target = rollback ? before[i].version : p.target;
    const current = await live(api, p);
    if (current.version === target) return;
    assert.ok(rollback ? current.note === note && current.version === p.target
      : current.deployment === before[i].deployment, 'Unexpected deployment on ' + p.path);
    const label = rollback ? 'rollback/' + attempt : note;
    // Never replay a write on a timeout. Reconcile an ambiguous response
    // against the live version and the unique local deployment annotation.
    let failure;
    try {
      await api(p.path + '/deployments', { strategy: 'percentage', versions: [{ version_id: target, percentage: 100 }],
        annotations: { [message]: label } });
    } catch (error) { failure = error; }
    let observed = await live(api, p);
    for (let i = 0; i < 3 && observed.deployment === current.deployment; i++) {
      await sleep(1000);
      observed = await live(api, p);
    }
    if (observed.version !== target || observed.note !== label)
      throw failure ?? new Error('Unexpected deployment readback on ' + p.path);
    client.log?.(rollback ? 'Restored' : 'Activated', p.path, target);
  }
  async function games(rollback = false) {
    const results = await Promise.allSettled(plans.slice(1).map((_, index) => select(index + 1, rollback)));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  }
  try {
    await select(0);
    await games();
    const after = await Promise.all(plans.map(p => live(api, p)));
    assert.ok(after.every((row, i) => row.version === plans[i].target), 'Incomplete release');
    return 'Verified all four active versions';
  } catch (error) {
    // Do not pull Core out from under any game that could not be restored.
    try {
      await games(true);
      await select(0, true);
    } catch (recovery) {
      throw new AggregateError([error, recovery], 'Recovery incomplete. Inspect all four deployments before retrying.');
    }
    throw error;
  }
}

async function request(url: string, headers: Record<string, string>, body?: unknown) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { headers, method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('HTTP ' + response.status + ' from ' + new URL(url).host);
      return await response.json();
    } catch (error) {
      if (body || attempt === 3) throw error;
      await sleep(1000 * attempt);
    }
  }
}

// The standalone Wrangler login is an optional credential source only. Never
// forward its output to logs, to the GitHub request or to a child process.
function localToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  try {
    const { token } = JSON.parse(execFileSync('wrangler', ['auth', 'token', '--json'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000,
    }));
    if (typeof token === 'string' && token && !/\s/.test(token)) return token;
  } catch { /* Only report the setup instructions, never the child output. */ }
  throw new Error('Supply CLOUDFLARE_API_TOKEN or sign in locally with wrangler login.');
}

async function main() {
  const env = process.env;
  const [action, ...rest] = process.argv.slice(2);
  assert.ok(!rest.length && (action === undefined || action === '--check'), 'Use pnpm deploy or pnpm deploy:check');
  assert.ok(!env.WORKERS_CI && !env.CI && !env.CLOUDFLARE_CI_OVERRIDE_WORKER_NAME && !env.WRANGLER_CI_OVERRIDE_NAME,
    'Production activation runs locally only');
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const headers = { Authorization: 'Bearer ' + localToken(), 'Content-Type': 'application/json' };
  const base = 'https://api.cloudflare.com/client/v4/accounts';
  let account = env.CLOUDFLARE_ACCOUNT_ID;
  if (!account) {
    const accounts = await request(base + '?per_page=2', headers);
    assert.ok(accounts.success && accounts.result.length === 1, 'Specify CLOUDFLARE_ACCOUNT_ID for the production account');
    account = accounts.result[0].id as string;
  }
  const result = await activate({ account, revision, checkOnly: action === '--check' }, {
    async checks() {
      const url = 'https://api.github.com/repos/' + repository + '/commits/' + revision +
        '/check-runs?filter=latest&per_page=100&app_id=' + app;
      return (await request(url, { 'User-Agent': 'civilopedia-deploy', 'Cache-Control': 'no-cache' })).check_runs;
    },
    main: () => execFileSync('git', ['ls-remote', '--exit-code', '--refs', 'https://github.com/' +
      repository + '.git', 'refs/heads/main'], { encoding: 'utf8', timeout: 15000 }).split('\t')[0],
    async api(path, body) {
      const response = await request(base + '/' + account + path, headers, body);
      assert.ok(response.success, 'Cloudflare operation failed on ' + path);
      return response.result;
    },
    log: console.log,
  });
  console.log(result, 'for', revision);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await main().catch(error => {
    console.error(error.message);
    if (error instanceof AggregateError) for (const cause of error.errors) console.error(cause.message);
    process.exitCode = 1;
  });
}
