import {createHash} from 'node:crypto';
import {readdir,readFile,stat,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,join,relative} from 'node:path';
import type {OfflineAsset,OfflineManifest} from '../src/lib/offline-packs.ts';
import {offlineManifestPath} from '../src/lib/offline-paths.ts';
import {loadProfiles,readJSON} from '../src/lib/profiles.ts';
import type {ContentData} from '../src/lib/content-types.ts';

export async function writeOfflineManifests(dir:URL){
 const root=fileURLToPath(dir);
 const profiles=loadProfiles();
 const worker=await readFile(join(root,'sw.js'),'utf8');
 const version=worker.match(/const VERSION='([^']+)'/)?.[1];
 if(!version)throw new Error('Missing offline build version');
 const asset=async(url:string):Promise<OfflineAsset>=>{
  const file=join(root,decodeURIComponent(url.endsWith('/')?url+'index.html':url));
  if(url.startsWith('/_astro/')||url.startsWith('/images/'))return {url,bytes:(await stat(file)).size};
  const content=await readFile(file);
  return {url,bytes:content.length,sha256:createHash('sha256').update(content).digest('hex')};
 };
 const shared:OfflineAsset[]=[];
 for(const folder of ['_astro','images']){
  for(const file of await readdir(join(root,folder),{recursive:true,withFileTypes:true})){
   if(file.isFile()&&!file.name.startsWith('.'))shared.push(await asset('/'+relative(root,join(file.parentPath,file.name)).split('\\').join('/')));
  }
 }
 const baseArt=new Set(await readdir('public/images/game'));
 const legacy=profiles.length===1?[]:readJSON<ContentData>('data/content.json').entries.filter(entry=>!profiles[0]!.entries.has(entry.key));
 for(const {ruleset,directory,content} of profiles){
  const art=readJSON<{icons:Record<string,Record<string,{src:string}>>;chrome:Record<string,string>}>(join(directory,'ui-art.json'));
  const artwork=new Set([
   ...Object.values(art.icons).flatMap(variants=>Object.values(variants).map(sprite=>sprite.src)),
   ...Object.values(art.chrome),
   ...content.entries.map(entry=>entry.portrait).filter(Boolean),
  ]);
  const dependencies=shared.filter(file=>!file.url.startsWith('/images/game/')||baseArt.has(file.url.slice('/images/game/'.length))||artwork.has(file.url));
  for(const locale of content.locales){
   const base=`/${locale.slug}/${ruleset}/`;
   const urls=[
    ...content.sections.map(section=>`${base}${encodeURIComponent(section.id)}/`),
    ...(ruleset==='standard'?[...content.entries,...legacy]:content.entries).map(entry=>`${base}${encodeURIComponent(entry.section)}/${encodeURIComponent(entry.id)}/`),
   ];
   const pages:OfflineAsset[]=[];
   for(let offset=0;offset<urls.length;offset+=64)pages.push(...await Promise.all(urls.slice(offset,offset+64).map(asset)));
   const manifest:OfflineManifest={version,locale:locale.id,ruleset,assets:[...dependencies,...pages,await asset('/'),await asset('/offline.html'),await asset(base),await asset(`/data/catalogs/${ruleset}-${locale.id}.json`)]};
   const file=join(root,offlineManifestPath(ruleset,locale.id));
   await mkdir(dirname(file),{recursive:true});
   await writeFile(file,JSON.stringify(manifest));
  }
 }
}
