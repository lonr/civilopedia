import {readFileSync} from 'node:fs';
import {loadGameData,type GameData,type gameProfiles} from './game-data.ts';
import {join} from 'node:path';
import type {ContentData} from './content-types.ts';

export type Ruleset=(typeof gameProfiles)['6'][number];

export function readJSON<T>(file:string):T {
 return JSON.parse(readFileSync(file,'utf8')) as T;
}

export function loadProfiles(bundle:GameData=loadGameData('6')) {
 return bundle.manifest.profiles.map(metadata=>{
  const ruleset=metadata.id as Ruleset;
  const directory=join(bundle.directory,'profiles',ruleset);
  const content=readJSON<ContentData>(join(directory,'content.json'));
  if(content.schemaVersion!==1||content.ruleset!==ruleset||content.entries.length!==content.snapshot.pageCount)
   throw new Error(`Invalid content inventory for ${ruleset}`);
  const entries=new Map(content.entries.map(entry=>[entry.key,entry]));
  const sections=new Set(content.sections.map(section=>section.id));
  if(entries.size!==content.entries.length||content.entries.some(entry=>entry.key!==`${entry.section}/${entry.id}`||!sections.has(entry.section)))
   throw new Error(`Invalid routes for ${ruleset}`);
  return {ruleset,directory,content,entries,sections};
 });
}
