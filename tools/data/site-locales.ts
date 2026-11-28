import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type english from '../../data/shared/locales/en-US.json';
import { projectRoot } from '../paths.ts';

type SiteLocale = Omit<typeof english, 'article'> & { article: Partial<typeof english.article> };
type Strings = Record<string, string>;
const directory = 'data/shared/locales';
export const siteLocaleSources = readdirSync(join(projectRoot, directory)).filter(file => file.endsWith('.json')).sort()
  .map(file => directory + '/' + file);
const read = (file: string) => JSON.parse(readFileSync(join(projectRoot, file), 'utf8'));
const base: typeof english = read(directory + '/en-US.json');

function validateStrings(value: unknown, source: Strings, location: string, partial = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Expected locale strings in ${location}`);
  const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(match => match[0]).sort().join(',');
  for (const [key, text] of Object.entries(value)) {
    if (!Object.hasOwn(source, key) || typeof text !== 'string' || !text.trim() || placeholders(text) !== placeholders(source[key])) {
      throw new Error(`Invalid locale string ${location}/${key}`);
    }
  }
  if (!partial) for (const key of Object.keys(source)) {
    if (!Object.hasOwn(value, key)) throw new Error(`Missing locale string ${location}/${key}`);
  }
}

export const siteLocales = new Map<string, SiteLocale>(siteLocaleSources.map(file => {
  const locale = file.slice(directory.length + 1, -5);
  if (Intl.getCanonicalLocales(locale)[0] !== locale) throw new Error(`Invalid site locale filename: ${file}`);
  const source = read(file);
  validateStrings(source.messages, base.messages, file + '/messages');
  validateStrings(source.article, base.article, file + '/article', true);
  for (const key of ['precedingPromotions', 'followingPromotions']) {
    if (!Object.hasOwn(source.article, key)) throw new Error(`Missing locale string ${file}/article/${key}`);
  }
  validateStrings(source.names, base.names, file + '/names');
  return [locale, source];
}));

export function siteLocale(locale: string): SiteLocale {
  const source = siteLocales.get(locale);
  if (!source) throw new Error(`Missing website translations for ${locale}`);
  return source;
}

export function articleText(locale: string, key: string): string {
  if (!Object.hasOwn(base.article, key)) return key;
  const label = key as keyof typeof base.article;
  return siteLocale(locale).article[label] ?? base.article[label];
}
