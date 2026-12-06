import type {DatabaseSync} from 'node:sqlite';
import type {GameEntry} from '../../../src/lib/content-types.ts';

/** Independent of the Lua adapter: compare DB edges with native visibility rules. */
export function auditResearchFacts(db:DatabaseSync, entries:GameEntry[]) {
 const families=[
  {layout:'Technology',table:'TechnologyPrereqs',owner:'Technology',prereq:'PrereqTech',section:'TECHNOLOGIES',header:'LOC_UI_PEDIA_REQUIRED_TECHNOLOGIES'},
  {layout:'Civic',table:'CivicPrereqs',owner:'Civic',prereq:'PrereqCivic',section:'CIVICS',header:'LOC_UI_PEDIA_REQUIRED_CIVICS'},
 ];
 const pages=[];
 for(const family of families){
  const edges=db.prepare(`SELECT "${family.owner}" AS owner,"${family.prereq}" AS prereq FROM "${family.table}"`).all() as Array<{owner:string;prereq:string}>;
  const xpTable=family.layout==='Civic'?'Civics_XP2':'Technologies_XP2';
  const idColumn=family.layout==='Civic'?'CivicType':'TechnologyType';
  const hidden=new Set(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(xpTable)
   ? db.prepare(`SELECT "${idColumn}" AS id FROM "${xpTable}" WHERE RandomPrereqs=1`).all().map(r=>String(r.id)):[]);
  for(const entry of entries.filter(e=>e.layout===family.layout)){
   const required=hidden.has(entry.id)?[]:edges.filter(e=>e.owner===entry.id).map(e=>`${family.section}/${e.prereq}`).sort();
   const leadsTo=edges.filter(e=>e.prereq===entry.id).map(e=>`${family.section}/${e.owner}`).sort();
   const requirementItems=entry.nativeSidebar?.find(b=>b.title==='LOC_UI_PEDIA_REQUIREMENTS')?.items??[];
   const progressionItems=entry.nativeSidebar?.find(b=>b.title==='LOC_UI_PEDIA_PROGRESSION')?.items??[];
   const actualRequired=requirementItems.filter(i=>i.kind==='icon').map(i=>i.icon?.target??'').sort();
   const actualLeadsTo=progressionItems.filter(i=>i.kind==='icon').map(i=>i.icon?.target??'').sort();
   const errors=[];
   if(JSON.stringify(actualRequired)!==JSON.stringify(required))errors.push('prerequisites');
   if(JSON.stringify(actualLeadsTo)!==JSON.stringify(leadsTo))errors.push('progression');
   if(required.length&&!requirementItems.some(i=>i.kind==='header'&&i.text===family.header))errors.push('prerequisite heading');
   pages.push({key:entry.key,required,leadsTo,errors,...(hidden.has(entry.id)?{prerequisitesHidden:'RandomPrereqs'}:{})});
  }
 }
 return {scope:'Direct SQL comparison of TechnologyPrereqs and CivicPrereqs against rendered fact links; native XP2 RandomPrereqs suppression applied, independent of Lua capture.',pageCount:pages.length,prerequisiteLinks:pages.reduce((n,p)=>n+p.required.length,0),progressionLinks:pages.reduce((n,p)=>n+p.leadsTo.length,0),mismatches:pages.filter(p=>p.errors.length).map(p=>({key:p.key,errors:p.errors})),pages};
}
