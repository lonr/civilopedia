import { pageDescription, pageMessages, pageTitle, profileName } from './localization.ts';
import { articleHref, articlePath, homeHref, href, libraryLocales, pageLocale, plain, profileFor, type Page } from './model.ts';

function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}

export function canonicalPathFor(page: Page): string {
  const { route, library } = page;
  const locale = pageLocale(page);
  if (!route) return homeHref(locale);
  const primary = library.games.find(game => game.id === route.game)?.profiles[0]?.id;
  if (page.article?.canonical) {
    const canonical = page.article.canonical;
    const targetProfile = typeof canonical === 'object' ? canonical.profile : primary;
    if (targetProfile && targetProfile !== route.profile) {
      const target = typeof canonical === 'object'
        ? canonical.path ?? articlePath(route)
        : canonical === true ? articlePath(route) : canonical;
      return articleHref({ ...route, profile: targetProfile }, target);
    }
  }
  if (!route.id) {
    const sectionCanonical = page.catalog?.sections.find(section => section.id === route.section)?.canonical;
    if (sectionCanonical) {
      const targetProfile = typeof sectionCanonical === 'string' ? sectionCanonical : primary;
      if (targetProfile && targetProfile !== route.profile) {
        return href({ ...route, profile: targetProfile });
      }
    }
  }
  return href(route);
}

export function pageMetadata(page: Page) {
  const { route, library } = page;
  const profile = route ? profileFor(library, route) : undefined;
  const locale = pageLocale(page);
  const noindex = library.noindex || !!page.offline || page.status !== 200 || profile?.status === 'pilot';
  const site = !page.offline && page.status === 200 ? library.site : null;
  const title = pageTitle(page);
  const description = pageDescription(page);
  const selfPath = route ? href(route) : homeHref(locale);
  const canonicalPath = canonicalPathFor(page);
  const isSelfCanonical = canonicalPath === selfPath;
  const canonical = site ? new URL(canonicalPath, site).href : null;
  const alternateLocales = route && profile
    ? (route.id
        ? page.article?.alternateLocales
        : page.catalog?.sections.find(section => section.id === route.section)?.alternateLocales)
      ?? profile.locales.map(({ id }) => id)
    : [];
  const alternates = site && !noindex && isSelfCanonical
    ? route && profile
      ? [
          ...alternateLocales.map(id => ({ locale: id, url: new URL(href({ ...route, locale: id }), site).href })),
          ...(alternateLocales.includes('en-US')
            ? [{ locale: 'x-default', url: new URL(href({ ...route, locale: 'en-US' }), site).href }]
            : []),
        ]
      : !route
        ? [
            ...[...libraryLocales(library).keys()].map(id => ({ locale: id, url: new URL(homeHref(id), site).href })),
            { locale: 'x-default', url: new URL('/', site).href },
          ]
        : []
    : [];
  const heroPortrait = page.article?.portraitChoices?.[0] ?? page.article?.portrait;
  const preloadImage = page.status === 200 && heroPortrait ? heroPortrait.src : null;
  const standalonePortrait = page.article?.portrait && !page.article.portrait.cell ? page.article.portrait.src : null;
  const image = site ? new URL(standalonePortrait ?? '/social-preview.png', site).href : null;
  const siteName = pageMessages(page).brand;
  const ogType = page.article ? 'article' : 'website';
  const twitterCard = standalonePortrait ? 'summary' : 'summary_large_image';
  let jsonLd: string | null = null;
  if (site && !noindex && canonical) {
    if (!route) {
      jsonLd = serializeJsonLd({
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: siteName,
        alternateName: 'Civilopedia',
        url: canonical,
        inLanguage: locale,
        description,
      });
    } else if (profile) {
      const sectionName = plain(page.article?.section ?? page.catalog?.sections.find(section => section.id === route.section)?.name ?? profileName(profile, locale));
      const items = [
        { '@type': 'ListItem', position: 1, name: siteName, item: new URL(homeHref(locale), site).href },
        { '@type': 'ListItem', position: 2, name: sectionName, item: new URL(href({ ...route, id: '' }), site).href },
        ...(route.id && page.article ? [{ '@type': 'ListItem', position: 3, name: plain(page.article.title), item: new URL(selfPath, site).href }] : []),
      ];
      const breadcrumb = { '@type': 'BreadcrumbList', itemListElement: items };
      jsonLd = page.article
        ? serializeJsonLd({
            '@context': 'https://schema.org',
            '@graph': [
              breadcrumb,
              {
                '@type': 'Article',
                headline: plain(page.article.title),
                description,
                inLanguage: locale,
                url: canonical,
                mainEntityOfPage: canonical,
                isPartOf: { '@type': 'WebSite', name: siteName, url: new URL(homeHref(locale), site).href },
                ...(standalonePortrait && image ? { image } : {}),
              },
            ],
          })
        : serializeJsonLd({ '@context': 'https://schema.org', ...breadcrumb });
    }
  }
  return {
    title,
    description,
    locale,
    noindex,
    canonical,
    alternates,
    preloadImage,
    image,
    siteName,
    ogType,
    twitterCard,
    jsonLd,
  };
}

export function updatePageMetadata(page: Page) {
  const metadata = pageMetadata(page);
  document.title = metadata.title;
  document.documentElement.lang = metadata.locale;
  document.querySelector('meta[name="description"]')?.setAttribute('content', metadata.description);
  document.head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang], meta[name="robots"], meta[property^="og:"], meta[name^="twitter:"], script#structured-data').forEach(node => node.remove());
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
  const addMeta = (attr: 'property' | 'name', key: string, content: string) => {
    const meta = document.createElement('meta');
    meta.setAttribute(attr, key);
    meta.content = content;
    document.head.append(meta);
  };
  addMeta('property', 'og:site_name', metadata.siteName);
  addMeta('property', 'og:type', metadata.ogType);
  addMeta('property', 'og:title', metadata.title);
  addMeta('property', 'og:description', metadata.description);
  addMeta('property', 'og:locale', metadata.locale);
  if (metadata.canonical) addMeta('property', 'og:url', metadata.canonical);
  if (metadata.image) addMeta('property', 'og:image', metadata.image);
  addMeta('name', 'twitter:card', metadata.twitterCard);
  addMeta('name', 'twitter:title', metadata.title);
  addMeta('name', 'twitter:description', metadata.description);
  if (metadata.image) addMeta('name', 'twitter:image', metadata.image);
  if (metadata.jsonLd) {
    const script = document.createElement('script');
    script.id = 'structured-data';
    script.type = 'application/ld+json';
    script.textContent = metadata.jsonLd;
    document.head.append(script);
  }
}
