"""Serialized two-release controller. Run via pnpm release from the checkout."""
import fcntl
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import uuid
from contextlib import contextmanager
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
OWNERS = ('core', 'civ5', 'civ6', 'civ7')
UPLOADS = ('bridge', 'destination', 'civ5', 'civ6', 'civ7', 'core')
HEX = r'[0-9a-f]{32}'
UUID = r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(Path(path).read_text())


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def targets(plan):
    staging = plan['host'] == 'staging.civilopedia.app'
    require(staging or plan['host'] == 'civilopedia.app', 'Unknown release hostname')
    prefix = 'civilopedia-staging' if staging else 'civilopedia'
    return {o: prefix + ('' if o == 'core' else '-' + o) for o in OWNERS}


def validate(plan, inspect=False, discover=False):
    targets(plan)
    for key in ('account', 'zone'):
        require(re.fullmatch(HEX, plan[key]), key)
    if inspect:
        return
    require(re.fullmatch(UUID, plan['job']), 'Expected a fresh job UUID')
    require(plan['parent'] is None or re.fullmatch(UUID, plan['parent']), 'Invalid parent')
    require(re.fullmatch('[0-9a-f]{64}', plan['routing']), 'Expected reviewed route snapshot digest')
    require(set(plan['workers']) == set(OWNERS), 'Expected four baseline identities')
    tags = set()
    for worker in plan['workers'].values():
        tags.add(worker['tag'])
        require(re.fullmatch(HEX, worker['tag']), 'Invalid script tag')
        for key in ('deployment', 'version'):
            require(re.fullmatch(UUID, worker[key]), 'Invalid baseline ' + key)
    require(len(tags) == 4, 'Duplicated script tag')
    if plan['host'] == 'civilopedia.app' and not discover:
        builds = plan.get('builds', {})
        require(set(builds) == set(OWNERS) and all(re.fullmatch(UUID, v) for v in builds.values())
                and len(set(builds.values())) == 4, 'Pin all four Workers Builds version IDs')


def artifacts(plan):
    for key in ('a', 'b', 'transition'):
        require(Path(plan[key]['root']).is_absolute(), 'Archive paths must be absolute')
    with tempfile.NamedTemporaryFile(mode='w') as file:
        json.dump(plan, file)
        file.flush()
        return json.loads(subprocess.check_output(['node', ROOT / 'tools/deploy/release-artifacts.ts', file.name], cwd=ROOT))


def check_environment(plan):
    require(os.environ.get('BUILD_GAME', 'all') == 'all', 'Worker release requires a combined build')
    for key in ('WRANGLER_CI_OVERRIDE_NAME', 'WRANGLER_CI_MATCH_TAG'):
        require(key not in os.environ, key + ' binds this runner to one Worker')
    require(os.environ.get('CLOUDFLARE_ACCOUNT_ID', plan['account']) == plan['account'], 'Account mismatch')


def wrangler(plan, artifact, marker=None):
    check_environment(plan)
    directory = Path(artifact['directory'])
    config = read(directory / 'wrangler.json')
    config.update(name=targets(plan)[artifact['owner']], account_id=plan['account'])
    del config['routes']
    config['assets']['directory'] = str(directory / 'assets')
    env = {k: os.environ[k] for k in ('PATH', 'HOME', 'TMPDIR') if k in os.environ}
    env.update(WRANGLER_SEND_METRICS='false', CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV='false',
               WRANGLER_LOAD_DOT_ENV='false', CI='true')
    args = ['versions', 'upload', '--keep-vars']
    if marker:
        env['CLOUDFLARE_API_TOKEN'] = os.environ['CLOUDFLARE_API_TOKEN']
        args += ['--message', marker]
    else:
        args += ['--dry-run']
    with tempfile.TemporaryDirectory() as temp:
        env['WRANGLER_LOG_PATH'] = temp
        path = Path(temp) / 'wrangler.json'
        path.write_text(json.dumps(config))
        output = Path(temp) / 'result.ndjson'
        env['WRANGLER_OUTPUT_FILE_PATH'] = str(output)
        subprocess.run(['node', '--no-warnings', ROOT / 'node_modules/wrangler/wrangler-dist/cli.js',
                        *args, '--config', path], cwd=temp, env=env, check=True, stdout=sys.stderr)
        if marker:
            entries = [json.loads(line) for line in output.read_text().splitlines() if line.strip()]
            uploads = [row for row in entries if row['type'] == 'version-upload']
            require(not any(row['type'] == 'error' for row in entries) and len(uploads) == 1
                    and uploads[0]['worker_name'] == config['name'] and re.fullmatch(UUID, uploads[0]['version_id']),
                    'Invalid Wrangler version receipt')
            return uploads[0]['version_id']


class Cloud:
    def __init__(self, plan):
        self.plan = plan
        self.account = '/accounts/' + plan['account'] + '/workers'
        self.names = targets(plan)

    def api(self, path, body=None):
        request = Request('https://api.cloudflare.com/client/v4' + path,
                          data=None if body is None else json.dumps(body).encode(),
                          headers={'Authorization': 'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN'],
                                   'Content-Type': 'application/json'})
        with urlopen(request, timeout=60) as response:
            reply = json.load(response)
        require(reply['success'], 'Cloudflare API request failed')
        return reply['result']

    def observe(self):
        host = self.plan['host']
        domains = self.api(self.account + '/domains?enabled=true&hostname=' + host)
        domain = [d for d in domains if d['hostname'] == host]
        require(len(domain) == 1 and domain[0]['service'] == self.names['core']
                and domain[0]['zone_id'] == self.plan['zone'] and domain[0]['environment'] == 'production',
                'Custom Domain ownership changed')
        routes = self.api('/zones/' + self.plan['zone'] + '/workers/routes')
        by_pattern = {r['pattern']: r.get('script') for r in routes}
        for o in OWNERS[1:]:
            require(by_pattern.get(host + '/civilization/' + o[-1] + '/*') == self.names[o], 'Game Route mismatch')
        routing = {'domain': {k: domain[0][k] for k in ('id', 'hostname', 'service', 'zone_id', 'environment')},
                   'routes': sorted(routes, key=lambda r: r['id'])}
        state = {}
        for o, name in self.names.items():
            service = self.api(self.account + '/services/' + name)
            deploy = self.api(self.account + '/scripts/' + name + '/deployments')['deployments'][0]
            versions = deploy['versions']
            require(len(versions) == 1 and versions[0]['percentage'] == 100, 'Split traffic at ' + name)
            state[o] = dict(tag=service['default_environment']['script']['tag'], deployment=deploy['id'],
                            version=versions[0]['version_id'], message=deploy.get('annotations', {}).get('workers/message'))
        return routing, state

    def versions(self, owner):
        return self.api(self.account + '/scripts/' + self.names[owner] + '/versions?deployable=true')['items']

    def upload(self, artifact, marker):
        return wrangler(self.plan, artifact, marker)

    def select(self, owner, version, marker):
        require(any(v['id'] == version for v in self.versions(owner)), 'Version unavailable at intended Worker')
        self.api(self.account + '/scripts/' + self.names[owner] + '/deployments',
                 dict(strategy='percentage', versions=[dict(version_id=version, percentage=100)],
                      annotations={'workers/message': marker}))


@contextmanager
def journal(path):
    # A single provisioned runner owns this permanent directory and all credentials.
    with (path / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        file = path / 'ledger.json'
        data = read(file) if file.exists() else {'head': None, 'jobs': {}}

        def save():
            with tempfile.NamedTemporaryFile(mode='w', dir=path, delete=False) as tmp:
                json.dump(data, tmp, sort_keys=True)
                tmp.flush()
                os.fsync(tmp.fileno())
            os.replace(tmp.name, file)
            fd = os.open(path, os.O_RDONLY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)

        yield data, save


def identities(state):
    return {o: {k: row[k] for k in ('tag', 'deployment', 'version')} for o, row in state.items()}


def candidates(inputs, cloud, pins=None):
    # Verify the exact Worker, commit, release, configuration and asset digest.
    # Discovery refuses ambiguous retries. A reviewed plan can pin one retry.
    versions = {}
    for owner in OWNERS:
        matches = [row['id'] for row in cloud.versions(owner)
                   if row.get('annotations', {}).get('workers/message') == inputs['markers'][owner]
                   and (pins is None or row['id'] == pins[owner])]
        require(len(matches) == 1 and re.fullmatch(UUID, matches[0]),
                'Missing, mismatched or ambiguous build for ' + owner)
        versions[owner] = matches[0]
    require(len(set(versions.values())) == 4, 'Duplicate Worker version IDs')
    return versions


def reconcile(record, cloud, save):
    routing, state = cloud.observe()
    require(routing == record['routing'], 'Routing changed')
    observed = identities(state)
    p = record['pending']
    expected = record['active'].copy()
    if p and p['kind'] == 'select':
        o = p['owner']
        row = state[o]
        if row['message'] == p['marker'] and row['version'] == p['version'] and row['tag'] == expected[o]['tag']:
            expected[o] = observed[o]
            require(expected == observed, 'Another owner changed')
            record['active'] = expected
            record['steps'].append({**p, 'deployment': row['deployment']})
            record['pending'] = None
    require(expected == observed, 'Unexpected active deployment or Worker identity')
    if p and p['kind'] == 'upload':
        matches = [v['id'] for v in cloud.versions(p['owner'])
                   if v.get('annotations', {}).get('workers/message') == p['marker']]
        require(len(matches) <= 1, 'Ambiguous upload receipt')
        if matches:
            require(re.fullmatch(UUID, matches[0]) and matches[0] == p.get('receipt', matches[0]),
                    'Cloudflare version differs from upload receipt')
            record['versions'][p['key']] = matches[0]
            record['pending'] = None
    save()


def challenge(record, action):
    return digest([record['plan']['job'], action, record['active'], record['mode'], record['pending'],
                   len(record['steps']), record['closed']])


def receipt(record, action, evidence):
    require(evidence and evidence.get('challenge') == challenge(record, action)
            and isinstance(evidence.get('report'), str) and evidence['report'].strip(),
            'Supply fresh evidence for ' + action + ' challenge ' + challenge(record, action))
    record['receipts'].append(evidence)


def next_selection(r, action):
    previous = r['plan']['workers']
    current = {o: r['active'][o]['version'] for o in OWNERS}
    versions = r['versions']
    if action == 'activate':
        require(r['mode'] == 'forward', 'Rollback or retirement already started')
        if current['core'] == previous['core']['version']:
            return 'core', versions['bridge']
        for o in OWNERS[1:]:
            if current[o] != versions[o]:
                return o, versions[o]
        if current['core'] != versions['destination']:
            return 'core', versions['destination']
    elif action == 'rollback':
        require(r['mode'] != 'retiring', 'Recovery window retired')
        games = OWNERS[1:] if current['core'] == versions['destination'] else reversed(OWNERS[1:])
        for o in games:
            if current[o] != previous[o]['version']:
                return o, previous[o]['version']
        if current['core'] == versions['destination']:
            return 'core', versions['bridge']
    elif action == 'close':
        restoring = r['mode'] == 'reverse' or r.get('survivor') == 'previous'
        for o in OWNERS[1:]:
            require(current[o] == (previous[o]['version'] if restoring else versions[o]), 'Games have not converged')
        retained = versions['bridge' if restoring else 'destination']
        clean = previous['core']['version'] if restoring else versions['core']
        require(current['core'] in (retained, clean), 'Stable Core has not converged')
        if current['core'] != clean:
            return 'core', clean
    return None


def perform(p, r, cloud):
    if p['kind'] == 'upload':
        p['receipt'] = cloud.upload(r['inputs']['artifacts'][p['key']], p['marker'])
        require(re.fullmatch(UUID, p['receipt']), 'Missing upload receipt')
    else:
        cloud.select(p['owner'], p['version'], p['marker'])


def run(action, plan, directory, cloud, evidence=None, verify=artifacts):
    validate(plan, inspect=action == 'inspect', discover=action == 'candidates')
    check_environment(plan)
    production = plan['host'] == 'civilopedia.app'
    if action == 'candidates':
        require(production, 'Connected builds are for production')
        return dict(builds=candidates(verify(plan), cloud))
    if action in ('verify', 'dry-run'):
        inputs = verify(plan)
        if action == 'dry-run':
            for item in inputs['artifacts'].values():
                wrangler(plan, item)
        return inputs
    if action == 'inspect':
        routes, live = cloud.observe()
        return dict(routing=digest(routes), snapshot=routes, workers=identities(live))
    with journal(directory) as (ledger, save):
        job = plan['job']
        if action == 'begin':
            require(job not in ledger['jobs'] and ledger['head'] == plan['parent'], 'Stale or duplicate job')
            if ledger['head']:
                parent = ledger['jobs'][ledger['head']]
                require(parent['closed'] and parent['active'] == plan['workers'], 'Previous window open or stale baseline')
                require(parent['plan']['a' if parent['survivor'] == 'previous' else 'b']['sha256'] == plan['a']['sha256'],
                        'Previous archive does not match settled survivor')
            inputs = verify(plan)
            routing, state = cloud.observe()
            require(digest(routing) == plan['routing'] and identities(state) == plan['workers'], 'Baseline mismatch')
            versions = candidates(inputs, cloud, plan['builds']) if production else {}
            ledger['head'] = job
            ledger['jobs'][job] = dict(plan=plan, routing=routing, inputs=inputs, active=identities(state),
                                       pending=None, mode='forward', versions=versions, receipts=[], steps=[], closed=False)
            save()
        require(ledger['head'] == job, 'This job does not own the release head')
        r = ledger['jobs'][job]
        require(r['plan'] == plan, 'Release plan changed')
        reconcile(r, cloud, save)
        if action in ('begin', 'status'):
            return dict(job=job, active=r['active'], versions=r['versions'], pending=r['pending'], mode=r['mode'],
                        closed=r['closed'], challenges={a: challenge(r, a) for a in ('activate', 'rollback', 'close', 'resume')})
        require(not r['closed'], 'Release closed')
        if action == 'resume':
            if r['pending']:
                receipt(r, action, evidence)
                if r['pending']['kind'] == 'upload':
                    require(verify(plan) == r['inputs'], 'Artifact drift')
                save()
                perform(r['pending'], r, cloud)
                save()
                reconcile(r, cloud, save)
                require(not r['pending'], 'Remote outcome pending')
            return 'Reconciled. Use status before continuing.'
        require(not r['pending'], 'Unknown remote outcome. Inspect status and resume.')
        if action == 'upload':
            require(r['mode'] == 'forward', 'Release already reversing or retiring')
            require(verify(plan) == r['inputs'], 'Artifact drift')
            if production:
                require(candidates(r['inputs'], cloud, plan['builds']) == {o: r['versions'][o] for o in OWNERS},
                        'Build receipts changed')
            for key in UPLOADS:
                if key in r['versions']:
                    continue
                reconcile(r, cloud, save)
                r['pending'] = dict(kind='upload', key=key, owner=r['inputs']['artifacts'][key]['owner'],
                                    marker='civilopedia/' + job + '/' + key)
                save()
                perform(r['pending'], r, cloud)
                save()
                reconcile(r, cloud, save)
                require(not r['pending'], 'Uploaded version is not visible yet')
            return r['versions']
        require(action in ('activate', 'rollback', 'close'), 'Unknown release action')
        if set(r['versions']) != set(UPLOADS):
            require(action in ('rollback', 'close') and not r['steps'] and r['active'] == plan['workers'],
                    'Stage all versions first')
            require(action == 'rollback' or r['mode'] == 'reverse', 'Restore the unchanged baseline before closing')
            receipt(r, action, evidence)
            r.update(mode='reverse', survivor='previous', closed=action == 'close')
            save()
            return {'selected': None, 'closed': r['closed']}
        if production and action == 'activate':
            candidates(r['inputs'], cloud, plan['builds'])
        selection = next_selection(r, action)
        receipt(r, action, evidence)
        if action == 'rollback':
            r['mode'] = 'reverse'
        elif action == 'close':
            if r['mode'] != 'retiring':
                r['survivor'] = 'previous' if r['mode'] == 'reverse' else 'candidate'
            r['mode'] = 'retiring'
            r['closed'] = selection is None
        if selection:
            owner, version = selection
            r['pending'] = dict(kind='select', owner=owner, version=version,
                                marker='civilopedia/' + job + '/' + str(len(r['steps'])))
        save()
        if selection:
            perform(r['pending'], r, cloud)
            reconcile(r, cloud, save)
            require(not r['pending'], 'Selection pending')
        return {'selected': selection, 'closed': r['closed']}


def main():
    usage = 'pnpm release <verify|dry-run|inspect|candidates|begin|upload|status|activate|resume|rollback|close> PLAN.json [EVIDENCE.json]'
    require(3 <= len(sys.argv) <= 4, usage)
    action, file = sys.argv[1:3]
    plan = read(file)
    directory = None
    if action not in ('verify', 'dry-run', 'inspect', 'candidates'):
        directory = Path(os.environ['CIVILOPEDIA_RELEASE_STATE']).resolve(strict=True)
        require(directory.is_dir() and all(not directory.is_relative_to(Path(plan[k]['root']).resolve())
                for k in ('a', 'b', 'transition')), 'Use a permanent state directory outside artifact roots')
    result = run(action, plan, directory, Cloud(plan), read(sys.argv[3]) if len(sys.argv) == 4 else None)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
