import {defineMiddleware} from 'astro:middleware';
import {cacheableRequest,cacheableResponse,cacheKey} from './lib/response-cache';
import {version as contentVersion} from '../data/runtime-version.json';
export const onRequest=defineMiddleware(async(context,next)=>{
 if(import.meta.env.DEV || !cacheableRequest(context.request))return next();
 const key=cacheKey(context.request,contentVersion);
 const cache=(caches as CacheStorage & {default:Cache}).default;
 const hit=await cache.match(key);
 if(hit){const response=new Response(hit.body,hit);response.headers.set('X-Civilopedia-Cache','HIT');return response;}
 const response=await next();
 if(!cacheableResponse(response))return response;
 const result=new Response(response.body,response);
 result.headers.set('Cache-Control','public, max-age=0, s-maxage=86400');
 result.headers.set('X-Civilopedia-Cache','MISS');
 context.locals.cfContext.waitUntil(cache.put(key,result.clone()).catch((error:unknown)=>console.error('HTML cache write failed',error)));
 return result;
});
