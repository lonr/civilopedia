import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {ContentData,GameEntry} from './content-types.ts';

export const defaultRuleset='standard';
export const profileLabels={
 standard:'standard',
 'rise-and-fall':'rise',
 'gathering-storm':'gathering',
} as const;
export type Ruleset=keyof typeof profileLabels;
export const rulesets=Object.keys(profileLabels) as Ruleset[];
export const profileDirectory=join('data','profiles');

export function readJSON<T>(file:string):T {
 return JSON.parse(readFileSync(file,'utf8')) as T;
}

export function profileSources():{ruleset:Ruleset;directory:string}[] {
 if(!existsSync(profileDirectory))return [{ruleset:defaultRuleset,directory:'data'}];
 return rulesets.map(ruleset=>({ruleset,directory:join(profileDirectory,ruleset)}));
}

export function loadProfiles() {
 return profileSources().map(({ruleset,directory})=>{
  const content=readJSON<ContentData>(join(directory,'content.json'));
  if(content.schemaVersion!==1||content.ruleset!==ruleset||content.entries.length!==content.snapshot.pageCount)
   throw new Error(`Invalid content inventory for ${ruleset}`);
  const entries=new Map(content.entries.map(entry=>[entry.key,entry]));
  const sections=new Set(content.sections.map(section=>section.id));
  if(entries.size!==content.entries.length||content.entries.some(entry=>entry.key!==`${entry.section}/${entry.id}`||!sections.has(entry.section)))
   throw new Error(`Invalid routes for ${ruleset}`);
  const entities=new Map<string,GameEntry|null>();
  for(const entry of content.entries){
   const identity=entityKey(entry);
   if(identity)entities.set(identity,entities.has(identity)?null:entry);
  }
  return {ruleset,directory,content,entries,sections,entities};
 });
}

/** Generic prose is scoped to its chapter. A unique typed entity can move chapters. */
function entityKey(entry:GameEntry):string|undefined {
 if(entry.layout!=='Simple'&&entry.layout!=='FrontPage'&&entry.id!=='INTRO')return `${entry.layout}/${entry.id}`;
}

export function matchingEntry(target:ReturnType<typeof loadProfiles>[number],entry:GameEntry) {
 const identity=entityKey(entry);
 return target.entries.get(entry.key)??(identity?target.entities.get(identity):undefined);
}
