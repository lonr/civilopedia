import { getRequestEvent, HydrationScript, type JSX } from '@solidjs/web';
import { initialPage, type Page } from './app/model';
import { serialize, snapshot } from './app/page-data';
import { pageMetadata } from './app/page-metadata';
const pwaLaunchGuard = "(()=>{try{if(location.pathname!=='/')return;const p=new URLSearchParams(location.search);if(p.get('source')!=='pwa')return;const g=p.get('game');const ok=g?p.size===2&&/^[567]$/.test(g):p.size===1&&/^\\/civilization\\/[567](?:\\/[a-zA-Z0-9-]+){4}\\/$/.test(localStorage.getItem('civilopedia:last-page')??localStorage.getItem('civilopedia:last-article')??'');if(ok)document.documentElement.dataset.pwaLaunch=''}catch{}})()";
export default function Document(props: { children: JSX.Element }) {
  const page = import.meta.env.SSR ? getRequestEvent()!.locals.page as Page : initialPage();
  const initial = snapshot(page);
  const data = serialize(initial);
  const metadata = pageMetadata(page);
  return <html lang={metadata.locale}><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="theme-color" content="#061A2D" />
    {!page.route && !page.homeLocale && <script innerHTML={pwaLaunchGuard} />}
    {'libraryPath' in initial && <link rel="preload" as="fetch" href={initial.libraryPath} crossorigin="anonymous" />}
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
