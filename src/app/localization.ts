import english from '../../data/shared/locales/en-US.json' with { type: 'json' };
import { isIntroPath } from './chapter-overview.ts';
import { plain, profileFor, type AdjacentEntry, type Catalog, type Library, type NativeUi, type Page, type Profile, type UiStrings } from './model.ts';

export function formatCount(template: string, count: number, locale = 'en-US'): string {
  return template.replace('{count}', new Intl.NumberFormat(locale).format(count));
}

export function truncateDescription(text: string, maxLength = 160): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  const limit = maxLength - 1;
  const head = normalized.slice(0, limit);
  const next = normalized[limit] ?? '';
  if (!/[\s,;.!?、。，；：]/.test(next)) {
    let boundary = -1;
    for (let i = head.length - 1; i >= Math.max(20, limit - 40); i--) {
      if (/[\s,;.!?、。，；：]/.test(head[i])) {
        boundary = i;
        break;
      }
    }
    if (boundary > 0) {
      return head.slice(0, boundary).replace(/[\s,;:.、，；：-]+$/u, '') + '…';
    }
  }
  return head.replace(/[\s,;:.、，；：-]+$/u, '') + '…';
}

export function withNativeMessages(messages: UiStrings, native?: NativeUi): UiStrings {
  if (!native) return messages;
  return { ...messages, brand: native.brand || messages.brand, ruleset: native.ruleset || messages.ruleset };
}

export function pageMessages(page: Page): UiStrings {
  if (page.catalog?.messages) return { ...english.messages, ...page.catalog.messages };
  const { route, library } = page;
  const native = route ? profileFor(library, route)?.locales.find(option => option.id === route.locale)?.ui : undefined;
  return withNativeMessages(page.messages ?? english.messages, native);
}

export function profileName(profile: Profile, locale: string, style: 'full' | 'short' = 'full'): string {
  const option = profile.locales.find(option => option.id === locale);
  return (style === 'short' ? option?.shortProfileName : undefined) ?? option?.profileName ?? profile.name;
}

export function gameName(game: Library['games'][number], locale = 'en-US'): string {
  return game.names && Object.hasOwn(game.names, locale) ? game.names[locale] : game.name;
}

function routeContext(page: Page): string {
  const { route, library } = page;
  if (!route) return '';
  const game = library.games.find(row => row.id === route.game);
  const profile = profileFor(library, route);
  const gameLabel = game ? gameName(game, route.locale) : '';
  const editionLabel = profile ? profileName(profile, route.locale, 'short') : '';
  return gameLabel && editionLabel ? `${gameLabel} (${editionLabel})` : gameLabel || editionLabel;
}

export function pageHeading(page: Page, messages = pageMessages(page)): string {
  if (page.status === 404) return messages.unavailable;
  if (page.article) return page.article.title;
  if (page.route) {
    const profile = profileFor(page.library, page.route);
    const section = page.catalog?.sections.find(section => section.id === page.route!.section);
    if (section) return section.name;
    if (profile) return profileName(profile, page.route.locale);
  }
  return messages.brand;
}

export function qualifiedTitle(name: string, context: string): string {
  const heading = plain(name);
  const label = plain(context);
  return label && label !== heading ? `${label} — ${heading}` : heading;
}

function entryTitle(entry: AdjacentEntry, chapter: string, adjacent = false): string {
  if (entry.displayName) return entry.displayName;
  // Concepts uses its standalone intro for Getting Started. Its groups have their own introductions.
  if (entry.path.startsWith('concepts/')) {
    return adjacent || entry.path.endsWith('-1') ? qualifiedTitle(entry.name, entry.group) : plain(entry.name);
  }
  return isIntroPath(entry.path) ? qualifiedTitle(entry.name, plain(entry.group) || chapter) : plain(entry.name);
}

export function adjacentEntryName(entry: AdjacentEntry, catalog: Catalog | null): string {
  const sectionId = entry.path.split('/')[0];
  const section = catalog?.sections.find(section => section.id === sectionId);
  return entryTitle(entry, section?.name ?? '', true);
}

export function articleDisplayTitle(page: Page, messages = pageMessages(page)): string {
  const { article, route } = page;
  const name = pageHeading(page, messages);
  if (!article || !route) return plain(name);
  const section = page.catalog?.sections.find(section => section.id === route.section);
  const item = section?.items.find(item => item.path === article.path);
  return entryTitle({ path: article.path, name, group: item?.group ?? '', displayName: item?.displayName }, article.section);
}

export function pageTitle(page: Page): string {
  const messages = pageMessages(page);
  if (page.status === 404) return `${plain(pageHeading(page, messages))} · ${messages.brand}`;
  if (page.route) {
    const heading = articleDisplayTitle(page, messages);
    const parts = [heading];
    if (!page.article && page.route.section) parts.push(messages.articles);
    const context = routeContext(page);
    if (context) parts.push(context);
    parts.push(messages.brand);
    return parts.join(' · ');
  }
  return page.offline ? messages.brand : `${messages.brand} · ${messages.homeSubtitle}`;
}

export function pageDescription(page: Page): string {
  const messages = pageMessages(page);
  if (page.status !== 200 || page.offline || !page.route) return truncateDescription(messages.metaDescription, 160);
  const context = routeContext(page);
  if (page.article) {
    const prose = page.article.chapters.flatMap(chapter => chapter.paragraphs).map(plain).find(Boolean) ?? '';
    const factSnippets: string[] = [];
    for (const box of page.article.facts) {
      for (const row of box.rows) {
        if (row.kind === 'separator' || row.kind === 'header') continue;
        const snippet = row.links?.length
          ? row.links.map(link => plain(link.text)).filter(Boolean).join(', ')
          : row.value !== undefined
            ? [plain(row.text), plain(row.value)].filter(Boolean).join(': ')
            : plain(row.text);
        if (snippet) factSnippets.push(snippet);
        if (factSnippets.length >= 4) break;
      }
      if (factSnippets.length >= 4) break;
    }
    const factSummary = factSnippets.join(' · ');
    const quote = plain(page.article.quotes[0]?.text ?? '');
    if (prose.length >= 60) {
      const text = prose.length <= 125 && context ? `${prose} — ${context}` : context ? `${context} — ${prose}` : prose;
      return truncateDescription(text, 160);
    }
    if (prose.length > 0) {
      return truncateDescription([prose, context, factSummary || quote].filter(Boolean).join(' · '), 160);
    }
    return truncateDescription(`${plain(page.article.title)} — ${[plain(page.article.section), context, factSummary || quote].filter(Boolean).join(' · ')}`, 160);
  }
  const section = page.catalog?.sections.find(row => row.id === page.route!.section);
  const count = section ? formatCount(messages.articleCount, section.count, page.route.locale) : '';
  const summary = [plain(section?.name ?? ''), context, count].filter(Boolean).join(' · ');
  return truncateDescription(summary ? `${summary}. ${messages.metaDescription}` : messages.metaDescription, 160);
}
