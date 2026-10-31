import {readFileSync, mkdirSync, writeFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeLocalizer} from '../src/lib/civ-format.ts';
import {nativeFactText,type NativeFactExpression} from '../src/lib/native-fact-text.ts';
import type {ContentData, TranslationData} from '../src/lib/content-types.ts';
const read = (p:string) => JSON.parse(readFileSync(p,'utf8'));
const content:ContentData = read('data/content.json');
const keys = new Set<string>();
function collect(value:unknown) {
 if(typeof value==='string' && value.startsWith('LOC_')) keys.add(value);
 else if(Array.isArray(value)) value.forEach(collect);
 else if(value && typeof value==='object') Object.values(value).forEach(collect);
}
collect(content);
keys.add('LOC_UI_PEDIA_TITLE');
const english:TranslationData = read('data/translations/en_US.json');
const expressions:Record<string,NativeFactExpression>=read('data/native-fact-expressions.json');
mkdirSync('data/runtime',{recursive:true});
const hash=createHash('sha256').update(JSON.stringify(content));
// SITE_URL changes canonical/alternate URLs even when source and content are unchanged.
hash.update(JSON.stringify({site:process.env.SITE_URL||null,noindex:process.env.SITE_NOINDEX==='1'}));
for(const locale of content.locales) {
 const source:TranslationData=read(`data/translations/${locale.id}.json`);
 const t=makeLocalizer(source.entries,english.entries);
 const dictionary=Object.fromEntries([...keys].map(key=>[key,expressions[key]?nativeFactText(expressions[key],source.entries,english.entries,locale.slug):t(key)]));
 const bytes=JSON.stringify(dictionary);hash.update(bytes);
 writeFileSync(`data/runtime/${locale.id}.json`,bytes);
}
// Include presentation and browser code so a deployment cannot reuse stale HTML.
for(const file of readdirSync('src',{recursive:true}).map(String).sort()){
 if(/\.(astro|ts|css)$/u.test(file))hash.update(file).update(readFileSync(`src/${file}`));
}
for(const file of ['data/shell.json','data/ui-art.json','astro.config.mjs','pnpm-lock.yaml'])hash.update(readFileSync(file));
writeFileSync('data/runtime-version.json',JSON.stringify({version:hash.digest('hex').slice(0,16)}));
console.log(`Prepared ${content.locales.length} runtime dictionaries (${keys.size} strings each).`);
