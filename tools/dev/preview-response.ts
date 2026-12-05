import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { owner, partitions, redirectsFor } from '../deploy/partitions.ts';

const types: Record<string, string> = { '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };

function parseHeaders(content: string, source: string) {
  const rules: { pattern: string; headers: Record<string, string> }[] = [];
  for (const line of content.trimEnd().split('\n')) {
    if (!line) continue;
    if (line.startsWith('/')) rules.push({ pattern: line, headers: {} });
    else {
      const field = line.trim().match(/^([^:]+): (.+)$/);
      if (!field || !rules.length) throw new Error('Invalid preview header rule in ' + source);
      rules.at(-1)!.headers[field[1]] = field[2];
    }
  }
  return rules;
}

function parseRedirects(content: string, source: string) {
  const redirects = new Map<string, string>();
  for (const line of content.trimEnd().split('\n')) {
    if (!line) continue;
    const match = line.match(/^(\/\S*) (\/\S*) 308$/);
    if (!match) throw new Error('Invalid preview redirect in ' + source);
    redirects.set(match[1], match[2]);
  }
  return redirects;
}

// The packager verifies the generated controls. Preview supports their exact
// paths and trailing wildcards, the only patterns emitted by the build.
async function loadPartition(directory: string, id: string) {
  const root = resolve(directory, id, 'assets');
  const rules = parseHeaders(await readFile(resolve(root, '_headers'), 'utf8'), root);
  const redirectsPath = resolve(root, '_redirects');
  const redirects = existsSync(redirectsPath) ? parseRedirects(await readFile(redirectsPath, 'utf8'), root) : new Map<string, string>();
  return { root, rules, redirects };
}

export async function previewResponse(client: string, release?: string | Record<string, string>) {
  const roots = new Map(await Promise.all((release ? partitions : []).map(async ({ id }) =>
    [id, await loadPartition(typeof release === 'string' ? release : release![id], id)] as const)));
  const clientRoot = resolve(client);
  let fallbackRules: { pattern: string; headers: Record<string, string> }[] = [];
  let fallbackRedirects = new Map<string, string>();
  if (!release) {
    const headersPath = resolve(clientRoot, '_headers');
    if (existsSync(headersPath)) fallbackRules = parseHeaders(await readFile(headersPath, 'utf8'), clientRoot);
    const libraryPath = resolve(clientRoot, 'library.json');
    if (existsSync(libraryPath)) {
      const library = JSON.parse(await readFile(libraryPath, 'utf8'));
      const combined = partitions.map(({ id }) => redirectsFor(id, library)).join('');
      if (combined) fallbackRedirects = parseRedirects(combined, clientRoot);
    }
  }
  return async (url: URL) => {
    const partition = roots.get(owner(url.pathname).id);
    const root = partition?.root ?? clientRoot;
    const rules = partition?.rules ?? fallbackRules;
    const redirects = partition?.redirects ?? fallbackRedirects;
    const headers: Record<string, string> = {};
    for (const { pattern, headers: fields } of rules) {
      if (pattern.endsWith('*') ? url.pathname.startsWith(pattern.slice(0, -1)) : url.pathname === pattern)
        Object.assign(headers, fields);
    }
    try {
      const path = decodeURIComponent(url.pathname);
      if (path.startsWith('//') || path.includes('\\') || path.split('/').some(segment => segment.startsWith('.'))) throw new Error('Invalid path');
      const redirect = redirects.get(path);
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
