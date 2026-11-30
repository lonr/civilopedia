import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {captureNativeFacts} from './native-facts.ts';
import {auditResearchFacts} from './research-facts.ts';
import type {ContentData,TranslationData} from '../../../src/lib/content-types.ts';
const [assets,cache]=process.argv.slice(2);
if(!assets||!cache)throw new Error('Pass the game Assets directory and Cache directory. Requires Lua 5.4+.');
const data:ContentData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/content.json','utf8'));
const english:TranslationData=JSON.parse(readFileSync('tests/fixtures/civ6/standard/translations/en_US.json','utf8'));
const db=new DatabaseSync(path.join(cache,'DebugGameplay.sqlite'),{readOnly:true});
const reference=structuredClone(data.entries);
const expressions=captureNativeFacts(db,assets,reference,english.entries);
const sidebar=(entry:ContentData['entries'][number]|undefined)=>entry?.nativeSidebar?.map(({title,items})=>({title,items}));
const research=auditResearchFacts(db,data.entries);
writeFileSync('docs/audits/civ6/research-facts-audit.json',JSON.stringify(research,null,2)+'\n');
db.close();
const layouts=[...new Set(data.entries.map(e=>e.layout))].sort().map(layout=>{
 const pages=data.entries.filter(e=>e.layout===layout);
 const detailed=!['Simple','FrontPage'].includes(layout);
 const mismatches=pages.filter(e=>!isDeepStrictEqual(sidebar(e),sidebar(reference.find(r=>r.key===e.key)))).map(e=>e.key);
 const file='CivilopediaPage_'+layout+'.lua';
 return {layout,pages:pages.length,detailed,boxes:pages.reduce((n,e)=>n+(e.nativeSidebar?.length??0),0),items:pages.reduce((n,e)=>n+(e.nativeSidebar??[]).reduce((m,b)=>m+(b.items?.length??0),0),0),mismatches,source:file,sha256:createHash('sha256').update(readFileSync(path.join(assets,'Base/Assets/UI/Civilopedia',file))).digest('hex')};
});
const translationErrors:string[]=[];
for(const locale of data.locales){
 const t:Record<string,string>=JSON.parse(readFileSync(`tests/fixtures/civ6/runtime/${locale.id}.json`,'utf8'));
 for(const key of Object.keys(expressions))if(!t[key]||/@@NATIVE_|\{|LOC_/u.test(t[key]))translationErrors.push(locale.id+':'+key);
}
const output={scope:'Standard snapshot; native page scripts executed offline against the gameplay database. All ordered fact items are compared, including conditional content, values, icon references and links. Simple/FrontPage emit no facts. Player-specific modifiers, unrevealed/randomized tech trees and expansion rules are outside this static reference. Unit lifespans are zero for this Standard snapshot.',pageCount:data.entries.length,capturedPages:layouts.filter(r=>r.detailed).reduce((n,r)=>n+r.pages,0),translationErrors,layouts};
writeFileSync('docs/audits/civ6/native-layout-audit.json',JSON.stringify(output,null,2)+'\n');
writeFileSync('docs/native-layout-audit.md','# Native facts audit\n\n'+output.scope+'\n\nThis replaces the earlier panel-name-only audit. The import requires a local Lua interpreter, loads the installed game scripts as a reference, and records their UI calls as data; game source is not bundled with the site. Empty native panels stay hidden. Localized expressions are resolved independently for all 12 languages. Technology and Civic prerequisites/progression also undergo a separate direct SQL check of both directions of every relationship; see `docs/audits/civ6/research-facts-audit.json`. This independent check guards the engine adapter itself, which is shared by import and Lua replay.\n\n| Layout | Pages | Boxes | Ordered items | Mismatched pages |\n|---|---:|---:|---:|---:|\n'+layouts.map(r=>`| ${r.layout} | ${r.pages} | ${r.boxes} | ${r.items} | ${r.mismatches.length} |`).join('\n')+'\n\nTranslation errors: '+translationErrors.length+'. Source hashes and per-layout results are in `docs/audits/civ6/native-layout-audit.json`. This is a source/data comparison, not a claim that every page has been visually matched to a screenshot.\n');
console.log(JSON.stringify({pages:output.pageCount,capturedPages:output.capturedPages,items:layouts.reduce((n,r)=>n+r.items,0),mismatches:layouts.flatMap(r=>r.mismatches),translationErrors},null,2));
console.log(JSON.stringify({researchPages:research.pageCount,prerequisiteLinks:research.prerequisiteLinks,progressionLinks:research.progressionLinks,researchMismatches:research.mismatches},null,2));
if(layouts.some(r=>r.mismatches.length)||translationErrors.length||research.mismatches.length)process.exitCode=1;
