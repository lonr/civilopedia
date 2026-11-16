import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeLocalizer, plainCivText, entryText} from '../../src/lib/civ-format.ts';
import type {ContentData, TranslationData, TranslationRow} from '../../src/lib/content-types.ts';
const content:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
test('snapshot identities and relationship targets are complete',()=>{
 const keys=new Set(content.entries.map(e=>e.key)); assert.equal(keys.size,content.entries.length);
 for(const e of content.entries) { assert.ok(content.sections.some(s=>s.id===e.section)); for(const r of e.related) for(const target of r.keys) assert.ok(keys.has(target),`${e.key} -> ${target}`); }
});
test('all 12 localization sets and localized catalogs cover the snapshot',()=>{
 assert.equal(content.locales.length,12);
 for(const locale of content.locales) {
  const translations:TranslationData=JSON.parse(readFileSync(`tests/fixtures/civ6/standard/translations/${locale.id}.json`,'utf8'));
  assert.ok(Object.keys(translations.entries).length>15000);
  const catalog=JSON.parse(readFileSync(`tests/fixtures/civ6/catalogs/standard-${locale.id}.json`,'utf8'));
  assert.equal(catalog.length,content.entries.length);
  assert.equal(new Set(catalog.map((e:{sectionId:string,pageId:string})=>`${e.sectionId}/${e.pageId}`)).size,content.entries.length);
 }
});
test('localization resolves nested keys, fallback language, and parameters',()=>{
 const row=(Text:string):TranslationRow=>({Text,Gender:null,Plurality:null});
 const t=makeLocalizer({LOC_A:row('Build {LOC_B} with {1_Amount} [ICON_Gold].'),LOC_B:row('a monument')},{LOC_C:row('Fallback')});
 assert.equal(t('LOC_A',[60]),'Build a monument with 60 [ICON_Gold].'); assert.equal(t('LOC_C'),'Fallback'); assert.equal(t('<script>'),'\x3cscript>');
 assert.equal(plainCivText('[COLOR_RED]Warrior[ENDCOLOR][NEWLINE][ICON_Strength] 20'),'Warrior 20');
});
test('recursive localization references terminate',()=>{
 const t=makeLocalizer({LOC_LOOP:{Text:'{LOC_LOOP}',Gender:null,Plurality:null}}); assert.equal(t('LOC_LOOP'),'LOC_LOOP');
});

test('great-person modifier arguments respect numbers and plural branches',()=>{
 const e = {textArguments:{key:{Amount:"2"}}};
 assert.equal(entryText(s=>s==="key" ? "Gain {Amount} {Amount : plural 1?Envoy; other?Envoys;}." : s,e,"key"),"Gain 2 Envoys.");
 assert.equal(entryText(s=>s==="key" ? "+{1_Amount} healing" : s,e,"key"),"+2 healing");
});

test('all localized article prose resolves database placeholders',()=>{
 const english:TranslationData = JSON.parse(readFileSync('tests/fixtures/civ6/standard/translations/en_US.json','utf8'));
 for(const locale of content.locales) {
  const translated:TranslationData=JSON.parse(readFileSync(`tests/fixtures/civ6/standard/translations/${locale.id}.json`,'utf8'));
  const t=makeLocalizer(translated.entries,english.entries);
  for(const entry of content.entries) for(const chapter of entry.chapters) for(const key of chapter.paragraphs) assert.doesNotMatch(entryText(t,entry,key,locale.slug), /LOC_|\{[^}]+\}/u, `${locale.id}: ${entry.key}`);
 }
});

test('compact runtime dictionaries produce the same names and prose as raw localization',()=>{
 const english:TranslationData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/translations/en_US.json','utf8'));
 for(const locale of content.locales){
  const source:TranslationData=JSON.parse(readFileSync(`tests/fixtures/civ6/standard/translations/${locale.id}.json`,'utf8'));
  const original=makeLocalizer(source.entries,english.entries);
  const dictionary:Record<string,string>=JSON.parse(readFileSync(`tests/fixtures/civ6/runtime/${locale.id}.json`,'utf8'));
  const compact=(key:string)=>dictionary[key]??key;
  for(const entry of content.entries){
   assert.equal(compact(entry.name),original(entry.name));
   for(const chapter of entry.chapters)for(const paragraph of chapter.paragraphs)assert.equal(entryText(compact,entry,paragraph,locale.slug),entryText(original,entry,paragraph,locale.slug),`${locale.id}: ${entry.key}`);
  }
 }
});
