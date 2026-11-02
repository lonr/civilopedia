import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,truncateSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {buildOptions} from '../tools/build-options.ts';
import {verifyBuild} from '../tools/verify-build.ts';

function fixture(site?:URL,noindex=false){
 const directory=mkdtempSync(join(tmpdir(),'civilopedia-build-'));
 const content={locales:[{id:'en_US',slug:'en-US'}],sections:[{id:'UNITS'}],entries:[{section:'UNITS',id:'UNIT_WARRIOR'}]};
 const put=(name:string,bytes:string)=>{const file=join(directory,name);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,bytes);};
 const routes=[['index.html','/'],['about/index.html','/about/'],['404.html','/404/'],['en-US/standard/index.html','/en-US/standard/'],['en-US/standard/UNITS/index.html','/en-US/standard/UNITS/'],['en-US/standard/UNITS/UNIT_WARRIOR/index.html','/en-US/standard/UNITS/UNIT_WARRIOR/']];
 for(const [file,path] of routes){
  const seo=site?`<link rel="canonical" href="${new URL(path!,site).href}">${path!.startsWith('/en-US/')?`<link rel="alternate" hreflang="en-US" href="${new URL(path!,site).href}">`:''}`:'';
  put(file!,`<!doctype html><html><head>${seo}${noindex?'<meta name="robots" content="noindex">':''}<link rel="stylesheet" href="/_astro/test.12345678.css"></head><body><img src="/images/game/test-123456789abc.webp"><script src="/_astro/test.12345678.js"></script></body></html>`);
 }
 put('offline.html','<meta name="robots" content="noindex">');
 put('sw.js','const VERSION="test";');
 put('_astro/test.12345678.css','body{background:url(/images/game/test-123456789abc.webp)}');
 put('_astro/test.12345678.js','console.log("test");');
 put('images/game/test-123456789abc.webp','image');
 put('data/catalogs/standard-en_US.json',JSON.stringify([{sectionId:'UNITS',pageId:'UNIT_WARRIOR'}]));
 const offlineAsset=(url:string)=>({url,bytes:statSync(join(directory,url.endsWith('/')?url+'index.html':url)).size});
 put('data/offline/en_US.json',JSON.stringify({version:'test',locale:'en_US',assets:['/','/offline.html','/en-US/standard/','/data/catalogs/standard-en_US.json','/_astro/test.12345678.css','/_astro/test.12345678.js','/en-US/standard/UNITS/','/en-US/standard/UNITS/UNIT_WARRIOR/'].map(offlineAsset)}));
 put('_headers','/images/game/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/_astro/*\n  Cache-Control: public, max-age=31536000, immutable\n'+(noindex?'\n/*\n  X-Robots-Tag: noindex\n':''));
 put('robots.txt',`User-agent: *\nAllow: /\n${site?`Sitemap: ${new URL('/sitemap.xml',site).href}\n`:''}`);
 if(site){
  const xml=(root:string,paths:string[],tag:string)=>`<?xml version="1.0"?><${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(path=>`<${tag}><loc>${new URL(path,site).href}</loc></${tag}>`).join('')}</${root}>`;
  put('sitemap.xml',xml('sitemapindex',['/en-US.xml'],'sitemap'));
  const localeXML=xml('urlset',routes.filter(([file])=>file!=='404.html').map(([,path])=>path!),'url');
  put('en-US.xml',localeXML);put('sitemaps/en-US.xml',localeXML);
 }
 return {options:{directory,content,site,noindex,assetFileLimit:20000},put,cleanup:()=>rmSync(directory,{recursive:true,force:true})};
}

test('Cloudflare settings require a public HTTPS origin and explicit supported budget/indexing options',()=>{
 assert.throws(()=>buildOptions({},true),/require SITE_URL/u);
 for(const site of ['http://localhost:4322','https://example.com/path','https://user:pass@example.com','https://example.com/?x=1','https://example.com/#fragment'])assert.throws(()=>buildOptions({SITE_URL:site},true));
 assert.throws(()=>buildOptions({SITE_NOINDEX:'true'}),/SITE_NOINDEX/u);
 assert.throws(()=>buildOptions({ASSET_FILE_LIMIT:'50000'}),/ASSET_FILE_LIMIT/u);
 assert.equal(buildOptions({SITE_URL:'https://example.com/',SITE_NOINDEX:'1',ASSET_FILE_LIMIT:'100000'},true).noindex,true);
 assert.equal(buildOptions({}).site,undefined);
});

test('output validation accepts SEO-disabled, production, and noindex preview artifacts',async()=>{
 for(const [site,noindex] of [[undefined,false],[new URL('https://example.com'),false],[new URL('https://example.com'),true]] as const){
  const f=fixture(site,noindex);
  try{const report=await verifyBuild(f.options);assert.equal(report.htmlPages,6);assert.equal(report.sitemaps,site?3:0);}finally{f.cleanup();}
 }
});

test('output validation rejects leaked build inputs, broken assets/routes, invalid XML, and indexing mistakes',async()=>{
 const cases:[string,(f:ReturnType<typeof fixture>)=>void,RegExp][]=[
  ['runtime leak',f=>f.put('data/runtime/en_US.json','{}'),/Build-only/u],
  ['raw snapshot',f=>f.put('data/content.json','{}'),/Build-only data/u],
  ['missing JS chunk',f=>f.put('_astro/test.12345678.js','import {x} from "./missing.12345678.js";'),/Missing referenced/u],
  ['server bundle',f=>f.put('server/entry.js','secret'),/Build-only/u],
  ['environment file',f=>f.put('.env','secret'),/Build-only/u],
  ['missing asset',f=>rmSync(join(f.options.directory,'images/game/test-123456789abc.webp')),/Missing referenced/u],
  ['missing route',f=>rmSync(join(f.options.directory,'about/index.html')),/route inventory/u],
  ['legacy refresh page',f=>f.put('sitemaps/en-US.xml','<!doctype html><html><meta http-equiv="refresh"></html>'),/XML/u],
  ['preview mismatch',f=>f.options.noindex=true,/preview indexing/u],
  ['wrong canonical',f=>f.options.site=new URL('https://wrong.example'),/canonical URL/u],
  ['file budget',f=>f.options.assetFileLimit=1,/file budget/u],
  ['oversized file',f=>truncateSync(join(f.options.directory,'images/game/test-123456789abc.webp'),25*1024*1024+1),/25 MiB/u],
 ];
 for(const [name,mutate,error] of cases){
  const f=fixture(new URL('https://example.com'));
  try{mutate(f);await assert.rejects(verifyBuild(f.options),error,name);}finally{f.cleanup();}
 }
});
