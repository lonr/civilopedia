import type {APIRoute} from 'astro';
import {getContent,entryUrl,profiles,profileUrl} from '../lib/content';
// A dynamic endpoint allows builds without SITE_URL to omit every sitemap, including the index.
export const getStaticPaths=()=>import.meta.env.SITE
 ? ['sitemap',...getContent().locales.map(locale=>locale.slug)].map(locale=>({params:{locale}}))
 : [];
export const GET:APIRoute=({params,site})=>{
 const data=getContent(),locale=data.locales.find(l=>l.slug===params.locale);
 if(!site)return new Response('Sitemap unavailable',{status:404});
 if(params.locale==='sitemap')return new Response(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${data.locales.map(l=>`<sitemap><loc>${new URL(`/${l.slug}.xml`,site).href}</loc></sitemap>`).join('')}</sitemapindex>`,{headers:{'Content-Type':'application/xml; charset=utf-8'}});
 if(!locale)return new Response('Sitemap unavailable',{status:404});
 const paths=['/','/about/',...profiles.flatMap(({ruleset,content})=>[
  profileUrl(locale,ruleset),...content.sections.map(section=>profileUrl(locale,ruleset,section.id)),
  ...content.entries.map(entry=>entryUrl({...locale,ruleset},entry)),
 ])];
 const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
 return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(path=>`<url><loc>${escape(new URL(path,site).href)}</loc></url>`).join('')}</urlset>`,{headers:{'Content-Type':'application/xml; charset=utf-8'}});
};
