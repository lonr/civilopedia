import {readdir,readFile,stat,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,relative} from 'node:path';
import type {OfflineAsset,OfflineManifest} from '../src/lib/offline-packs.ts';

export async function writeOfflineManifests(dir:URL){
 const root=fileURLToPath(dir);
 const shell=JSON.parse(await readFile('data/shell.json','utf8')) as {locales:{id:string;slug:string}[]};
 const worker=await readFile(join(root,'sw.js'),'utf8');
 const version=worker.match(/const VERSION='([^']+)'/)?.[1];
 if(!version)throw new Error('Missing offline build version');
 const asset=async(url:string):Promise<OfflineAsset>=>({url,bytes:(await stat(join(root,url.endsWith('/')?url+'index.html':url))).size});
 const shared:OfflineAsset[]=[];
 for(const folder of ['_astro','images']){
  for(const file of await readdir(join(root,folder),{recursive:true,withFileTypes:true})){
   if(file.isFile()&&!file.name.startsWith('.'))shared.push(await asset('/'+relative(root,join(file.parentPath,file.name)).split('\\').join('/')));
  }
 }
 await mkdir(join(root,'data/offline'),{recursive:true});
 for(const locale of shell.locales){
  const base=`/${locale.slug}/standard/`;
  const catalog=JSON.parse(await readFile(join(root,`data/catalogs/standard-${locale.id}.json`),'utf8')) as {sectionId:string;pageId:string}[];
  const pages:OfflineAsset[]=[];
  const seenSections=new Set<string>();
  for(const entry of catalog){
   const section=encodeURIComponent(entry.sectionId);
   if(!seenSections.has(section)){pages.push(await asset(`${base}${section}/`));seenSections.add(section);}
   pages.push(await asset(`${base}${section}/${encodeURIComponent(entry.pageId)}/`));
  }
  const manifest:OfflineManifest={version,locale:locale.id,assets:[...shared,...pages,await asset('/'),await asset('/offline.html'),await asset(base),await asset(`/data/catalogs/standard-${locale.id}.json`)]};
  await writeFile(join(root,`data/offline/${locale.id}.json`),JSON.stringify(manifest));
 }
}
