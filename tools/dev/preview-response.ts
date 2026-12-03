import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { owner, partitions } from '../deploy/partitions.ts';

const types: Record<string, string> = { '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };

// The packager verifies the generated controls. Preview supports their exact
// paths and trailing wildcards, the only patterns emitted by the build.
async function loadPartition(directory: string, id: string) {
  const root = resolve(directory, id, 'assets');
  const rules: { pattern: string; headers: Record<string, string> }[] = [];
  for (const line of (await readFile(resolve(root, '_headers'), 'utf8')).trimEnd().split('\n')) {
    if (line.startsWith('/')) rules.push({ pattern: line, headers: {} });
    else {
      const field = line.trim().match(/^([^:]+): (.+)$/);
      if (!field || !rules.length) throw new Error('Invalid preview header rule in ' + root);
      rules.at(-1)!.headers[field[1]] = field[2];
    }
  }
  const redirects = new Map<string, string>();
  if (id === 'core') {
    for (const line of (await readFile(resolve(root, '_redirects'), 'utf8')).trimEnd().split('\n')) {
      const match = line.match(/^(\/\S+) (\/\S+) 308$/);
      if (!match) throw new Error('Invalid preview redirect in ' + root);
      redirects.set(match[1], match[2]);
    }
  }
  return { root, rules, redirects };
}

export async function previewResponse(client: string, release?: string | Record<string, string>) {
  const roots = new Map(await Promise.all((release ? partitions : []).map(async ({ id }) =>
    [id, await loadPartition(typeof release === 'string' ? release : release![id], id)] as const)));
  return async (url: URL) => {
    const partition = roots.get(owner(url.pathname).id);
    const root = partition?.root ?? resolve(client);
    const headers: Record<string, string> = {};
    for (const { pattern, headers: fields } of partition?.rules ?? []) {
      if (pattern.endsWith('*') ? url.pathname.startsWith(pattern.slice(0, -1)) : url.pathname === pattern)
        Object.assign(headers, fields);
    }
    try {
      const path = decodeURIComponent(url.pathname);
      if (path.startsWith('//') || path.includes('\\') || path.split('/').some(segment => segment.startsWith('.'))) throw new Error('Invalid path');
      const redirect = partition?.redirects.get(path);
      if (redirect || (!extname(path) && !path.endsWith('/'))) {
        const location = (redirect ?? url.pathname + '/') + url.search;
        return { status: 308, headers: { Location: location }, body: undefined };
      }
      const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(root + sep)) throw new Error('Invalid path');
      const body = await readFile(file);
      return { status: 200, headers: { 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...headers, 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }, body };
    } catch {
      return { status: 404, headers: { ...headers, 'Content-Type': types['.html'] }, body: await readFile(resolve(root, '404.html')) };
    }
  };
}
