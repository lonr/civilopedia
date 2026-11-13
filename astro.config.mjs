// @ts-check
import {defineConfig} from 'astro/config';
import {appendFile,writeFile} from 'node:fs/promises';
import {buildOptions} from './tools/build-options.ts';
import {writeOfflineManifests} from './tools/offline-manifests.ts';
import {getProfile} from './src/lib/content.ts';
import {profileCatalog} from './src/lib/profile-catalog.ts';
const {site,noindex}=buildOptions(process.env);
export default defineConfig({
 output:'static',
 trailingSlash:'always',
 site:site?.origin,
 integrations:[{
  name:'preview-indexing',
  hooks:{'astro:build:done':async({dir})=>{
   // Astro copies public/ after rendering. Replace the checked-in fallback catalogs
   // at their original URLs when clean Standard is active.
   const standard=getProfile();
   if(standard&&standard.directory!=='data')for(const locale of standard.content.locales){
    await writeFile(new URL(`data/catalogs/standard-${locale.id}.json`,dir),JSON.stringify(await profileCatalog(standard,locale)));
   }
   await writeOfflineManifests(dir);
   if(noindex)await appendFile(new URL('_headers',dir),'\n/*\n  X-Robots-Tag: noindex\n');
  }},
 }],
});
