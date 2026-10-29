import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Window} from 'happy-dom';
import {setTimeout as delay} from 'node:timers/promises';
import type {ContentData} from '../src/lib/content-types.ts';
// Usage: node tools/smoke-worker.ts [origin] [--site https://canonical.example]
// Without --site, require the build's optional SEO URLs to be disabled.
const args=process.argv.slice(2);
const origin=new URL(args.shift()??'http://localhost:4322').origin;
assert.ok(args.length===0 || (args.length===2 && args[0]==='--site'),'Usage: smoke-worker.ts [origin] [--site https://canonical.example]');
const site=args[1]?new URL(args[1]):undefined;
if(site){
 assert.ok(['https:','http:'].includes(site.protocol),'Expected site must use HTTP(S)');
 assert.equal(site.pathname,'/','Expected site must be an origin without a path');
 assert.equal(site.search+site.hash+site.username+site.password,'','Expected site must not include query, fragment, or credentials');
}
const data:ContentData=JSON.parse(readFileSync('data/content.json','utf8'));
const window=new Window();
async function request(input:string|URL,init:RequestInit={}){
 return fetch(input,{...init,redirect:'manual',signal:AbortSignal.timeout(15_000)});
}
function checkSEO(html:string,path:string,localized=false){
 const document=window.document.implementation.createHTMLDocument();
 document.write(html);
 const canonicals=document.querySelectorAll('link[rel="canonical"]');
 const alternates=[...document.querySelectorAll('link[rel="alternate"][hreflang]')];
 assert.equal(canonicals.length,site?1:0,`${path}: canonical count`);
 if(site)assert.equal(canonicals[0]!.getAttribute('href'),new URL(path,site).href,`${path}: canonical URL`);
 assert.equal(alternates.length,site&&localized?data.locales.length:0,`${path}: language alternate count`);
 if(site&&localized){
  const suffix=path.split('/').slice(2).join('/');
  for(const locale of data.locales){
   const matches=alternates.filter(link=>link.getAttribute('hreflang')===locale.slug);
   assert.equal(matches.length,1,`${path}: alternate ${locale.slug}`);
   assert.equal(matches[0]!.getAttribute('href'),new URL(`/${locale.slug}/${suffix}`,site).href,`${path}: alternate URL ${locale.slug}`);
  }
 }
}

for(const [path,status,needle] of [
 ['/',200,'Choose a language'],
 ['/en-US/standard/',200,'Knowledge shapes civilization.'],
 ['/en-US/standard/UNITS/',200,'Warrior'],
 ['/en-US/standard/UNITS/UNIT_WARRIOR/',200,'Warrior'],
 ['/zh-Hans-CN/standard/UNITS/UNIT_WARRIOR/',200,'勇士'],
 ['/fr-FR/standard/UNITS/UNIT_WARRIOR/',200,'Guerrier'],
 ['/bad/standard/',404,'could not be found'],
 ['/en-US/gathering-storm/',404,'could not be found'],
 ['/en-US/standard/UNITS/NO_SUCH_ENTRY/',404,'could not be found'],
 ['/data/runtime/en_US.json',200,'LOC_'],
 ['/data/translations/zh_Hans_CN.json',404,'could not be found'],
 ['/portraits/LEADER_QIN.png',404,'could not be found'],
 ['/images/game/Units32-c1d9f4107150.png',404,'could not be found'],
] as const){
 const response=await request(origin+path);const text=await response.text();
 assert.equal(response.status,status,`${path}: ${text.slice(0,300)}`);assert.ok(text.includes(needle),`${path}: missing ${needle}`);
 if(status===404)assert.equal(response.headers.get('x-civilopedia-cache'),null);
 if(path==='/')checkSEO(text,path);
 console.log(`${status} ${path}`);
}
const url=origin+'/en-US/standard/UNITS/UNIT_WARRIOR/';
let cacheHit=false;
for(let attempt=0;attempt<20;attempt++){
 const response=await request(url);await response.text();
 assert.equal(response.status,200,'Cached article status');
 const state=response.headers.get('x-civilopedia-cache');
 assert.ok(state==='MISS'||state==='HIT',`Expected cache MISS/HIT, received ${state}`);
 assert.match(response.headers.get('cache-control')??'',/s-maxage=86400/u);
 if(state==='HIT'){cacheHit=true;break;}
 await delay(250); // cache.put runs asynchronously through waitUntil.
}
assert.ok(cacheHit,'Article did not become a cache HIT within 20 requests');
for(const [label,target,init] of [
 ['query',url+'?verify=1',{}],
 ['cookie',url,{headers:{Cookie:'smoke=1'}}],
 ['authorization',url,{headers:{Authorization:'Bearer smoke-test'}}],
] as const){
 const response=await request(target,init);await response.text();
 assert.equal(response.status,200,`${label}: bypass status`);
 assert.equal(response.headers.get('x-civilopedia-cache'),null,`${label}: should bypass shared cache`);
}
console.log('Cache HIT and query/cookie/authorization bypass verified.');

for(const locale of data.locales){
 const response=await request(`${origin}/${locale.slug}/standard/UNITS/UNIT_WARRIOR/`);
 const html=await response.text();
 assert.equal(response.status,200);assert.ok(html.includes(`lang="${locale.slug}"`));
 checkSEO(html,`/${locale.slug}/standard/UNITS/UNIT_WARRIOR/`,true);
}
for(const section of data.sections){
 const entry=data.entries.find(e=>e.section===section.id && e.id!=='INTRO')!;
 const response=await request(`${origin}/en-US/standard/${entry.section}/${entry.id}/`);
 assert.equal(response.status,200);const html=await response.text();
 checkSEO(html,`/en-US/standard/${entry.section}/${entry.id}/`,true);
 assert.ok(html.includes('entry-article'));assert.ok(!html.includes('__next'));
 for(const match of html.matchAll(/(?:src|href)="([^" ]*\/_astro\/[^" ]+)"/gu)){
  const asset=await request(new URL(match[1]!,origin));assert.equal(asset.status,200);await asset.arrayBuffer();
 }
}
console.log('All 12 locale routes, 17 section article samples, and referenced JS/CSS assets verified.');

const artwork:{icons:Record<string,Record<string,{src:string}>>;chrome:Record<string,string>}=JSON.parse(readFileSync('data/ui-art.json','utf8'));
const imageUrls=new Set([...Object.values(artwork.icons).flatMap(variants=>Object.values(variants).map(sprite=>sprite.src)),...Object.values(artwork.chrome)]);
for(const path of imageUrls){
 assert.match(path,/^\/images\/game\/.+-[0-9a-f]{12}\.webp$/u,'Long-lived artwork must use content-hashed filenames');
 const response=await request(origin+path);assert.equal(response.status,200,path);
 assert.equal(response.headers.get('cache-control'),'public, max-age=31536000, immutable',`${path}: browser cache policy`);
 assert.ok(response.headers.get('content-type')?.includes('image/webp'),path);await response.arrayBuffer();
}
console.log(`${imageUrls.size} content-hashed images and one-year immutable browser caching verified.`);
for(const path of ['/en-US/standard/CONCEPTS/GOVT_1/','/en-US/standard/UNITS/UNIT_WARRIOR/']){
 const response=await request(origin+path);const html=await response.text();
 assert.ok(html.includes('chapter-navigation'));assert.ok(html.includes('data-theme="light"'));
 assert.ok(html.includes('/images/game/'));
 if(path.includes('UNIT_WARRIOR'))assert.ok(html.includes('game-portrait'));
}
console.log(`Game-style layout markup and ${imageUrls.size} published WebP atlases/chrome verified.`);

const nativePage=await (await request(origin+'/en-US/standard/UNITS/UNIT_WARRIOR/')).text();
for(const marker of ['data-search-input','data-search-results','data-history-back','data-history-forward','data-access-history','data-entry-group','article-scroll','native-page-footer','<svg'])assert.ok(nativePage.includes(marker),`Missing native control: ${marker}`);
for(const locale of data.locales){
 const response=await request(`${origin}/data/catalogs/standard-${locale.id}.json`);
 assert.equal(response.status,200);assert.equal((await response.json() as unknown[]).length,data.entries.length);
}
console.log('Native control markup, all 12 search catalogs, and fluid portrait SVG verified.');

const robots=await request(origin+'/robots.txt');
assert.equal(robots.status,200,'robots.txt status');
assert.match(robots.headers.get('content-type')??'',/text\/plain/u);
const robotsText=await robots.text();
assert.match(robotsText,/^User-agent: \*$/mu);
assert.match(robotsText,/^Allow: \/$/mu);
const sitemapLines=robotsText.split('\n').filter(line=>line.startsWith('Sitemap:'));
assert.deepEqual(sitemapLines,site?[`Sitemap: ${new URL('/sitemap.xml',site).href}`]:[],'robots.txt sitemap URL');

async function sitemap(path:string,root:string,expected:string[]){
 const response=await request(origin+path);
 const xml=await response.text();
 assert.equal(response.status,site?200:404,`${path}: sitemap status`);
 if(!site)return;
 assert.match(response.headers.get('content-type')??'',/application\/xml/u,`${path}: content type`);
 const document=new window.DOMParser().parseFromString(xml,'application/xml');
 assert.equal(document.querySelector('parsererror'),null,`${path}: XML parse error`);
 assert.equal(document.documentElement.localName,root,`${path}: XML root`);
 assert.equal(document.documentElement.getAttribute('xmlns'),'http://www.sitemaps.org/schemas/sitemap/0.9');
 const locations=[...document.querySelectorAll('loc')].map(node=>node.textContent);
 assert.equal(new Set(locations).size,locations.length,`${path}: duplicate URLs`);
 assert.deepEqual(locations.sort(),expected.sort(),`${path}: sitemap URLs`);
}
await sitemap('/sitemap.xml','sitemapindex',site?data.locales.map(locale=>new URL(`/sitemaps/${locale.slug}.xml`,site).href):[]);
for(const locale of data.locales){
 const paths=[`/${locale.slug}/standard/`,...data.sections.map(section=>`/${locale.slug}/standard/${section.id}/`),...data.entries.map(entry=>`/${locale.slug}/standard/${encodeURIComponent(entry.section)}/${encodeURIComponent(entry.id)}/`)];
 await sitemap(`/sitemaps/${locale.slug}.xml`,'urlset',site?paths.map(path=>new URL(path,site).href):[]);
}
const invalidSitemap=await request(origin+'/sitemaps/invalid-locale.xml');
await invalidSitemap.text();assert.equal(invalidSitemap.status,404,'Invalid locale sitemap');
console.log(site?`Canonical URLs, all language alternates, robots.txt, and all ${data.locales.length} locale sitemaps verified against ${site.origin}.`:'SEO-disabled build verified: no canonical/alternate URLs or robots sitemap declaration; all sitemaps return 404.');
await window.happyDOM.close();
console.log('Worker smoke checks passed.');
