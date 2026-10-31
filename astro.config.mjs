// @ts-check
import {defineConfig} from 'astro/config';
import {appendFile} from 'node:fs/promises';
import {buildOptions} from './tools/build-options.ts';
const {site,noindex}=buildOptions(process.env);
export default defineConfig({
 output:'static',
 trailingSlash:'always',
 site:site?.origin,
 integrations:[{
  name:'preview-indexing',
  hooks:{'astro:build:done':async({dir})=>{
   if(noindex)await appendFile(new URL('_headers',dir),'\n/*\n  X-Robots-Tag: noindex\n');
  }},
 }],
});
