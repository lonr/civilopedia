// @ts-check
import {defineConfig} from 'astro/config';
import {appendFile} from 'node:fs/promises';
import {buildOptions} from './tools/build-options.ts';
import {writeOfflineManifests} from './tools/offline-manifests.ts';
const {site,noindex}=buildOptions(process.env);
export default defineConfig({
 output:'static',
 trailingSlash:'always',
 site:site?.origin,
 integrations:[{
  name:'preview-indexing',
  hooks:{'astro:build:done':async({dir})=>{
   await writeOfflineManifests(dir);
   if(noindex)await appendFile(new URL('_headers',dir),'\n/*\n  X-Robots-Tag: noindex\n');
  }},
 }],
});
