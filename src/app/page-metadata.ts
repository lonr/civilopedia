import { pageDescription, pageTitle } from './localization';
import { href, pageLocale, profileFor, type Page } from './model';

export function pageMetadata(page: Page) {
  const { route, library } = page;
  const profile = route ? profileFor(library, route) : undefined;
  const site = !page.offline && page.status === 200 ? library.site : null;
  return {
    title: pageTitle(page),
    description: pageDescription(page),
    locale: pageLocale(page),
    noindex: library.noindex || page.offline || page.status !== 200 || profile?.status === 'pilot',
    canonical: site ? new URL(route ? href(route) : '/', site).href : null,
    alternates: site && route && profile ? profile.locales.map(({ id }) => ({
      locale: id, url: new URL(href({ ...route, locale: id }), site).href,
    })) : [],
  };
}

export function updatePageMetadata(page: Page) {
  const metadata = pageMetadata(page);
  document.title = metadata.title;
  document.documentElement.lang = metadata.locale;
  document.querySelector('meta[name="description"]')?.setAttribute('content', metadata.description);
  document.head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang], meta[name="robots"]').forEach(node => node.remove());
  if (metadata.noindex) {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.append(robots);
  }
  if (metadata.canonical) {
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = metadata.canonical;
    document.head.append(canonical);
  }
  for (const { locale, url } of metadata.alternates) {
    const alternate = document.createElement('link');
    alternate.rel = 'alternate';
    alternate.hreflang = locale;
    alternate.href = url;
    document.head.append(alternate);
  }
}
