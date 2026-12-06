import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeFactText} from '../../src/lib/native-fact-text.ts';
import type {ContentData,NativeFact} from '../../src/lib/content-types.ts';
const data:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
const runtime:Record<string,string>=JSON.parse(readFileSync('tests/fixtures/civ6/runtime/en_US.json','utf8'));
const entry=(id:string)=>data.entries.find(e=>e.id===id)!;
const items=(id:string)=>entry(id).nativeSidebar!.flatMap(b=>b.items??[]);
const texts=(id:string)=>items(id).flatMap(i=>i.text?[runtime[i.text]??i.text]:[]);
const targets=(rows:NativeFact[])=>rows.flatMap(i=>[...(i.icon?[i.icon]:[]),...(i.icons??[])]).map(i=>i.target).filter(Boolean);

test('Campus preserves native adjacency, citizen/trade yields, costs and building unlocks',()=>{
 const e=entry('DISTRICT_CAMPUS');
 assert.deepEqual(e.nativeSidebar!.map(b=>b.title),['LOC_UI_PEDIA_TRAITS','LOC_UI_PEDIA_REQUIREMENTS','LOC_UI_PEDIA_USAGE']);
 const text=texts(e.id);
 for(const expected of ['Adjacency Bonus','Citizen Yields (per citizen)','Trade Yields','Domestic Destination','International Destination','+1 [ICON_Food] Food','Base Cost: 54 [ICON_Production] Production','Base Cost: 1 [ICON_Gold] Gold'])assert.ok(text.includes(expected),expected);
 assert.equal(text.filter(t=>t.includes('from each adjacent')||t.includes('from every 2 adjacent')).length,8);
 assert.deepEqual(targets(e.nativeSidebar![2].items!),['BUILDINGS/BUILDING_LIBRARY','BUILDINGS/BUILDING_MADRASA','BUILDINGS/BUILDING_RESEARCH_LAB','BUILDINGS/BUILDING_UNIVERSITY']);
});
test('Workshop citizen slots and Great Engineer points stay in traits, not fabricated characteristic rows',()=>{
 assert.deepEqual(entry('BUILDING_WORKSHOP').nativeSidebar!.map(b=>b.title),['LOC_UI_PEDIA_TRAITS','LOC_UI_PEDIA_REQUIREMENTS']);
 assert.ok(texts('BUILDING_WORKSHOP').includes('+1 [ICON_Citizen] Citizen slot'));
 assert.ok(texts('BUILDING_WORKSHOP').includes('+1 [ICON_GreatEngineer] Great Engineer point per turn.'));
});
test('improvements, resources and wonders retain their different native fact structures',()=>{
 assert.ok(texts('IMPROVEMENT_MINE').includes('+1 [ICON_Production] Production (requires Apprenticeship)'));
 assert.ok(texts('RESOURCE_WHEAT').includes('+20 [ICON_Food] Food'));
 assert.ok(targets(items('RESOURCE_WHEAT')).includes('TECHNOLOGIES/TECH_POTTERY'));
 const wonder=entry('BUILDING_CHICHEN_ITZA');
 assert.ok(targets(items(wonder.id)).includes('FEATURES/FEATURE_JUNGLE'));
 assert.ok(texts(wonder.id).includes('Base Cost: 710 [ICON_Production] Production'));
 assert.ok(!texts(wonder.id).includes('Purchase Cost'));
});
test('nested native localization retains signs, grammatical counts and named arguments',()=>{
 const row=(Text:string)=>({Text,Gender:null,Plurality:null});
 const rows={LOC_COST:row('Base: {1_Amount : number #} {2_Name}'),LOC_POINT:row('{1_Amount} {1_Amount : plural 1?point; other?points;}'),LOC_NAME:row('Science')};
 assert.equal(nativeFactText({text:'@@NATIVE_3@@',expressions:[{source:'LOC_COST',args:[54,'LOC_NAME']},{source:'{1: number +#;-#}',args:[1]},{source:'{1} / {2}',args:['@@NATIVE_1@@','@@NATIVE_2@@']}]},rows,{},'en-US'),'Base: 54 Science / +1');
 assert.equal(nativeFactText({text:'@@NATIVE_1@@',expressions:[{source:'LOC_POINT',args:[2]}]},rows,{},'en-US'),'2 points');
 assert.equal(nativeFactText({text:'@@NATIVE_1@@',expressions:[{source:'{Amount}',args:[{Name:'Amount',Value:7}]}]},rows,{},'en-US'),'7');
});
test('all 985 detailed pages have captured facts with valid links and fully resolved text in every locale',()=>{
 const detailed=data.entries.filter(e=>!['Simple','FrontPage'].includes(e.layout));
 assert.equal(detailed.length,985);
 const keys=new Set(data.entries.map(e=>e.key));
 for(const e of detailed){
  assert.ok(Array.isArray(e.nativeSidebar),e.key);
  for(const b of e.nativeSidebar!){assert.ok(b.items?.some(i=>i.kind!=='separator'),e.key);for(const target of targets(b.items!))assert.ok(keys.has(target!),target!);}
 }
 for(const locale of data.locales){
  const t:Record<string,string>=JSON.parse(readFileSync(`tests/fixtures/civ6/runtime/${locale.id}.json`,'utf8'));
  for(const e of detailed)for(const i of items(e.id))if(i.text?.startsWith('LOC_')){
   assert.ok(t[i.text],`${locale.id}: ${i.text}`);
   assert.doesNotMatch(t[i.text],/@@NATIVE_|\{|LOC_/u,`${locale.id}: ${i.text}`);
  }
 }
});
