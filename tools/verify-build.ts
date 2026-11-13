import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,statSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,sep} from 'node:path';
import {Window} from 'happy-dom';
import {buildOptions} from './build-options.ts';
import {loadProfiles,readJSON} from '../src/lib/profiles.ts';
import {civ7Profiles,civ7Url} from '../src/lib/civ7.ts';
import {offlineManifestPath} from '../src/lib/offline-paths.ts';
import {packAssets,type OfflineManifest} from '../src/lib/offline-packs.ts';

type RouteEntry={section:string;id:string};
type BuildContent={ruleset?:string;locales:{id:string;slug:string}[];sections:{id:string}[];entries:RouteEntry[]};
type Options=ReturnType<typeof buildOptions> & {directory:string;content:BuildContent;profiles?:BuildContent[];legacyEntries?:RouteEntry[];includeCiv7?:boolean};
const immutable='public, max-age=31536000, immutable';
const xmlNamespace='http://www.sitemaps.org/schemas/sitemap/0.9';
const attribute=(tag:string,name:string)=>tag.match(new RegExp(`\\b${name}="([^"]*)"`,'u'))?.[1];
const entryPath=(locale:string,ruleset:string,entry:RouteEntry)=>`/${locale}/${ruleset}/${encodeURIComponent(entry.section)}/${encodeURIComponent(entry.id)}/`;
const htmlFile=(path:string)=>decodeURIComponent(path.slice(1))+'index.html';

export async function verifyBuild({directory,content,profiles=[content],legacyEntries=[],site,noindex,assetFileLimit,includeCiv7=false}:Options){
 const root=resolve(directory),files=new Set<string>();
 const rulesets=new Set(profiles.map(profile=>profile.ruleset??'standard'));
 let bytes=0,largestFileBytes=0;
 function walk(dir:string){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   const absolute=resolve(dir,entry.name),name=relative(root,absolute).split(sep).join('/');
   assert.ok(!entry.isSymbolicLink(),`Symlink in output: ${name}`);
   if(entry.isDirectory()){walk(absolute);continue;}
   assert.ok(!/(^|\/)(?:runtime|translations|server|\.git|\.env[^/]*|\.DS_Store)(\/|$)|(^|\/)_worker\.js$|\.(?:ts|astro|map)$/u.test(name),`Build-only or unexpected file published: ${name}`);
   assert.ok(!name.startsWith('data/') || name==='data/languages.json' || /^data\/catalogs\/(?:standard|rise-and-fall|gathering-storm)-[^/]+\.json$/u.test(name)||/^data\/offline\/(?:(?:rise-and-fall|gathering-storm)\/)?[\w-]+\.json$/u.test(name),`Build-only data published: ${name}`);
   const size=statSync(absolute).size;
   assert.ok(size<=25*1024*1024,`Asset exceeds 25 MiB: ${name}`);
   bytes+=size;largestFileBytes=Math.max(largestFileBytes,size);files.add(name);
  }
 }
 walk(root);
 assert.ok(files.size<=assetFileLimit,`Asset file budget exceeded: ${files.size} > ${assetFileLimit}`);
 const text=(file:string)=>readFileSync(resolve(root,file),'utf8');
 const expectedHTML=new Map([['index.html','/'],['about/index.html','/about/'],['404.html','/404/']]);
 const legacyPaths=new Set(content.locales.flatMap(locale=>legacyEntries.map(entry=>entryPath(locale.slug,'standard',entry))));
 const profilePaths=(profile:BuildContent,slug:string,legacy:RouteEntry[]=[])=>{
  const ruleset=profile.ruleset??'standard',overview=`/${slug}/${ruleset}/`;
  return [overview,...profile.sections.map(section=>overview+encodeURIComponent(section.id)+'/'),
   ...[...profile.entries,...legacy].map(entry=>entryPath(slug,ruleset,entry))];
 };
 for(const profile of profiles)for(const locale of profile.locales){
  const legacy=(profile.ruleset??'standard')==='standard'?legacyEntries:[];
  for(const path of profilePaths(profile,locale.slug,legacy))expectedHTML.set(htmlFile(path),path);
 }
 const civ7Alternates=new Map<string,{slug:string;path:string}[]>();
 if(includeCiv7)for(const profile of civ7Profiles){
  for(const article of [undefined,...profile.entries.keys()]){
   const alternates=profile.locales.map(locale=>({slug:locale.slug,path:civ7Url(locale.slug,profile.age,article)}));
   for(const {path} of alternates){
    expectedHTML.set(htmlFile(path),path);
    civ7Alternates.set(path,alternates);
   }
  }
 }
 assert.deepEqual([...files].filter(file=>file.endsWith('.html')&&file!=='offline.html').sort(),[...expectedHTML.keys()].sort(),'HTML route inventory differs from the snapshot');
 assert.ok(files.has('offline.html'),'Missing offline fallback');
 assert.match(text('offline.html'),/<meta name="robots" content="noindex">/u,'Offline fallback must not be indexed');
 assert.ok(files.has('sw.js'),'Missing service worker');
 assert.ok(!text('sw.js').includes('__VERSION__'),'Service worker version was not generated');
 const references=new Set<string>();
 for(const [file,path] of expectedHTML){
  const html=text(file),links=[...html.matchAll(/<link\b[^>]*>/gu)].map(match=>match[0]);
  const canonicals=links.filter(tag=>attribute(tag,'rel')==='canonical');
  assert.equal(canonicals.length,site?1:0,`${path}: canonical count`);
  if(site)assert.equal(attribute(canonicals[0]!,'href'),new URL(path,site).href,`${path}: canonical URL`);
  const localized=content.locales.some(locale=>path.startsWith(`/${locale.slug}/`));
  const alternates=links.filter(tag=>attribute(tag,'rel')==='alternate' && attribute(tag,'hreflang'));
  assert.equal(alternates.length,site?(civ7Alternates.get(path)?.length??(localized?content.locales.length:0)):0,`${path}: language alternate count`);
  if(localized&&profiles.length>1){
   const options=html.match(/<select[^>]*data-ruleset-switch[^>]*>(.*?)<\/select>/su)?.[1];
   assert.ok(options,`${path}: missing ruleset selector`);
   const destinations=[...options.matchAll(/<option[^>]*\bvalue="([^"]+)"/gu)].map(match=>match[1]!);
   assert.equal(destinations.length,rulesets.size,`${path}: ruleset destination count`);
   assert.deepEqual(new Set(destinations.map(url=>url.split('/')[2])),rulesets,`${path}: ruleset destinations`);
   for(const url of destinations){
    assert.equal(url.split('/')[1],path.split('/')[1],`${path}: ruleset switch changed language`);
    assert.ok(expectedHTML.has(htmlFile(url)),`${path}: missing switch destination ${url}`);
   }
  }
  if(site&&localized)for(const locale of content.locales){
   const matches=alternates.filter(tag=>attribute(tag,'hreflang')===locale.slug);
   assert.equal(matches.length,1,`${path}: alternate ${locale.slug}`);
   assert.equal(attribute(matches[0]!,'href'),new URL(`/${locale.slug}/${path.split('/').slice(2).join('/')}`,site).href,`${path}: alternate URL`);
  }
  if(site)for(const alternate of civ7Alternates.get(path)??[]){
   const tags=alternates.filter(tag=>attribute(tag,'hreflang')===alternate.slug);
   assert.equal(tags.length,1,`${path}: VII alternate ${alternate.slug}`);
   assert.equal(attribute(tags[0]!,'href'),new URL(alternate.path,site).href);
  }
  assert.equal(/<meta name="robots" content="noindex"\s*\/?\s*>/u.test(html),noindex||legacyPaths.has(path)||civ7Alternates.has(path),`${path}: preview indexing`);
  for(const match of html.matchAll(/(?:href|src)="(\/[^"<>]*)"/gu))references.add(match[1]!);
  for(const match of html.matchAll(/url\((?:&quot;|["'])?(\/[^)"'&]+)(?:&quot;|["'])?\)/gu))references.add(match[1]!);
 }
 const generated=[...files].filter(file=>file.startsWith('_astro/'));
 assert.ok(generated.some(file=>file.endsWith('.js')),'Missing generated JavaScript');
 assert.ok(generated.some(file=>file.endsWith('.css')),'Missing generated CSS');
 for(const file of generated){
  assert.match(file,/\.[A-Za-z0-9_-]{8,}\.(?:js|css)$/u,`Generated asset must be fingerprinted: ${file}`);
  if(file.endsWith('.css'))for(const match of text(file).matchAll(/url\(["']?([^()"']+)["']?\)/gu)){
   if(match[1]!.startsWith('/')||match[1]!.startsWith('.'))references.add(new URL(match[1]!,`https://build.invalid/${file}`).pathname);
  }
  if(file.endsWith('.js'))for(const match of text(file).matchAll(/\b(?:from|import(?:\s*\()?)\s*["']([^"']+)["']/gu)){
   if(match[1]!.startsWith('/')||match[1]!.startsWith('.'))references.add(new URL(match[1]!,`https://build.invalid/${file}`).pathname);
  }
 }
 for(const reference of references){
  if(reference.startsWith('//'))continue;
  const path=decodeURIComponent(new URL(reference,'https://build.invalid').pathname).slice(1);
  assert.ok(files.has(path)||files.has(path+'index.html')||path==='404/',`Missing referenced asset or route: ${reference}`);
 }
 for(const profile of profiles)for(const locale of profile.locales){
  const ruleset=profile.ruleset??'standard';
  const catalogPath=`/data/catalogs/${ruleset}-${locale.id}.json`;
  const catalog=JSON.parse(text(catalogPath.slice(1))) as {ruleset?:string;locale?:string;sectionId:string;pageId:string}[];
  assert.deepEqual(catalog.map(row=>`${row.sectionId}/${row.pageId}`).sort(),profile.entries.map(row=>`${row.section}/${row.id}`).sort(),`${ruleset}/${locale.id}: search catalog inventory`);
  if(profile.ruleset)assert.ok(catalog.every(row=>row.ruleset===ruleset&&row.locale===locale.id),'Search catalog scope');
  const manifest=JSON.parse(text(offlineManifestPath(ruleset,locale.id).slice(1))) as OfflineManifest;
  assert.equal(manifest.locale,locale.id,'Offline manifest locale');
  assert.equal(manifest.ruleset??'standard',ruleset,'Offline manifest ruleset');
  const workerVersion=text('sw.js').match(/const VERSION=['"]([^'"]+)['"]/)?.[1];
  assert.equal(manifest.version,workerVersion,'Offline manifest build version');
  const assets=packAssets(manifest);
  const pages=assets.filter(asset=>asset.url.startsWith(`/${locale.slug}/${ruleset}/`)).map(asset=>asset.url).sort();
  assert.deepEqual(pages,[...expectedHTML.values()].filter(path=>path.startsWith(`/${locale.slug}/${ruleset}/`)).sort(),'Offline page inventory');
  const urls=new Set(assets.map(asset=>asset.url));
  for(const required of ['/', '/offline.html',catalogPath,...generated.map(file=>'/'+file)])assert.ok(urls.has(required),`Missing offline dependency: ${required}`);
  for(const asset of assets){
   assert.ok(asset.url.startsWith('/')&&!asset.url.startsWith('//')&&!asset.url.includes('..'),'Invalid offline URL');
   const file=asset.url.endsWith('/')?htmlFile(asset.url):decodeURIComponent(asset.url.slice(1));
   assert.ok(files.has(file),`Offline asset missing: ${asset.url}`);
   const absolute=resolve(root,file);
   assert.equal(asset.bytes,statSync(absolute).size,`Offline size mismatch: ${asset.url}`);
   if(profile.ruleset&&!/^\/(?:_astro|images)\//u.test(asset.url)){
    assert.equal(asset.sha256,createHash('sha256').update(readFileSync(absolute)).digest('hex'),`Offline checksum mismatch: ${asset.url}`);
   }
  }
 }
 const headers=text('_headers');
 for(const pattern of ['/images/game/*','/_astro/*']){
  assert.ok(headers.includes(`${pattern}\n  Cache-Control: ${immutable}`),`Missing immutable caching for ${pattern}`);
 }
 assert.equal(headers.includes('X-Robots-Tag: noindex'),noindex,'Preview noindex header');
 assert.ok(!/^\/\*\s*\n\s*Cache-Control:.*immutable/mu.test(headers),'Unversioned HTML/JSON must revalidate');
 const robots=text('robots.txt');
 const sitemapLines=robots.split('\n').filter(line=>line.startsWith('Sitemap:'));
 assert.deepEqual(sitemapLines,site?[`Sitemap: ${new URL('/sitemap.xml',site).href}`]:[],'robots.txt sitemap URL');
 const expectedXML=site?['sitemap.xml',...content.locales.flatMap(locale=>[`${locale.slug}.xml`,`sitemaps/${locale.slug}.xml`])]:[];
 assert.deepEqual([...files].filter(file=>file.endsWith('.xml')).sort(),expectedXML.sort(),'Sitemap file inventory');
 const window=new Window();
 try{
  function sitemap(file:string,rootName:string,paths:string[]){
   const xml=text(file);
   assert.match(xml,/^<\?xml\s/u,`${file}: expected XML, not an HTML refresh document`);
   const document=new window.DOMParser().parseFromString(xml,'application/xml');
   assert.equal(document.querySelector('parsererror'),null,`${file}: invalid XML`);
   assert.equal(document.documentElement.localName,rootName,`${file}: XML root`);
   assert.equal(document.documentElement.getAttribute('xmlns'),xmlNamespace,`${file}: XML namespace`);
   const actual=[...document.querySelectorAll('loc')].map(node=>node.textContent).sort();
   assert.deepEqual(actual,paths.map(path=>new URL(path,site!).href).sort(),`${file}: sitemap URL inventory`);
  }
  if(site){
   sitemap('sitemap.xml','sitemapindex',content.locales.map(locale=>`/${locale.slug}.xml`));
   for(const locale of content.locales){
    const paths=['/','/about/',...profiles.flatMap(profile=>profilePaths(profile,locale.slug))];
    sitemap(`${locale.slug}.xml`,'urlset',paths);
    sitemap(`sitemaps/${locale.slug}.xml`,'urlset',paths);
   }
  }
 }finally{await window.happyDOM.close();}
 return {files:files.size,htmlPages:expectedHTML.size,sitemaps:expectedXML.length,bytes,largestFileBytes,assetFileLimit,remainingFiles:assetFileLimit-files.size,site:site?.origin??null,noindex};
}

if(import.meta.main){
 const registry=loadProfiles();
 const standard=registry[0]!;
 const legacyEntries=registry.length===1?[]:readJSON<{entries:(RouteEntry&{key:string})[]}>('data/content.json').entries.filter(entry=>!standard.entries.has(entry.key));
 const report=await verifyBuild({directory:process.argv[2]??'dist',includeCiv7:true,content:standard.content,profiles:registry.map(profile=>profile.content),legacyEntries,...buildOptions(process.env)});
 mkdirSync('artifacts',{recursive:true});
 writeFileSync('artifacts/build-report.json',JSON.stringify(report,null,2)+'\n');
 console.log(`Build verified: ${report.htmlPages} HTML pages, ${report.sitemaps} sitemaps, ${report.files}/${report.assetFileLimit} files, ${(report.bytes/1024/1024).toFixed(1)} MiB. ${report.remainingFiles} files remain in the asset budget.`);
 console.log('Report: artifacts/build-report.json');
}
