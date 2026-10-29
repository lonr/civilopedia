import type {APIRoute} from 'astro';
import {getContent} from '../lib/content';
export const GET:APIRoute=({site})=>{
 if(!site)return new Response('Set SITE_URL at build time to enable sitemaps.',{status:404});
 return new Response(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${getContent().locales.map(l=>`<sitemap><loc>${new URL(`/sitemaps/${l.slug}.xml`,site).href}</loc></sitemap>`).join('')}</sitemapindex>`,{headers:{'Content-Type':'application/xml; charset=utf-8'}});
};
