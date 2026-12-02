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
    <link rel="manifest" href="/manifest.webmanifest" /><link rel="icon" href="/icons/icon-192.png" />
    <HydrationScript />
  </head><body><script id="page-data" type="application/json" innerHTML={data} />{props.children}</body></html>;
}
