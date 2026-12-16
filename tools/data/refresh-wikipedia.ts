import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import type { Game } from '../../src/app/model.ts';
import requiredLocales from '../../src/lib/required-locales.json' with { type: 'json' };

type Identities = Partial<Record<Game, string[]>>;
type Entries = Record<string, { identities: Identities; titles?: Record<string, string> }>;
type ApiResponse = { error?: { code: string; info: string } };
type WikidataResponse = {
  entities?: Record<string, { id?: string; missing?: boolean; sitelinks?: Record<string, { title: string }> }>;
} & ApiResponse;
type TitleResponse = {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages: { title: string; varianttitles?: Record<string, string> }[];
  };
} & ApiResponse;

const languages = [...new Set(['en', ...Object.values(requiredLocales).flat().map(locale => locale.split('-')[0])])];
const sites = languages.map(language => language + 'wiki').join('|');
const batchSize = 50;
const userAgent = 'Civilopedia/0.0.1 (https://github.com/lonr/civilopedia)';

async function query<T extends ApiResponse>(host: string, params: Record<string, string>, batch: string[], request: typeof fetch) {
  const url = new URL(`https://${host}/w/api.php`);
  url.search = new URLSearchParams({ ...params, format: 'json', formatversion: '2', maxlag: '5' }).toString();
  const failure = `${host} batch starting at ${batch[0]} failed`;
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await request(url, {
        headers: { 'User-Agent': userAgent },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (cause) {
      if (attempt === 2) throw new Error(failure, { cause });
      await delay(5_000 * (attempt + 1));
      continue;
    }
    const result = response.ok ? await response.json() as T : undefined;
    if (result && !result.error) return result;
    if (!response.ok) await response.body?.cancel();
    const error = result?.error ? `${result.error.code}: ${result.error.info}`
      : response.ok ? 'response had no entity data' : `HTTP ${response.status}`;
    const retry = response.status === 429 || response.status >= 500 || result?.error?.code === 'maxlag';
    const retryAfter = response.headers.get('Retry-After');
    const wait = retryAfter === null ? 5_000 * (attempt + 1)
      : /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1_000 : Date.parse(retryAfter) - Date.now();
    if (!retry || attempt === 2 || wait > 30_000) throw new Error(`${failure}: ${error}`);
    await delay(Math.max(Number.isFinite(wait) ? wait : 0, 1_000));
  }
}

export async function refreshChineseTitles(entries: Entries, request = fetch) {
  const titles = [...new Set(Object.values(entries).flatMap(entry => entry.titles?.zh ? [entry.titles.zh] : []))];
  const variants = new Map<string, Record<string, string>>();
  for (let offset = 0; offset < titles.length; offset += batchSize) {
    const batch = titles.slice(offset, offset + batchSize);
    const result = await query<TitleResponse>('zh.wikipedia.org', {
      action: 'query', titles: batch.join('|'), prop: 'info', inprop: 'varianttitles', redirects: '1',
    }, batch, request);
    if (!result.query?.pages) throw new Error(`Missing Chinese Wikipedia page data for ${batch[0]}`);
    const { pages, normalized = [], redirects = [] } = result.query;
    const byTitle = new Map(pages.map(page => [page.title, page.varianttitles]));
    const normalization = new Map(normalized.map(({ from, to }) => [from, to]));
    const redirection = new Map(redirects.map(({ from, to }) => [from, to]));
    for (const title of batch) {
      const normalizedTitle = normalization.get(title) ?? title;
      const converted = byTitle.get(redirection.get(normalizedTitle) ?? normalizedTitle);
      if (!converted?.['zh-cn'] || !converted['zh-hk']) throw new Error(`Missing Chinese Wikipedia title variants for ${title}`);
      variants.set(title, { 'zh-cn': converted['zh-cn'], 'zh-hk': converted['zh-hk'] });
    }
  }
  return Object.fromEntries(Object.entries(entries).map(([id, entry]) => [
    id, entry.titles?.zh ? { ...entry, titles: { ...entry.titles, ...variants.get(entry.titles.zh) } } : entry,
  ]));
}

export async function refreshWikipedia(entries: Entries, request = fetch): Promise<Entries> {
  const ids = Object.keys(entries).sort((left, right) => Number(left.slice(1)) - Number(right.slice(1)));
  if (!ids.length || ids.some(id => !/^Q[1-9]\d*$/.test(id))) throw new Error('Expected Wikidata item IDs in the Wikipedia mappings');
  const refreshed: Entries = {};
  for (let offset = 0; offset < ids.length; offset += batchSize) {
    const batch = ids.slice(offset, offset + batchSize);
    const { entities } = await query<WikidataResponse>('www.wikidata.org', {
      action: 'wbgetentities', ids: batch.join('|'), props: 'sitelinks', sitefilter: sites, redirects: 'no',
    }, batch, request);
    if (!entities) throw new Error(`Missing Wikidata entity data for ${batch[0]}`);
    for (const id of batch) {
      const entity = entities[id];
      if (!entity || entity.missing || entity.id !== id) throw new Error(`Wikidata item ${id} is missing or redirected. Review the mapping.`);
      const titles = Object.fromEntries(languages.flatMap(language => {
        const title = entity.sitelinks?.[language + 'wiki']?.title;
        return title ? [[language, title]] : [];
      }));
      if (!titles.en) throw new Error(`Wikidata item ${id} has no English Wikipedia sitelink. Review the mapping.`);
      refreshed[id] = { identities: entries[id].identities, titles };
    }
  }
  return refreshChineseTitles(refreshed, request);
}

if (import.meta.main) {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length || (option !== undefined && option !== '--chinese-titles')) throw new Error('Usage: pnpm data:wikipedia [--chinese-titles]');
  const file = new URL('../../data/shared/wikipedia.json', import.meta.url);
  const before = await readFile(file, 'utf8');
  const refresh = option ? refreshChineseTitles : refreshWikipedia;
  const entries = await refresh(JSON.parse(before));
  const rows = Object.entries(entries).map(([id, { identities, titles }]) =>
    `  "${id}": {\n    "identities": ${JSON.stringify(identities)},\n    "titles": ${JSON.stringify(titles, null, 2).replaceAll('\n', '\n    ')}\n  }`);
  const after = '{\n' + rows.join(',\n') + '\n}\n';
  if (before !== after) {
    const temp = new URL(`wikipedia.json.${randomUUID()}.tmp`, file);
    try {
      await writeFile(temp, after, { flag: 'wx' });
      if (await readFile(file, 'utf8') !== before) throw new Error('Wikipedia mappings changed during refresh. Run the refresh again.');
      await rename(temp, file);
    } finally {
      await rm(temp, { force: true });
    }
  }
  const chineseCount = new Set(Object.values(entries).flatMap(entry => entry.titles?.zh ? [entry.titles.zh] : [])).size;
  if (!option) console.log(`Checked ${rows.length} Wikidata items in ${Math.ceil(rows.length / batchSize)} batches.`);
  console.log(`Checked ${chineseCount} Chinese Wikipedia titles in ${Math.ceil(chineseCount / batchSize)} batches. ${before === after ? 'Titles are up to date.' : 'Updated data/shared/wikipedia.json.'}`);
}
