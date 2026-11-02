import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,relative,sep} from 'node:path';
import {Window} from 'happy-dom';
import {buildOptions} from './build-options.ts';
import {packAssets,type OfflineManifest} from '../src/lib/offline-packs.ts';

type BuildContent={locales:{id:string;slug:string}[];sections:{id:string}[];entries:{section:string;id:string}[]};
type Options=ReturnType<typeof buildOptions> & {directory:string;content:BuildContent};
const immutable='public, max-age=31536000, immutable';
const xmlNamespace='http://www.sitemaps.org/schemas/sitemap/0.9';
const attribute=(tag:string,name:string)=>tag.match(new RegExp(`\\b${name}="([^"]*)"`,'u'))?.[1];
const entryPath=(locale:string,entry:{section:string;id:string})=>`/${locale}/standard/${encodeURIComponent(entry.section)}/${encodeURIComponent(entry.id)}/`;
const htmlFile=(path:string)=>path.slice(1)+'index.html';

export async function verifyBuild({directory,content,site,noindex,assetFileLimit}:Options){
 const root=resolve(directory),files=new Set<string>();
 let bytes=0,largestFileBytes=0;
 function walk(dir:string){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   const absolute=resolve(dir,entry.name),name=relative(root,absolute).split(sep).join('/');
   assert.ok(!entry.isSymbolicLink(),`Symlink in output: ${name}`);
   if(entry.isDirectory()){walk(absolute);continue;}
   assert.ok(!/(^|\/)(?:runtime|translations|server|\.git|\.env[^/]*|\.DS_Store)(\/|$)|(^|\/)_worker\.js$|\.(?:ts|astro|map)$/u.test(name),`Build-only or unexpected file published: ${name}`);
   assert.ok(!name.startsWith('data/') || name==='data/languages.json' || /^data\/catalogs\/standard-[^/]+\.json$/u.test(name)||/^data\/offline\/[\w-]+\.json$/u.test(name),`Build-only data published: ${name}`);
   const size=statSync(absolute).size;
   assert.ok(size<=25*1024*1024,`Asset exceeds 25 MiB: ${name}`);
   bytes+=size;largestFileBytes=Math.max(largestFileBytes,size);files.add(name);
  }
 }
 walk(root);
 assert.ok(files.size<=assetFileLimit,`Asset file budget exceeded: ${files.size} > ${assetFileLimit}`);
 const text=(file:string)=>readFileSync(resolve(root,file),'utf8');
 const expectedHTML=new Map([['index.html','/'],['about/index.html','/about/'],['404.html','/404/']]);
 for(const locale of content.locales){
  const overview=`/${locale.slug}/standard/`;
  expectedHTML.set(htmlFile(overview),overview);
  for(const section of content.sections){
   const path=overview+section.id+'/';expectedHTML.set(htmlFile(path),path);
  }
  for(const entry of content.entries){
   const path=entryPath(locale.slug,entry);expectedHTML.set(htmlFile(path),path);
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
  assert.equal(alternates.length,site&&localized?content.locales.length:0,`${path}: language alternate count`);
  if(site&&localized)for(const locale of content.locales){
   const matches=alternates.filter(tag=>attribute(tag,'hreflang')===locale.slug);
   assert.equal(matches.length,1,`${path}: alternate ${locale.slug}`);
   assert.equal(attribute(matches[0]!,'href'),new URL(`/${locale.slug}/${path.split('/').slice(2).join('/')}`,site).href,`${path}: alternate URL`);
  }
  assert.equal(/<meta name="robots" content="noindex"\s*\/?\s*>/u.test(html),noindex,`${path}: preview indexing`);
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
 for(const locale of content.locales){
  const catalog=JSON.parse(text(`data/catalogs/standard-${locale.id}.json`)) as {sectionId:string;pageId:string}[];
  assert.deepEqual(catalog.map(row=>`${row.sectionId}/${row.pageId}`).sort(),content.entries.map(row=>`${row.section}/${row.id}`).sort(),`${locale.id}: search catalog inventory`);
  const manifest=JSON.parse(text(`data/offline/${locale.id}.json`)) as OfflineManifest;
  assert.equal(manifest.locale,locale.id,'Offline manifest locale');
  const workerVersion=text('sw.js').match(/const VERSION=['"]([^'"]+)['"]/)?.[1];
  assert.equal(manifest.version,workerVersion,'Offline manifest build version');
  const assets=packAssets(manifest);
  const pages=assets.filter(asset=>asset.url.startsWith(`/${locale.slug}/standard/`)).map(asset=>asset.url).sort();
  assert.deepEqual(pages,[...expectedHTML.values()].filter(path=>path.startsWith(`/${locale.slug}/standard/`)).sort(),'Offline page inventory');
  const urls=new Set(assets.map(asset=>asset.url));
  for(const required of ['/', '/offline.html',`/data/catalogs/standard-${locale.id}.json`,...generated.map(file=>'/'+file)])assert.ok(urls.has(required),`Missing offline dependency: ${required}`);
  for(const asset of assets){
   assert.ok(asset.url.startsWith('/')&&!asset.url.startsWith('//')&&!asset.url.includes('..'),'Invalid offline URL');
   const file=asset.url.endsWith('/')?htmlFile(asset.url):asset.url.slice(1);
   assert.ok(files.has(file),`Offline asset missing: ${asset.url}`);
   assert.equal(asset.bytes,statSync(resolve(root,file)).size,`Offline size mismatch: ${asset.url}`);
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
    const paths=['/','/about/',`/${locale.slug}/standard/`,...content.sections.map(section=>`/${locale.slug}/standard/${section.id}/`),...content.entries.map(entry=>entryPath(locale.slug,entry))];
    sitemap(`${locale.slug}.xml`,'urlset',paths);
    sitemap(`sitemaps/${locale.slug}.xml`,'urlset',paths);
   }
  }
 }finally{await window.happyDOM.close();}
 return {files:files.size,htmlPages:expectedHTML.size,sitemaps:expectedXML.length,bytes,largestFileBytes,assetFileLimit,remainingFiles:assetFileLimit-files.size,site:site?.origin??null,noindex};
}

if(import.meta.main){
 const report=await verifyBuild({directory:'dist',content:JSON.parse(readFileSync('data/content.json','utf8')),...buildOptions(process.env)});
 mkdirSync('artifacts',{recursive:true});
 writeFileSync('artifacts/build-report.json',JSON.stringify(report,null,2)+'\n');
 console.log(`Build verified: ${report.htmlPages} HTML pages, ${report.sitemaps} sitemaps, ${report.files}/${report.assetFileLimit} files, ${(report.bytes/1024/1024).toFixed(1)} MiB. ${report.remainingFiles} files remain in the asset budget.`);
 console.log('Report: artifacts/build-report.json');
}
