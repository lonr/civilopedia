import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkProject } from './output.ts';
import { partitions, releaseJob } from './config.ts';

const node = readFileSync('.node-version', 'utf8').trim();
const pnpm = JSON.parse(readFileSync('package.json', 'utf8')).packageManager.split('@')[1];
const connections = [...partitions, releaseJob];
export function settings({ id }: typeof connections[number]) {
  const root = id === 'core' ? '/' : 'workers/' + id;
  const cd = id === 'core' ? '' : 'cd ../.. && ';
  return {
    root_directory: root,
    build_command: cd + 'pnpm install --frozen-lockfile && ' + (id === 'release'
      ? 'node --test tests/tooling/coordinator.test.ts' : 'pnpm build:worker ' + id),
    deploy_command: cd + (id === 'release' ? 'node tools/deploy/coordinator.ts' : 'pnpm upload:worker ' + id),
    path_includes: ['*'],
    path_excludes: ['docs/*', 'design/*', 'tests/*', 'README.md', 'AGENTS.md'],
    environment_variables: {
      NODE_VERSION: { value: node, is_secret: false },
      PNPM_VERSION: { value: pnpm, is_secret: false },
      SKIP_DEPENDENCY_INSTALL: { value: '1', is_secret: false },
    },
  };
}

type Repository = { provider_type: string; provider_account_name: string; provider_account_id: string;
  repo_name: string; repo_id: string; branch: string };
type Build = { git_repository: Repository; production_settings: { build_token_uuid: string } & ReturnType<typeof settings>;
  previews_enabled: boolean };
type Api = (path: string, method?: string, body?: unknown) => Promise<any>;
const endpoint = '/builds/workers';
export async function configure(api: Api, apply: boolean) {
  // Check all bindings first. Reuse the existing build token reference only,
  // without copying secret values or unrelated build variables.
  const jobs = [];
  for (const worker of connections) {
    await checkProject(worker);
    const service = await api('/workers/services/' + worker.name);
    const tag = service.default_environment.script.tag;
    assert.match(tag, /^[0-9a-f]{32}$/);
    const path = endpoint + '/' + tag;
    const current: Build | null = await api(path);
    if (current) {
      const repo = current.git_repository;
      assert.ok(repo.provider_type === 'github' && repo.provider_account_name.toLowerCase() === 'lonr'
        && repo.repo_name === 'civilopedia' && repo.branch === 'main', 'Unexpected repository or branch on ' + worker.name);
    }
    jobs.push({ worker, tag, path, current, desired: settings(worker) });
  }
  assert.equal(new Set(jobs.map(job => job.tag)).size, connections.length);
  const core = jobs[0].current;
  assert.ok(core?.production_settings.build_token_uuid, 'Core needs an existing Git connection and build token');
  const { provider_type, provider_account_name, provider_account_id, repo_name, repo_id, branch } = core.git_repository;
  const git_repository = { provider_type, provider_account_name, provider_account_id, repo_name, repo_id, branch };
  assert.ok(repo_id && provider_account_id);
  for (const { current } of jobs) if (current)
    assert.equal(current.git_repository.repo_id, repo_id, 'Worker belongs to another repository');

  function matches(build: Build | null, desired: ReturnType<typeof settings>) {
    if (!build || build.previews_enabled !== false) return false;
    const current = build.production_settings;
    return current.root_directory.replace(/^\/+|\/+$/g, '') === desired.root_directory.replace(/^\/+|\/+$/g, '')
      && current.build_command === desired.build_command && current.deploy_command === desired.deploy_command
      && JSON.stringify(current.path_includes) === JSON.stringify(desired.path_includes)
      && JSON.stringify([...(current.path_excludes ?? [])].sort()) === JSON.stringify([...desired.path_excludes].sort())
      && Object.entries(desired.environment_variables).every(([key, entry]) =>
        current.environment_variables?.[key as keyof typeof desired.environment_variables]?.value === entry.value);
  }
  for (const { worker, path, tag, current, desired } of jobs) {
    const same = matches(current, desired);
    console.log(worker.name, same ? 'ready' : current ? 'update' : 'connect');
    if (!apply || same) continue;
    if (current) {
      await api(path, 'PATCH', { previews_enabled: false, production_settings: desired });
    } else {
      const production_settings = { ...desired, build_token_uuid: core.production_settings.build_token_uuid };
      await api(endpoint, 'POST', { script_tag: tag, git_repository, previews_enabled: false, production_settings,
        previews_base_config: { ...production_settings, deploy_command: 'echo Previews disabled' } });
    }
    assert.ok(matches(await api(path), desired), 'Configuration verification failed for ' + worker.name);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [action, ...extra] = process.argv.slice(2);
  assert.ok(!extra.length && (!action || ['--check', '--apply'].includes(action)), 'Expected --check or --apply');
  if (!action) {
    for (const worker of connections) console.log(worker.name, JSON.stringify(settings(worker), null, 2));
  } else {
    const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_BUILDS_API_TOKEN: token } = process.env;
    assert.ok(account && /^[a-f0-9]{32}$/.test(account) && token, 'Supply CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_BUILDS_API_TOKEN');
    await configure(async (path, method = 'GET', body) => {
      const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + account + path, {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
      });
      if (method === 'GET' && path.startsWith(endpoint + '/') && response.status === 404) return null;
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(`${method} ${path} failed (HTTP ${response.status})`);
      return data.result;
    }, action === '--apply');
  }
}
