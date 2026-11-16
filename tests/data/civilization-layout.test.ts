import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {ContentData} from '../../src/lib/content-types.ts';
const data:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
test('civilization introduction keeps the native body without a synthesized Overview heading',()=>{
 const entry=data.entries.find(e=>e.key==='CIVILIZATIONS/INTRO')!;
 assert.equal(entry.chapters[0].title,'');
 assert.ok(entry.chapters[0].paragraphs.length);
});
test('America follows native ability, history, and grouped sidebar placement',()=>{
 const entry=data.entries.find(e=>e.key==='CIVILIZATIONS/CIVILIZATION_AMERICA')!;
 assert.equal(entry.chapters[0].title,'LOC_UI_PEDIA_UNIQUE_ABILITY');
 assert.equal(entry.chapters[0].bodyTitle,'LOC_TRAIT_CIVILIZATION_FOUNDING_FATHERS_NAME');
 assert.equal(entry.chapters[1].title,'LOC_PEDIA_PAGE_CHAPTER_HISTORY_TITLE');
 assert.equal(entry.chapters.length,2);
 const traits=entry.nativeSidebar!.find(b=>b.title==='LOC_UI_PEDIA_TRAITS')!;
 assert.deepEqual(traits.items!.filter(s=>s.kind==='header').map(s=>s.text),['LOC_UI_PEDIA_LEADERS','LOC_UI_PEDIA_SPECIAL_UNITS','LOC_UI_PEDIA_SPECIAL_INFRASTRUCTURE']);
 assert.ok(traits.items!.some(i=>i.icon?.target==='UNITS/UNIT_AMERICAN_P51'));
 assert.ok(traits.items!.some(i=>i.icon?.target==='BUILDINGS/BUILDING_FILM_STUDIO'));
 assert.ok(entry.nativeSidebar!.some(b=>b.title==='LOC_UI_PEDIA_GEOGRAPHY_AND_SOCIAL_DATA'));
 assert.equal(entry.related.length,0);
});
