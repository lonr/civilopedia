import { getRequestEvent, HydrationScript, type JSX } from '@solidjs/web';
import { initialPage, type Page } from './app/model';
import { pageMetadata } from './app/page-metadata';
export default function Document(props: { children: JSX.Element }) {
  const page = import.meta.env.SSR ? getRequestEvent()!.locals.page as Page : initialPage();
  const data = JSON.stringify(page).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  const metadata = pageMetadata(page);
  return <html lang={metadata.locale}><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="theme-color" content="#061A2D" />
    <title textContent={metadata.title} /><meta name="description" content={metadata.description} />
    {metadata.noindex && <meta name="robots" content="noindex" />}
    {metadata.canonical && <link rel="canonical" href={metadata.canonical} />}
    {metadata.alternates.map(({ locale, url }) => <link rel="alternate" hreflang={locale} href={url} />)}
    {metadata.preloadImage && <link rel="preload" as="image" href={metadata.preloadImage} fetchpriority="high" />}
    <meta property="og:site_name" content={metadata.siteName} /><meta property="og:type" content={metadata.ogType} />
    <meta property="og:title" content={metadata.title} /><meta property="og:description" content={metadata.description} />
    <meta property="og:locale" content={metadata.locale} />
    {metadata.canonical && <meta property="og:url" content={metadata.canonical} />}
    {metadata.image && <meta property="og:image" content={metadata.image} />}
    <meta name="twitter:card" content={metadata.twitterCard} />
    <meta name="twitter:title" content={metadata.title} /><meta name="twitter:description" content={metadata.description} />
    {metadata.image && <meta name="twitter:image" content={metadata.image} />}
    {metadata.jsonLd && <script id="structured-data" type="application/ld+json" innerHTML={metadata.jsonLd} />}
    <link rel="manifest" href="/manifest.webmanifest" /><link rel="icon" href="/icons/icon-192.png" /><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <HydrationScript />
  </head><body><script id="page-data" type="application/json" innerHTML={data} />{props.children}</body></html>;
}
