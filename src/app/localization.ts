import english from '../../data/shared/locales/en-US.json' with { type: 'json' };
import { plain, profileFor, type Library, type NativeUi, type Page, type Profile, type UiStrings } from './model.ts';

export function formatCount(template: string, count: number, locale = 'en-US'): string {
  return template.replace('{count}', new Intl.NumberFormat(locale).format(count));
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

export function pageHeading(page: Page, messages = pageMessages(page)): string {
  if (page.status === 404) return messages.unavailable;
  if (page.article) return page.article.title;
  if (page.route) {
    const profile = profileFor(page.library, page.route);
    const section = page.catalog?.sections.find(section => section.id === page.route!.section);
    if (section) return section.name;
    if (profile) return profileName(profile, page.route.locale);
  }
  return messages.welcome;
}

export function pageTitle(page: Page): string {
  const messages = pageMessages(page);
  return page.route || page.status === 404 ? `${plain(pageHeading(page, messages))} · ${messages.brand}` : messages.brand;
}

export function pageDescription(page: Page): string {
  const article = page.article;
  return article ? plain(article.chapters[0]?.paragraphs[0] ?? article.title).slice(0, 170) : pageMessages(page).metaDescription;
}
