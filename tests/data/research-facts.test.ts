import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {ContentData} from '../../src/lib/content-types.ts';
const content:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
const report: {pageCount:number;prerequisiteLinks:number;progressionLinks:number;mismatches:unknown[];pages:Array<{key:string;required:string[];leadsTo:string[]}>}=JSON.parse(readFileSync('docs/audits/civ6/research-facts-audit.json','utf8'));
function links(key:string,box:string){
 const entry=content.entries.find(e=>e.key===key);assert.ok(entry,key);
 return (entry.nativeSidebar?.find(b=>b.title===box)?.items??[]).filter(i=>i.kind==='icon').map(i=>i.icon?.target).sort();
}
test('Animal Husbandry leads to Archery, and Archery requires Animal Husbandry',()=>{
 assert.deepEqual(links('TECHNOLOGIES/TECH_ANIMAL_HUSBANDRY','LOC_UI_PEDIA_PROGRESSION'),['TECHNOLOGIES/TECH_ARCHERY']);
 assert.deepEqual(links('TECHNOLOGIES/TECH_ARCHERY','LOC_UI_PEDIA_REQUIREMENTS'),['TECHNOLOGIES/TECH_ANIMAL_HUSBANDRY']);
 // Pottery is the zero-indexed technology in the adapter: it must remain a valid prerequisite.
 assert.deepEqual(links('TECHNOLOGIES/TECH_WRITING','LOC_UI_PEDIA_REQUIREMENTS'),['TECHNOLOGIES/TECH_POTTERY']);
});
test('Civics preserve root prerequisites and branching progression',()=>{
 assert.deepEqual(links('CIVICS/CIVIC_CRAFTSMANSHIP','LOC_UI_PEDIA_REQUIREMENTS'),['CIVICS/CIVIC_CODE_OF_LAWS']);
 assert.deepEqual(links('CIVICS/CIVIC_CODE_OF_LAWS','LOC_UI_PEDIA_PROGRESSION'),['CIVICS/CIVIC_CRAFTSMANSHIP','CIVICS/CIVIC_FOREIGN_TRADE']);
 assert.deepEqual(links('CIVICS/CIVIC_POLITICAL_PHILOSOPHY','LOC_UI_PEDIA_REQUIREMENTS'),['CIVICS/CIVIC_EARLY_EMPIRE','CIVICS/CIVIC_STATE_WORKFORCE']);
});
test('all research fact links match the independent SQL relationship inventory in both directions',()=>{
 assert.equal(report.pageCount,119);
 assert.equal(report.prerequisiteLinks,159);
 assert.equal(report.progressionLinks,159);
 assert.deepEqual(report.mismatches,[]);
 assert.equal(content.entries.filter(e=>['Technology','Civic'].includes(e.layout)).length,report.pages.length);
 for(const page of report.pages){
  assert.deepEqual(links(page.key,'LOC_UI_PEDIA_REQUIREMENTS'),page.required,page.key+' prerequisites');
  assert.deepEqual(links(page.key,'LOC_UI_PEDIA_PROGRESSION'),page.leadsTo,page.key+' progression');
 }
});
