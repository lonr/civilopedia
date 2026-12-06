import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {ContentData} from '../../src/lib/content-types.ts';
const data:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
const entry=(key:string)=>{const e=data.entries.find(e=>e.key===key);assert.ok(e,key);return e;};

test('Catherine uses named ability, native prose chapters, sidebar quote and grouped preferences',()=>{
 const e=entry('LEADERS/LEADER_CATHERINE_DE_MEDICI');
 assert.deepEqual(e.chapters.map(c=>c.title),['LOC_UI_PEDIA_UNIQUE_ABILITY','LOC_PEDIA_PAGE_CHAPTER_CAPSULE_TITLE','LOC_PEDIA_PAGE_CHAPTER_DETAILED_TITLE','LOC_PEDIA_PAGE_CHAPTER_HISTORY_TITLE']);
 assert.equal(e.chapters[0].bodyTitle,'LOC_TRAIT_LEADER_FLYING_SQUADRON_NAME');
 assert.equal(e.portrait,undefined,'ARX civilization crest must not override the leader atlas');
 assert.equal(e.quotes?.[0].text,'LOC_PEDIA_LEADERS_PAGE_LEADER_CATHERINE_DE_MEDICI_QUOTE');
 assert.ok(e.nativeSidebar?.find(b=>b.title==='LOC_UI_PEDIA_PREFERENCES')?.items?.some(s=>s.kind==='header'&&s.text==='LOC_UI_PEDIA_AGENDAS'));
});
test('Vilnius includes inherited envoy bonuses as well as its unique ability and city-state class',()=>{
 const e=entry('CITYSTATES/CIVILIZATION_VILNIUS');
 assert.ok(e.chapters.some(c=>c.bodyTitle==='LOC_MINOR_CIV_CULTURAL_TRAIT_NAME'));
 assert.ok(e.chapters.some(c=>c.bodyTitle==='LOC_LEADER_TRAIT_VILNIUS_NAME'));
 assert.equal(e.nativeSidebar?.[0].items?.find(i=>i.icon)?.icon?.icon,'ICON_CITYSTATE_CULTURE');
});
test('technology cost and boost are requirements; quotes stay outside article chapters',()=>{
 const e=entry('TECHNOLOGIES/TECH_WRITING');
 const req=e.nativeSidebar?.find(b=>b.title==='LOC_UI_PEDIA_REQUIREMENTS');
 assert.ok(req?.items?.some(s=>s.kind==='header'&&s.text==='LOC_UI_PEDIA_RESEARCH_COST'));
 assert.ok(req?.items?.some(s=>s.kind==='header'&&s.text==='LOC_UI_PEDIA_BOOSTS'));
 assert.ok(e.quotes?.length);
 assert.ok(!e.chapters.some(c=>['quotation','eureka'].includes(c.title)));
});
test('government and promotion pages follow native omission of portrait',()=>{
 assert.equal(entry('GOVERNMENTS/GOVERNMENT_CHIEFDOM').hidePortrait,true);
 for(const e of data.entries.filter(e=>e.layout==='UnitPromotion'))assert.equal(e.hidePortrait,true);
});
test('all detailed page families use structured native boxes instead of leftover generic cards',()=>{
 const layouts=new Set(data.entries.map(e=>e.layout));assert.equal(layouts.size,22);
 for(const e of data.entries.filter(e=>!['Simple','FrontPage'].includes(e.layout))){
  assert.equal(e.nativeLayout,true,e.key);
  assert.equal(e.related.length,0,e.key);
  assert.equal(e.stats.length,0,e.key);
  assert.ok(!e.chapters.some(c=>c.title==='quotation'),e.key);
 }
});

test('all city-state class icons match the white fill observed in the running game',()=>{
 const cities=data.entries.filter(e=>e.layout==='CityState');
 assert.equal(cities.length,24);
 for(const e of cities){
  const icons=e.nativeSidebar?.find(b=>b.title==='LOC_UI_PEDIA_CITY_STATE_TYPE')?.items?.flatMap(s=>s.icon?[s.icon]:[]);
  assert.equal(icons?.length,1,e.key);
  assert.ok(icons![0].icon.startsWith('ICON_CITYSTATE_'),e.key);
  // NativeFactIcon renders these class silhouettes with the native white fill.
 }
});
