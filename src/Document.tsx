import { getRequestEvent, HydrationScript, type JSX } from '@solidjs/web';
import { initialPage, href, profileFor, type Page } from './app/model';
import { pageDescription, pageTitle } from './app/localization';
export default function Document(props: { children: JSX.Element }) {
  const page = import.meta.env.SSR ? getRequestEvent()!.locals.page as Page : initialPage();
  const data = JSON.stringify(page).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  const canonical = page.library.site && !page.offline && page.status === 200 ? new URL(page.route ? href(page.route) : '/', page.library.site).href : null;
  return <html lang={page.route?.locale ?? 'en-US'}><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="theme-color" content="#14232a" />
    <title textContent={pageTitle(page)} /><meta name="description" content={pageDescription(page)} />
    {(page.library.noindex || page.offline || page.status !== 200 || page.route && profileFor(page.library, page.route)?.status === 'pilot') && <meta name="robots" content="noindex" />}
    {canonical && <link rel="canonical" href={canonical} />}
    {canonical && page.route && profileFor(page.library, page.route)?.locales.map(locale => <link rel="alternate" hreflang={locale.id} href={new URL(href({ ...page.route!, locale: locale.id }), page.library.site!).href} />)}
    <link rel="manifest" href="/manifest.webmanifest" /><link rel="icon" href="/icons/icon-192.png" />
    <HydrationScript />
  </head><body><script id="page-data" type="application/json" innerHTML={data} />{props.children}</body></html>;
}
