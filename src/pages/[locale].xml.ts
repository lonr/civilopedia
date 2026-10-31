import type {APIRoute} from 'astro';
import {getContent,entryUrl} from '../lib/content';
export const getStaticPaths=()=>getContent().locales.map(locale=>({params:{locale:locale.slug}}));
export const GET:APIRoute=({params,site})=>{
 const data=getContent(),locale=data.locales.find(l=>l.slug===params.locale);
 if(!site || !locale)return new Response('Sitemap unavailable',{status:404});
 const paths=['/','/about/',`/${locale.slug}/standard/`,...data.sections.map(s=>`/${locale.slug}/standard/${s.id}/`),...data.entries.map(e=>entryUrl(locale,e))];
 const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
 return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(path=>`<url><loc>${escape(new URL(path,site).href)}</loc></url>`).join('')}</urlset>`,{headers:{'Content-Type':'application/xml; charset=utf-8'}});
};
