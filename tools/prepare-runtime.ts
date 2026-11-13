import {readFileSync, mkdirSync, writeFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeLocalizer} from '../src/lib/civ-format.ts';
import {nativeFactText,type NativeFactExpression} from '../src/lib/native-fact-text.ts';
import {join} from 'node:path';
import {loadProfiles} from '../src/lib/profiles.ts';
import {validateProfile} from './validate-profile.ts';
import {validateCiv7Bundle} from './validate-civ7-bundle.ts';
import type {TranslationData} from '../src/lib/content-types.ts';
const read = (p:string) => JSON.parse(readFileSync(p,'utf8'));
function collect(value:unknown,keys:Set<string>) {
 if(typeof value==='string' && (value.startsWith('LOC_') || /\{LOC_\w+(?::[^}]+)?\}/u.test(value))) keys.add(value);
 else if(Array.isArray(value)) value.forEach(item=>collect(item,keys));
 else if(value && typeof value==='object') Object.values(value).forEach(item=>collect(item,keys));
}
const hash=createHash('sha256');
// SITE_URL changes canonical/alternate URLs even when source and content are unchanged.
hash.update(JSON.stringify({site:process.env.SITE_URL||null,noindex:process.env.SITE_NOINDEX==='1'}));
if(process.env.CIV7_PREVIEW==='1'){
 hash.update('CIV7_PREVIEW=1').update(validateCiv7Bundle(join('data','civ7-preview')));
 console.log('Verified the Civilization VII preview bundle.');
}
const profiles=loadProfiles();
if(profiles.length>1)hash.update(readFileSync('data/content.json'));
for(const profile of profiles){
 validateProfile(profile);
 const {ruleset,directory,content}=profile;
 if(JSON.stringify(content.locales)!==JSON.stringify(profiles[0]!.content.locales))throw new Error(`Unexpected locale inventory for ${ruleset}`);
 const keys=new Set<string>();
 collect(content,keys);
 keys.add('LOC_UI_PEDIA_TITLE');
 const english:TranslationData=read(join(directory,'translations/en_US.json'));
 const expressions:Record<string,NativeFactExpression>=read(join(directory,'native-fact-expressions.json'));
 mkdirSync(join(directory,'runtime'),{recursive:true});
 hash.update(JSON.stringify(content)).update(readFileSync(join(directory,'ui-art.json')));
 for(const locale of content.locales){
  const source:TranslationData=read(join(directory,'translations',`${locale.id}.json`));
  const t=makeLocalizer(source.entries,english.entries);
  const dictionary=Object.fromEntries([...keys].map(key=>[key,expressions[key]?nativeFactText(expressions[key],source.entries,english.entries,locale.slug):t(key)]));
  const bytes=JSON.stringify(dictionary);hash.update(bytes);
  writeFileSync(join(directory,'runtime',`${locale.id}.json`),bytes);
 }
 console.log(`Prepared ${ruleset}: ${content.locales.length} runtime dictionaries (${keys.size} strings each).`);
}
// Include presentation and browser code so a deployment cannot reuse stale HTML.
for(const file of readdirSync('src',{recursive:true}).map(String).sort()){
 if(/\.(astro|ts|css)$/u.test(file))hash.update(file).update(readFileSync(`src/${file}`));
}
for(const file of ['data/shell.json','data/ui-art.json','astro.config.mjs','pnpm-lock.yaml'])hash.update(readFileSync(file));
writeFileSync('data/runtime-version.json',JSON.stringify({version:hash.digest('hex').slice(0,16)}));
