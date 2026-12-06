import { readableKey } from './civ-format.ts';
import {
  civ7Path, civ7Title, type Civ7Page, type Civ7Profile, type SidebarBox, type SidebarRow,
} from './civ7.ts';
import type { makeLocalizer } from './civ-format.ts';

type Localizer = ReturnType<typeof makeLocalizer>;

export function civ7ViewText(localize: Localizer) {
  return (key: string | null, args: (string | number)[] = []) => {
    const value = localize(key, args);
    return value === key && key?.startsWith('LOC_') ? readableKey(key) : value;
  };
}

export function civ7ArticleView(profile: Civ7Profile, entry: Civ7Page, localize: Localizer, locale: string) {
  const t = civ7ViewText(localize);
  const numbers = new Intl.NumberFormat(locale);
  const format = (value: SidebarRow['value']) =>
    typeof value === 'object' ? t(value.key, value.args) : typeof value === 'number' ? numbers.format(value) : t(value);
  const pageFor = (id: string, section?: string) => profile.pages.find(page => page.id === id && (!section || section === page.section));
  const targetByKey = new Map<string, Civ7Page | null>();
  const indexKey = (key: string, page: Civ7Page) => {
    const existing = targetByKey.get(key);
    targetByKey.set(key, existing === undefined ? page : existing === page ? page : null);
  };
  for (const page of profile.pages) {
    indexKey(page.title, page);
    if (page.section === 'CIVILIZATIONS' && page.id.startsWith('CIVILIZATION_')) {
      indexKey(`LOC_${page.id}_FULLNAME`, page);
    }
  }
  const sidebar: SidebarBox[] = [...entry.sidebar];
  const unit = entry.unitFacts;
  if (unit) {
    const rows: SidebarRow[] = [];
    for (const upgrade of unit.upgrades) {
      const forward = upgrade.Unit === entry.id;
      const id = forward ? upgrade.UpgradeUnit : upgrade.Unit;
      const target = pageFor(id, 'UNITS');
      if (target) {
        const tier = target.unitFacts?.tier;
        const value = tier ? t('LOC_CIVILOPEDIA_UNIT_NAME_WITH_TIER', [target.title, tier]) : t(target.title);
        rows.push({ label: forward ? 'LOC_PEDIA_SIDEBAR_UPGRADES_TO' : 'LOC_PEDIA_SIDEBAR_UPGRADE_FROM', value, target: target.id !== entry.id ? civ7Path(target) : undefined });
      }
    }
    if (unit.stats) {
      const { Combat, Range, RangedCombat, Bombard } = unit.stats;
      if (Range > 0 && RangedCombat > 0) rows.push({ label: 'LOC_UNIT_INFO_RANGE', value: Range });
      if (Combat > 0) rows.push({ label: 'LOC_COMBAT_PREVIEW_MELEE_STRENGTH', value: Combat });
      if (RangedCombat > 0) rows.push({ label: 'LOC_COMBAT_PREVIEW_RANGED_STRENGTH', value: RangedCombat });
      if (Bombard > 0) rows.push({ label: 'LOC_COMBAT_PREVIEW_BOMBARD_STRENGTH', value: Bombard });
    }
    rows.push({ label: 'LOC_PEDIA_SIDEBAR_UNIT_MOVE_RANGE', value: unit.moves }, { label: 'LOC_PEDIA_SIDEBAR_UNIT_SIGHT_RANGE', value: unit.sight });
    sidebar.push({ title: 'LOC_PEDIA_SIDEBAR_TRAITS', rows });
    if (unit.costs.length) sidebar.push({ title: 'LOC_UI_TECH_TREE_HEX_COST', rows: [
      ...unit.costs.map(cost => ({ label: 'LOC_TERM_BASE_COST', value: cost.Cost, icon: cost.YieldType })),
      ...(unit.maintenance === null ? [] : [{ label: 'LOC_UI_PRODUCTION_MAINTENANCE', value: unit.maintenance, icon: 'YIELD_GOLD' }]),
    ] });
    if (unit.requirements.length) sidebar.push({ title: 'LOC_PEDIA_SIDEBAR_REQUIRES', rows: unit.requirements.map(row => {
      const reqPage = pageFor(row.id);
      return { value: row.name, target: reqPage && reqPage.id !== entry.id ? civ7Path(reqPage) : undefined };
    }) });
  }
  return {
    title: civ7Title(localize, entry),
    subtitle: t(entry.subtitle),
    section: t(profile.sections.find(row => row.id === entry.section)?.name ?? null),
    chapters: entry.chapters.map(chapter => ({
      id: chapter.id, title: t(chapter.title), paragraphs: chapter.text.map(key => t(key)),
    })),
    portrait: entry.portrait,
    quote: entry.quote ? { text: t(entry.quote.text), author: t(entry.quote.author) } : null,
    sidebar: sidebar.map(box => ({
      title: t(box.title ?? null),
      rows: box.rows.map(row => {
        let target = row.target;
        if (!target && !row.icon) {
          const rawKey = typeof row.value === 'object' && row.value.args.length === 0
            ? row.value.key
            : typeof row.value === 'string' ? row.value : undefined;
          const matchedPage = rawKey ? targetByKey.get(rawKey) : undefined;
          if (matchedPage && matchedPage.id !== entry.id) target = civ7Path(matchedPage);
        }
        return {
          label: row.label === undefined ? '' : format(row.label),
          value: format(row.value),
          icon: row.icon,
          ...(target ? { target } : {}),
        };
      }),
    })),
  };
}

export function civ7BrowseView(profile: Civ7Profile, localize: Localizer, locale: string) {
  const t = civ7ViewText(localize);
  const collator = new Intl.Collator(locale);
  return profile.sections.filter(section => profile.pages.some(page => page.section === section.id)).map(section => {
    const groups = new Map<string | null, { path: string; name: string }[]>();
    const pages = profile.pages.filter(page => page.section === section.id)
      .sort((a, b) => a.sort - b.sort || collator.compare(civ7Title(localize, a, true), civ7Title(localize, b, true)));
    for (const page of pages) {
      const items = groups.get(page.group) ?? [];
      items.push({ path: civ7Path(page), name: civ7Title(localize, page, true) });
      groups.set(page.group, items);
    }
    const groupOrder = profile.groups
      .filter(group => group.section === section.id && groups.has(group.id))
      .map(group => ({ ...group, name: t(group.name) }))
      .sort((a, b) => a.sort - b.sort || collator.compare(a.name, b.name));
    const ungrouped = groups.get(null);
    return { id: section.id, name: t(section.name), groups: [
      ...(ungrouped ? [{ name: '', items: ungrouped }] : []),
      ...groupOrder.map(group => ({ name: group.name, items: groups.get(group.id)! })),
    ] };
  });
}
