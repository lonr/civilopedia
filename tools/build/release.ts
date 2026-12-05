import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { BuildTarget } from './target.ts';

export function readReleaseIcons(directory = 'public/images/icons') {
  const names = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'icon-maskable-1024.png', 'apple-touch-icon.png'];
  return names.map(name => ({ url: '/icons/' + name, bytes: readFileSync(join(directory, name)) }));
}

export function renderHeaders(noindex: boolean) {
  const robotRule = noindex ? '' : '  X-Robots-Tag: noindex\n';
  return `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n${noindex ? '  X-Robots-Tag: noindex\n' : ''}` +
    '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n' +
    '/media/*\n  Cache-Control: public, max-age=31536000, immutable\n' +
    `/content/*\n  Cache-Control: public, max-age=31536000, immutable\n${robotRule}` +
    '/icons/*\n  Cache-Control: public, max-age=86400\n' +
    '/social-preview.png\n  Cache-Control: public, max-age=86400\n' +
    (noindex ? '' : '/library.json\n  X-Robots-Tag: noindex\n/third-party-notices.txt\n  X-Robots-Tag: noindex\n') +
    '/sw.js\n  Cache-Control: no-cache\n';
}

export function releaseVersion(
  sources: string[],
  media: Iterable<{ url: string; sha256: string }>,
  icons: ReturnType<typeof readReleaseIcons>,
  settings: { target: BuildTarget; site: string | null; noindex: boolean },
) {
  const digest = createHash('sha256');
  const files = [
    ...sources,
    ...readdirSync('src', { recursive: true }).map(String).filter(file => /\.(tsx?|css|js|webp)$/.test(file)).map(file => 'src/' + file),
    '.node-version', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json', 'vite.config.ts',
    ...readdirSync('tools/build/licenses').filter(file => file.endsWith('.txt')).map(file => 'tools/build/licenses/' + file),
    'tools/build/client-notices.ts', 'tools/build/prepare.ts', 'tools/build/prerender.ts', 'tools/build/release.ts', 'tools/build/target.ts',
    'tools/data/load.ts', 'tools/data/site-locales.ts', 'public/social-preview.png',
  ];
  for (const file of [...new Set(files)].sort()) digest.update(file).update(readFileSync(file));
  for (const asset of [...media].sort((a, b) => a.url.localeCompare(b.url))) digest.update(asset.url).update(asset.sha256);
  for (const icon of icons) digest.update(icon.url).update(icon.bytes);
  digest.update(JSON.stringify(settings));
  return digest.digest('hex').slice(0, 16);
}

export function renderServiceWorker(version: string, integrity: Record<string, string>) {
  return readFileSync('src/offline/service-worker.js', 'utf8')
    .replace('__RELEASE__', version)
    .replace('/*__SHELL_ASSETS__*/ []', JSON.stringify(Object.keys(integrity)))
    .replace('/*__SHELL_INTEGRITY__*/ {}', JSON.stringify(integrity));
}
