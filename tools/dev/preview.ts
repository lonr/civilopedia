import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { paths } from '../build/target.ts';
const root = resolve(paths.client);
const types: Record<string, string> = { '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url!, 'http://localhost'), path = decodeURIComponent(url.pathname);
    if (!extname(path) && !path.endsWith('/')) { response.writeHead(308, { Location: url.pathname + '/' + url.search }).end(); return; }
    const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + sep) || path.split('/').some(segment => segment.startsWith('.'))) throw new Error('Invalid path');
    const bytes = await readFile(file);
    response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch { response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(await readFile(resolve(root, '404.html')).catch(() => 'Not found')); }
});
server.listen(Number(process.env.PORT ?? 4421), '127.0.0.1', () => console.log(`Civilopedia Solid: http://127.0.0.1:${process.env.PORT ?? 4421}`));
