"""Process fixture for the serialized release CLI, with a file-backed control plane."""
import json
import os
import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools/deploy'))
import release

directory = Path(sys.argv[1])
command = sys.argv[2]
remote = directory / 'remote.json'
plan_path = directory / 'plan.json'
owners = release.OWNERS


def uid():
    return str(uuid.uuid4())


def write(path, value):
    path.write_text(json.dumps(value))


if command == 'setup':
    workers = {o: dict(tag=uuid.uuid4().hex, version=uid(), deployment=uid()) for o in owners}
    plan = dict(account='a'*32, zone='b'*32, host='staging.civilopedia.app', job=uid(),
                parent=None, workers=workers, routing=release.digest({}), a={'sha256': 'a'}, b={'sha256': 'b'})
    write(plan_path, plan)
    write(remote, dict(state=workers, versions={o: [] for o in owners}, selections=[]))
    sys.exit()

plan = release.read(plan_path)
data = release.read(remote)


class Controlled:
    def observe(self):
        return {}, {o: {'message': None, **row} for o, row in data['state'].items()}

    def versions(self, o):
        return data['versions'][o]

    def completed(self, key):
        write(remote, data)
        if os.environ.get('TIMEOUT_AFTER') == key:
            raise TimeoutError('remote committed before reply timed out')
        if os.environ.get('DIE_AFTER') == key:
            os._exit(75)

    def upload(self, artifact, marker):
        if os.environ.get('FAIL_BEFORE') == artifact['key']:
            raise ConnectionRefusedError('request never sent')
        data['versions'][artifact['owner']].append(dict(id=uid(), annotations={'workers/message': marker}))
        self.completed(artifact['key'])
        return data['versions'][artifact['owner']][-1]['id']

    def select(self, o, version, marker):
        require_owner = [plan['workers'][o]['version']] + [v['id'] for v in self.versions(o)]
        assert version in require_owner
        data['state'][o].update(version=version, deployment=uid(), message=marker)
        data['selections'].append(o)
        self.completed(o)


def verify(_):
    if os.environ.get('HOLD'):
        (directory / 'locked').touch()
        time.sleep(2)
    return dict(markers={o: 'verified-' + o for o in owners},
                artifacts={key: dict(key=key, owner=key if key in owners else 'core') for key in release.UPLOADS})


if command == 'transport':
    cloud = release.Cloud(plan)
    account = '/accounts/' + plan['account'] + '/workers'
    names = release.targets(plan)
    routes = [dict(id=uid(), script=names[o], pattern=plan['host'] + '/civilization/' + o[-1] + '/*')
              for o in owners[1:]]
    responses = {
        account + '/domains?enabled=true&hostname=' + plan['host']: [
            dict(id=uid(), service=names['core'], hostname=plan['host'], environment='production', zone_id=plan['zone'])],
        '/zones/' + plan['zone'] + '/workers/routes': routes,
    }
    for o, name in names.items():
        row = data['state'][o]
        responses[account + '/services/' + name] = dict(default_environment=dict(script=dict(tag=row['tag'])))
        script = account + '/scripts/' + name
        version = dict(version_id=row['version'], percentage=100)
        responses[script + '/deployments'] = dict(deployments=[dict(id=row['deployment'], versions=[version])])
        responses[script + '/versions?deployable=true'] = dict(items=[dict(id=row['version'])])
    writes = []

    def api(path, body=None):
        if body:
            writes.append((path, body))
        else:
            return responses[path]
    cloud.api = api
    snapshot, active = cloud.observe()
    assert release.identities(active) == plan['workers']
    assert len(snapshot['routes']) == 3
    try:
        cloud.select('civ6', active['civ5']['version'], 'wrong owner')
    except ValueError:
        pass
    else:
        raise AssertionError('accepted a version from another Worker')
    cloud.select('civ6', active['civ6']['version'], 'receipt')
    assert writes == [(account + '/scripts/civilopedia-staging-civ6/deployments', dict(
        strategy='percentage', versions=[dict(version_id=active['civ6']['version'], percentage=100)],
        annotations={'workers/message': 'receipt'}))]
    sys.exit()

if command == 'dry-run':
    release.upload_version = lambda plan, artifact: print(artifact['key'], file=sys.stderr)
evidence = json.loads(sys.argv[3]) if len(sys.argv) > 3 else None
print(json.dumps(release.run(command, plan, directory, Controlled(), evidence, verify)))
