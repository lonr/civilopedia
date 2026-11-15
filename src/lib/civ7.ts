import { join } from 'node:path';
import { makeLocalizer } from './civ-format.ts';
import type { TranslationRow } from './content-types.ts';
import { readJSON } from './profiles.ts';
import { loadGameData, type GameData } from './game-data.ts';

export const civ7Root = join('data', 'civ7');
export const civ7Ages = ['antiquity', 'exploration', 'modern'] as const;
export type Civ7Age = typeof civ7Ages[number];

export type TextExpression = { key: string; args: (number | string)[] };
export type SidebarRow = { label?: TextExpression | string; value: TextExpression | string | number; icon?: string };
export type SidebarBox = { title?: string; rows: SidebarRow[] };
type UnitFacts = {
  stats: { Combat: number; Range: number; RangedCombat: number; Bombard: number } | null;
  costs: { YieldType: string; Cost: number }[];
  maintenance: number | null;
  tier: number | null;
  moves: number;
  sight: number;
  requirements: { id: string; name: string }[];
  upgrades: { Unit: string; UpgradeUnit: string }[];
};
export type Civ7Page = {
  key: string; id: string; section: string; layout: string; group: string | null; sort: number;
  title: string; tab: string; subtitle: string | null; tier: number | null;
  chapters: { id: string; title: string | null; text: string[] }[];
  portrait: string | null; quote: { text: string; author: string | null } | null;
  unitFacts: UnitFacts | null; panels: string[]; sidebar: SidebarBox[];
};
type Civ7Content = {
  sections: { id: string; name: string; icon: string }[];
  groups: { section: string; id: string; name: string }[];
  pages: Civ7Page[];
};
export type Civ7Locale = { id: string; slug: string; name: string };
export type Civ7Profile = Civ7Content & { age: Civ7Age; entries: Map<string, Civ7Page>; locales: Civ7Locale[]; directory: string };

export function loadCiv7(bundle: GameData = loadGameData('7')): Civ7Profile[] {
  return bundle.manifest.profiles.map(metadata => {
    const age = metadata.id as Civ7Age;
    const directory = join(bundle.directory, 'profiles', age);
    const content = readJSON<Civ7Content>(join(directory, 'content.json'));
    for (const page of content.pages) if (!Number.isFinite(page.sort)) throw new Error(`Missing native VII page order: ${age}/${page.key}`);
    const locales = metadata.locales.map(locale => ({ id: locale.id.replaceAll('-', '_'), slug: locale.id, name: locale.name }));
    const entries = new Map(content.pages.map(page => [civ7Path(page), page]));
    if (entries.size !== content.pages.length) throw new Error(`Duplicate Civilization VII routes for ${age}`);
    return { ...content, age, directory, entries, locales };
  });
}

export function civ7Path(page: Civ7Page) {
  return [page.section, page.id].map(id => id.toLowerCase().replaceAll('_', '-')).join('/');
}
export function civ7Url(locale: string, age: Civ7Age, article?: string) {
  return `/civ7/${locale}/${age}/${article ? article + '/' : ''}`;
}

export function civ7Localizer(profile: Civ7Profile, locale: Civ7Locale) {
  const read = (id: string) => readJSON<Record<string, TranslationRow>>(join(profile.directory, 'locales', id.replaceAll('_', '-') + '.json'));
  return makeLocalizer(read(locale.id), locale.id === 'en_US' ? {} : read('en_US'), locale.slug);
}

export function civ7Title(t: ReturnType<typeof makeLocalizer>, page: Civ7Page, tab = false) {
  const name = tab ? page.tab : page.title;
  return page.tier == null ? t(name) : t('LOC_CIVILOPEDIA_UNIT_NAME_WITH_TIER', [name, page.tier]);
}
