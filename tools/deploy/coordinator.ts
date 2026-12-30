// Runs in the deploy phase of the route-free civilopedia-release build.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { partitions, releaseJob } from './config.ts';
import { buildTag, connectedIdentity, uuid } from './rollout.ts';

const repository = 'lonr/civilopedia';
const app = 85455; // Cloudflare Workers and Pages GitHub App
const message = 'workers/message';
const scripts = '/workers/scripts/';
type Run = { account: string; revision: string; build: string };
type Check = { app: { id: number; slug: string }; name: string; head_sha: string; external_id: string;
  details_url: string; started_at: string; status: string; conclusion: string | null };
type Version = { id: string; annotations?: Record<string, string> };
type Deployment = Version & { versions: { version_id: string; percentage: number }[] };
type Api = (path: string, body?: unknown) => Promise<any>;
type Client = { checks: () => Promise<Check[]>; main: () => string; api: Api; wait: () => Promise<void>;
  log?: typeof console.log };

// GitHub's latest check per name includes the Cloudflare build UUID. Never
// accept a status from another app, account, project, SHA or retry.
function readChecks(run: Run, checks: Check[]) {
  function find(name: string) {
    const rows = checks.filter(row => row.app?.id === app && row.app.slug === 'cloudflare-workers-and-pages'
      && row.head_sha === run.revision && row.name === 'Workers Builds: ' + name);
    assert.ok(rows.length <= 1, 'Ambiguous check for ' + name);
    const row = rows[0];
    if (!row) return;
    assert.match(row.external_id, uuid);
    assert.equal(row.details_url, 'https://dash.cloudflare.com/' + run.account + '/workers/services/view/' +
      name + '/production/builds/' + row.external_id, 'Unexpected Cloudflare check for ' + name);
    return row;
  }
  const own = find(releaseJob.name);
  assert.ok(own && own.external_id === run.build && own.status === 'in_progress', 'Superseded release job');
  // Leave room for deployment readback and recovery before the 20 minute limit.
  assert.ok(Date.now() < Date.parse(own.started_at) + 17 * 60000, 'Release wait timed out');
  const jobs = partitions.map(worker => find(worker.name));
  for (const job of jobs) if (job?.status === 'completed')
    assert.equal(job.conclusion, 'success', job.name + ' did not succeed');
  return jobs;
}

type Plan = { path: string; release: string; target: string; items: Version[]; build: string };
async function candidates(run: Run, jobs: ReturnType<typeof readChecks>, api: Api): Promise<Plan[] | undefined> {
  if (jobs.some(job => !job)) return;
  const plans = await Promise.all(partitions.map(async ({ name, id }, i) => {
    const path = scripts + name;
    const { items }: { items: Version[] } = await api(path + '/versions?deployable=true');
    const matches = items.filter(v => {
      const note = v.annotations?.[message];
      return note && v.annotations?.['workers/tag'] === buildTag(run.revision, jobs[i]!.external_id, note);
    });
    assert.ok(matches.length <= 1, 'Ambiguous upload for ' + name);
    const version = matches[0];
    if (!version) return;
    assert.match(version.id, uuid);
    const [site, owner, release, digest, ...extra] = version.annotations![message].split('/');
    assert.deepEqual([site, owner, ...extra], ['civilopedia', id]);
    assert.match(release, /^[a-f0-9]{16}$/);
    assert.match(digest, /^[a-f0-9]{64}$/);
    return { path, release, target: version.id, items, build: jobs[i]!.external_id };
  }));
  if (plans.some(p => !p)) return;
  const ready = plans.filter(p => p !== undefined);
  assert.equal(new Set(ready.map(p => p.release)).size, 1, 'Mixed Worker releases');
  assert.equal(new Set(ready.map(p => p.target)).size, partitions.length, 'Duplicate version IDs');
  return ready;
}

async function live(api: Api, plan: Plan) {
  const row: Deployment = (await api(plan.path + '/deployments')).deployments[0];
  assert.match(row.id, uuid);
  assert.ok(row.versions.length === 1 && row.versions[0].percentage === 100, 'Split traffic on ' + plan.path);
  const version = row.versions[0].version_id;
  assert.ok(plan.items.some(v => v.id === version), 'Active version unavailable for rollback on ' + plan.path);
  return { deployment: row.id, version, note: row.annotations?.[message] };
}

async function activate(run: Run, plans: Plan[], client: Client) {
  const { api } = client;
  const note = 'civilopedia/' + run.revision + '/' + run.build;
  const before = await Promise.all(plans.map(p => live(api, p)));
  for (const [i, p] of plans.entries())
    client.log?.('Release', p.release, p.path, 'from', before[i].version, 'to', p.target);
  const final = readChecks(run, await client.checks());
  assert.ok(final.every((job, i) => job?.status === 'completed' && job.external_id === plans[i].build),
    'Build changed during release verification');
  assert.equal(client.main(), run.revision, 'Superseded main commit');
  if (plans.every((p, i) => before[i].version === p.target)) return;

  async function select(i: number, rollback = false) {
    const p = plans[i];
    const target = rollback ? before[i].version : p.target;
    const current = await live(api, p);
    if (current.version === target) return;
    assert.ok(rollback ? current.note === note && current.version === p.target
      : current.deployment === before[i].deployment, 'Unexpected deployment on ' + p.path);
    const label = rollback ? 'rollback/' + run.build : note;
    // Never replay a write on a timeout. Reconcile an ambiguous response
    // against the live version and the unique release job annotation.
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

export async function coordinate(run: Run, client: Client) {
  assert.match(run.revision, /^[0-9a-f]{40}$/);
  assert.match(run.build, uuid);
  for (;;) {
    const jobs = readChecks(run, await client.checks());
    const pending = partitions.filter((_, i) => jobs[i]?.status !== 'completed');
    if (!pending.length) {
      const plans = await candidates(run, jobs, client.api);
      assert.ok(plans, 'Successful builds are missing matching deployable versions');
      return activate(run, plans, client);
    }
    assert.equal(client.main(), run.revision, 'Superseded main commit');
    client.log?.('Waiting for', pending.map(p => p.name).join(', '));
    // Poll Cloudflare for staged versions. Refresh the public checks only
    // when uploads arrive or every two minutes to conserve GitHub API quota.
    for (let i = 0; i < 6; i++) {
      await client.wait();
      if (await candidates(run, jobs, client.api)) break;
    }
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

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const env = process.env;
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  assert.ok(env.WORKERS_CI === '1' && env.WORKERS_CI_BRANCH === 'main'
    && env.WORKERS_CI_COMMIT_SHA === revision, 'Only the checked-out Workers Builds main commit may activate');
  connectedIdentity(env, releaseJob.name);
  const account = env.CLOUDFLARE_ACCOUNT_ID ?? '';
  assert.match(account, /^[0-9a-f]{32}$/);
  assert.ok(env.CLOUDFLARE_API_TOKEN);
  const build = env.WORKERS_CI_BUILD_UUID ?? '';
  await coordinate({ account, revision, build }, {
    async checks() {
      const url = 'https://api.github.com/repos/' + repository + '/commits/' + revision +
        '/check-runs?filter=latest&per_page=100&app_id=' + app;
      return (await request(url, { 'User-Agent': releaseJob.name })).check_runs;
    },
    main: () => execFileSync('git', ['ls-remote', '--exit-code', '--refs', 'https://github.com/' +
      repository + '.git', 'refs/heads/main'], { encoding: 'utf8', timeout: 15000 }).split('\t')[0],
    async api(path, body) {
      const response = await request('https://api.cloudflare.com/client/v4/accounts/' + account + path,
        { Authorization: 'Bearer ' + env.CLOUDFLARE_API_TOKEN, 'Content-Type': 'application/json' }, body);
      assert.ok(response.success, 'Cloudflare operation failed on ' + path);
      return response.result;
    },
    wait: () => sleep(20000),
    log: console.log,
  });
  console.log('Verified all four active versions for', revision);
}
