import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Window} from 'happy-dom';
import {loadProfiles} from '../src/lib/profiles.ts';
// Usage: node tools/smoke-worker.ts [origin] [--site https://canonical.example] [--check-headers] [--noindex] [--worker-preview]
// Without --site, require the build's optional SEO URLs to be disabled.
const args=process.argv.slice(2);
const origin=new URL(args.shift()??'http://localhost:4322').origin;
const localPreview=['localhost','127.0.0.1'].includes(new URL(origin).hostname);
const workerPreviewFlag=args.indexOf('--worker-preview');
if(workerPreviewFlag!==-1)args.splice(workerPreviewFlag,1);
const workerPreview=workerPreviewFlag!==-1;
const noindexFlag=args.indexOf('--noindex');
if(noindexFlag!==-1)args.splice(noindexFlag,1);
const noindex=noindexFlag!==-1;
const headerFlag=args.indexOf('--check-headers');
if(headerFlag!==-1)args.splice(headerFlag,1);
const checkHeaders=!localPreview || headerFlag!==-1;
assert.ok(!workerPreview||noindex,'--worker-preview requires --noindex; production checks retain custom 404 assertions.');
assert.ok(args.length===0 || (args.length===2 && args[0]==='--site'),'Usage: smoke-worker.ts [origin] [--site https://canonical.example] [--check-headers] [--noindex] [--worker-preview]');
const site=args[1]?new URL(args[1]):undefined;
if(site){
 assert.ok(['https:','http:'].includes(site.protocol),'Expected site must use HTTP(S)');
 assert.equal(site.pathname,'/','Expected site must be an origin without a path');
 assert.equal(site.search+site.hash+site.username+site.password,'','Expected site must not include query, fragment, or credentials');
}
const profiles=loadProfiles();
const data=profiles[0]!.content;
const expanded=profiles.length>1;
const window=new Window();
async function request(input:string|URL,init:RequestInit={}){
 return fetch(input,{...init,redirect:'manual',signal:AbortSignal.timeout(15_000)});
}
function checkSEO(html:string,path:string,localized=false){
 const document=window.document.implementation.createHTMLDocument();
 document.write(html);
 assert.equal(document.querySelector('meta[name="robots"]')?.getAttribute('content')==='noindex',noindex,`${path}: preview indexing`);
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
 ['/pl-PL/standard/IMPROVEMENTS/IMPROVEMENT_LUMBER_MILL/',200,'Tartak'],
 ['/bad/standard/',404,'could not be found'],
 ...(expanded?[
  ['/en-US/rise-and-fall/',200,'Rise and Fall'],
  ['/en-US/gathering-storm/UNITS/UNIT_MAYAN_HULCHE/',200,'Unit_Hulche256-'],
  ['/en-US/standard/LEADERS/LEADER_JULIUS_CAESAR/',200,'data-legacy-article'],
 ] as const:[['/en-US/gathering-storm/',404,'could not be found']] as const),
 ['/en-US/standard/UNITS/NO_SUCH_ENTRY/',404,'could not be found'],
 ...data.locales.map(locale=>[`/data/runtime/${locale.id}.json`,404,'could not be found'] as const),
 ['/data/translations/zh_Hans_CN.json',404,'could not be found'],
 ['/portraits/LEADER_QIN.png',404,'could not be found'],
 ['/images/game/Units32-c1d9f4107150.png',404,'could not be found'],
] as const){
 const response=await request(origin+path);const text=await response.text();
 assert.equal(response.status,status,`${path}: ${text.slice(0,300)}`);
 const previewFallback=workerPreview && status===404 && text.trim()==='Not found';
 assert.ok(previewFallback||text.includes(needle),`${path}: missing ${needle}`);
 if(status===404)assert.equal(response.headers.get('x-civilopedia-cache'),null);
 if(path==='/')checkSEO(text,path);
 console.log(`${status} ${path}`);
}
if(workerPreview){
 const response=await request(origin+'/404');
 assert.equal(response.status,200,'Custom 404 asset remains available on the branch Preview');
 assert.ok((await response.text()).includes('could not be found'),'Custom 404 asset content');
 console.log('Worker Preview mode: exact generic 404 fallbacks allowed; custom 404 asset verified separately.');
}
const url=origin+'/en-US/standard/UNITS/UNIT_WARRIOR/';
const first=await request(url),firstHtml=await first.text();
const second=await request(url),secondHtml=await second.text();
assert.equal(first.status,200,'Static article status');
assert.equal(second.status,200,'Repeated static article status');
assert.equal(secondHtml,firstHtml,'Repeated static article response');
assert.equal(first.headers.get('x-civilopedia-cache'),null,'Static articles do not use Worker cache middleware');
if(checkHeaders)assert.equal(first.headers.get('x-robots-tag'),noindex?'noindex':null,'Preview indexing response header');
if(checkHeaders)assert.equal(first.headers.get('cache-control'),'public, max-age=0, must-revalidate','Unversioned HTML must revalidate');
console.log('Repeatable static article response verified.');

for(const locale of data.locales){
 const response=await request(`${origin}/${locale.slug}/standard/UNITS/UNIT_WARRIOR/`);
 const html=await response.text();
 assert.equal(response.status,200);assert.ok(html.includes(`lang="${locale.slug}"`));
 checkSEO(html,`/${locale.slug}/standard/UNITS/UNIT_WARRIOR/`,true);
}
const builtAssets=new Set<string>();
for(const section of data.sections){
 const entry=data.entries.find(e=>e.section===section.id && e.id!=='INTRO')!;
 const response=await request(`${origin}/en-US/standard/${entry.section}/${entry.id}/`);
 assert.equal(response.status,200);const html=await response.text();
 checkSEO(html,`/en-US/standard/${entry.section}/${entry.id}/`,true);
 assert.ok(html.includes('entry-article'));assert.ok(!html.includes('__next'));
 for(const match of html.matchAll(/(?:src|href)="([^" ]*\/_astro\/[^" ]+)"/gu)){
  builtAssets.add(match[1]!);
 }
}
for(const path of builtAssets){
 const asset=await request(new URL(path,origin));assert.equal(asset.status,200,path);
 if(checkHeaders)assert.equal(asset.headers.get('cache-control'),'public, max-age=31536000, immutable',`${path}: browser cache policy`);
 await asset.arrayBuffer();
}
assert.ok([...builtAssets].some(path=>path.endsWith('.js')),'Missing generated JavaScript');
assert.ok([...builtAssets].some(path=>path.endsWith('.css')),'Missing generated CSS');
console.log('All 12 locale routes, 17 section article samples, and referenced JS/CSS assets verified.');

const imageUrls=new Set(profiles.flatMap(({directory,content})=>{
 const artwork=JSON.parse(readFileSync(`${directory}/ui-art.json`,'utf8')) as {icons:Record<string,Record<string,{src:string}>>;chrome:Record<string,string>};
 return [...Object.values(artwork.icons).flatMap(variants=>Object.values(variants).map(sprite=>sprite.src)),...Object.values(artwork.chrome),
  ...content.entries.flatMap(entry=>entry.portrait?[entry.portrait]:[])];
}));
for(const path of imageUrls){
 assert.match(path,/^\/images\/game\/.+-[0-9a-f]{12}\.webp$/u,'Long-lived artwork must use content-hashed filenames');
 const response=await request(origin+path);assert.equal(response.status,200,path);
 if(checkHeaders)assert.equal(response.headers.get('cache-control'),'public, max-age=31536000, immutable',`${path}: browser cache policy`);
 assert.ok(response.headers.get('content-type')?.includes('image/webp'),path);await response.arrayBuffer();
}
console.log(`${imageUrls.size} content-hashed images verified.${checkHeaders?' Immutable caching verified for images and generated JS/CSS.':' Browser cache headers skipped for Astro preview; use --check-headers with Wrangler.'}`);
for(const path of ['/en-US/standard/CONCEPTS/GOVT_1/','/en-US/standard/UNITS/UNIT_WARRIOR/']){
 const response=await request(origin+path);const html=await response.text();
 assert.ok(html.includes('chapter-navigation'));assert.ok(html.includes('data-theme="light"'));
 assert.ok(html.includes('/images/game/'));
 if(path.includes('UNIT_WARRIOR'))assert.ok(html.includes('game-portrait'));
}
console.log(`Game-style layout markup and ${imageUrls.size} published WebP atlases/chrome verified.`);

const nativePage=await (await request(origin+'/en-US/standard/UNITS/UNIT_WARRIOR/')).text();
for(const marker of ['data-search-input','data-search-results','data-language-switch','data-ruleset-switch','article-scroll','native-page-footer','<svg'])assert.ok(nativePage.includes(marker),`Missing native control: ${marker}`);
for(const {ruleset,content} of profiles)for(const locale of content.locales){
 const response=await request(`${origin}/data/catalogs/${ruleset}-${locale.id}.json`);
 assert.equal(response.status,200);
 const catalog=await response.json() as {ruleset:string;locale:string}[];
 assert.equal(catalog.length,content.entries.length);
 assert.ok(catalog.every(row=>row.ruleset===ruleset&&row.locale===locale.id));
 if(checkHeaders)assert.equal(response.headers.get('cache-control'),'public, max-age=0, must-revalidate','Unversioned search catalogs must revalidate');
}
console.log(`Native control markup, all ${profiles.length*data.locales.length} search catalogs, and fluid portrait SVG verified.`);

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
 assert.match(response.headers.get('content-type')??'',/(?:application|text)\/xml/u,`${path}: content type`);
 const document=new window.DOMParser().parseFromString(xml,'application/xml');
 assert.equal(document.querySelector('parsererror'),null,`${path}: XML parse error`);
 assert.equal(document.documentElement.localName,root,`${path}: XML root`);
 assert.equal(document.documentElement.getAttribute('xmlns'),'http://www.sitemaps.org/schemas/sitemap/0.9');
 const locations=[...document.querySelectorAll('loc')].map(node=>node.textContent);
 assert.equal(new Set(locations).size,locations.length,`${path}: duplicate URLs`);
 assert.deepEqual(locations.sort(),expected.sort(),`${path}: sitemap URLs`);
}
await sitemap('/sitemap.xml','sitemapindex',site?data.locales.map(locale=>new URL(`/${locale.slug}.xml`,site).href):[]);
for(const locale of data.locales){
 const paths=['/','/about/',...profiles.flatMap(({ruleset,content})=>{
  const base=`/${locale.slug}/${ruleset}/`;
  return [base,...content.sections.map(section=>base+encodeURIComponent(section.id)+'/'),
   ...content.entries.map(entry=>base+encodeURIComponent(entry.section)+'/'+encodeURIComponent(entry.id)+'/')];
 })];
 await sitemap(`/${locale.slug}.xml`,'urlset',site?paths.map(path=>new URL(path,site).href):[]);
 await sitemap(`/sitemaps/${locale.slug}.xml`,'urlset',site?paths.map(path=>new URL(path,site).href):[]);
}
for(const path of ['/invalid-locale.xml','/sitemaps/invalid-locale.xml','/sitemaps/sitemap.xml']){
 const invalidSitemap=await request(origin+path);
 await invalidSitemap.text();assert.equal(invalidSitemap.status,404,`Invalid sitemap: ${path}`);
}
console.log(site?`Canonical URLs, all language alternates, robots.txt, and all ${data.locales.length} locale sitemaps verified against ${site.origin}.`:'SEO-disabled build verified: no canonical/alternate URLs or robots sitemap declaration; all sitemaps return 404.');
await window.happyDOM.close();
console.log('Worker smoke checks passed.');
