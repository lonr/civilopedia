import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {ContentData} from '../../src/lib/content-types.ts';
import {isPriorityChapter} from '../../src/lib/chapter-order.ts';

const data:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));

test('mobile priority covers descriptions, leaders, civilizations and both city-state abilities',()=>{
 for(const key of ['UNITS/UNIT_WARRIOR','LEADERS/LEADER_CATHERINE_DE_MEDICI','CIVILIZATIONS/CIVILIZATION_AMERICA','CITYSTATES/CIVILIZATION_VILNIUS']){
  const entry=data.entries.find(e=>e.key===key)!;
  const priority=entry.chapters.filter(isPriorityChapter);
  assert.equal(priority.length,entry.layout==='CityState'?2:1,key);
  assert.ok(!entry.chapters.filter(isPriorityChapter).some(c=>c.title.includes('HISTORY')),key);
 }
});

test('priority uses source identifiers, never translated names or the presence of a heading',()=>{
 assert.equal(isPriorityChapter({title:'',bodyTitle:'LOC_LEADER_TRAIT_VILNIUS_NAME',paragraphs:['ability']}),true);
 for(const title of ['Description','说明','Unique ability','特色能力','LOC_PEDIA_PAGE_CHAPTER_HISTORY_TITLE','']){
  assert.equal(isPriorityChapter({title,paragraphs:['text']}),false,title);
 }
 assert.equal(isPriorityChapter({title:'description',paragraphs:[]}),false);
 const building=data.entries.find(e=>e.key==='BUILDINGS/BUILDING_MONUMENT')!;
 assert.equal(building.chapters.some(isPriorityChapter),false);
});
