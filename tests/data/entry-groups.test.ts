import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orderedEntryGroups} from '../../src/lib/entry-groups.ts';
import type {ContentData,GameEntry} from '../../src/lib/content-types.ts';

test('native group order is preserved independently of page order',()=>{
 const data:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
 const pages=data.entries.filter(e=>e.section==='CONCEPTS').sort((a,b)=>a.sort-b.sort);
 const groups=orderedEntryGroups(pages,data.groupOrder);
 assert.deepEqual(groups.slice(0,7).map(([id])=>id),['','CONCEPTS/CITIES','CONCEPTS/WORLD','CONCEPTS/COMBAT','CONCEPTS/AIRCOMBAT','CONCEPTS/MOVEMENT','CONCEPTS/SCIENCE']);
 assert.equal(groups[0][1][0].id,'INTRO');
 const keys=groups.flatMap(([,rows])=>rows.map(e=>e.key));
 assert.equal(new Set(keys).size,pages.length);
 assert.ok(keys.indexOf('CONCEPTS/CITIES_1')<keys.indexOf('CONCEPTS/GOVT_1'));
});

test('city-state groups with equal sort indices match the live English sidebar order',()=>{
 const data:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
 const text=JSON.parse(readFileSync('tests/fixtures/civ6/runtime/en_US.json','utf8'));
 const pages=data.entries.filter(e=>e.section==='CITYSTATES').reverse();
 const groups=orderedEntryGroups(pages,data.groupOrder,g=>text[data.groups[g]]??g,'en-US');
 assert.deepEqual(groups.map(([id])=>id),['','CITYSTATES/CULTURAL','CITYSTATES/INDUSTRIAL','CITYSTATES/MILITARISTIC','CITYSTATES/RELIGIOUS','CITYSTATES/SCIENTIFIC','CITYSTATES/TRADE']);
});

test('group ties use localized names rather than English group identifiers',()=>{
 const make=(group:string)=>({group} as GameEntry);
 const groups=orderedEntryGroups([make('A'),make('B')],{A:10,B:10},g=>({A:'Zulu',B:'Alpha'})[g]!,'en-US');
 assert.deepEqual(groups.map(([id])=>id),['B','A']);
});
