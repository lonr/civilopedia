import type { Chapter, GameEntry } from '../../../src/lib/content-types.ts';

type Row = Record<string, string | number | null>;
interface Context {
  has: (key: string) => boolean;
  rows: (table: string) => Row[];
  one: (table: string, field: string, value: unknown) => Row | undefined;
  matching: (table: string, field: string, value: string) => Row[];
}

const str = (value: unknown) => value == null ? '' : String(value);

/** Apply native article conventions for prose, quotes and portrait visibility. */
export function applyNativeArticleLayout(entry: GameEntry, quote: Row[string] | undefined, c: Context): void {
  const { layout, id } = entry;
  if (layout === 'Simple' || layout === 'FrontPage') return;

  let quotes = entry.chapters.filter(ch => ch.title === 'quotation').flatMap(ch => ch.paragraphs.map(text => ({ text })));
  entry.chapters = entry.chapters.filter(ch => ch.title !== 'quotation');
  if (layout !== 'Civilization' && quote && !quotes.some(q => q.text === quote)) quotes.push({ text: str(quote) });

  if (layout === 'Leader' || layout === 'CityState') {
    entry.chapters = entry.chapters.filter(ch => ch.title.startsWith('LOC_PEDIA_'));
    entry.hidePortrait = false;
    const leaderIds = new Set<string>();
    const inherit = (leaderId: string) => {
      if (leaderIds.has(leaderId)) return;
      leaderIds.add(leaderId);
      const parent = c.one('Leaders', 'LeaderType', leaderId)?.InheritFrom;
      if (parent) inherit(str(parent));
    };
    if (layout === 'Leader') inherit(id);
    else for (const row of c.matching('CivilizationLeaders', 'CivilizationType', id)) inherit(str(row.LeaderType));

    const traits = new Set<string>();
    for (const row of c.rows('LeaderTraits')) if (leaderIds.has(str(row.LeaderType))) traits.add(str(row.TraitType));
    if (layout === 'CityState') {
      for (const row of c.matching('CivilizationTraits', 'CivilizationType', id)) traits.add(str(row.TraitType));
    }
    const abilities: Chapter[] = [];
    for (const traitId of traits) {
      const trait = c.one('Traits', 'TraitType', traitId);
      if (!trait?.Name || !trait.Description || !c.has(str(trait.Description)) || trait.InternalOnly) continue;
      if (layout === 'Leader' && ['Units', 'Buildings', 'Districts', 'Improvements'].some(
        table => c.matching(table, 'TraitType', traitId).length > 0,
      )) continue;
      abilities.push({
        title: abilities.length ? '' : 'LOC_UI_PEDIA_UNIQUE_ABILITY',
        bodyTitle: str(trait.Name),
        paragraphs: [str(trait.Description)],
      });
    }
    entry.chapters.unshift(...abilities);
    if (layout === 'Leader') {
      // ARX Civ_LEADER images are civilization crests rather than leader portraits.
      delete entry.portrait;
      quotes = c.rows('LeaderQuotes').filter(row => leaderIds.has(str(row.LeaderType))).map(row => ({ text: str(row.Quote) }));
    }
  }

  if (layout === 'Technology' || layout === 'Civic') {
    const boostTitle = layout === 'Technology' ? 'eureka' : 'inspiration';
    entry.chapters = entry.chapters.filter(ch => ch.title !== boostTitle);
  }
  if (layout === 'Government' || layout === 'UnitPromotion') entry.hidePortrait = true;
  if (['Government', 'Terrain', 'Resource', 'Religion', 'GreatPerson'].includes(layout)) {
    entry.chapters = entry.chapters.filter(ch => ch.title !== 'description');
  }
  if (layout === 'GreatPerson') {
    for (const ch of entry.chapters) if (ch.title === 'ability') ch.title = 'LOC_UI_PEDIA_UNIQUE_ABILITY';
    const works = c.matching('GreatWorks', 'GreatPersonIndividualType', id);
    if (works.length) entry.chapters.unshift({ title: 'LOC_UI_PEDIA_GREAT_WORKS', paragraphs: works.map(row => str(row.Name)) });
  }
  if (quotes.length) entry.quotes = quotes;
  else delete entry.quotes;
}
