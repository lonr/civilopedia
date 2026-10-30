import type {APIRoute} from 'astro';
import {getContent} from '../../lib/content';
export const GET:APIRoute=({params,redirect})=>getContent().locales.some(l=>l.slug===params.locale)?redirect(`/${params.locale}.xml`,301):new Response('Sitemap unavailable',{status:404});
