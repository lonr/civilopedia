import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {ContentData, GameEntry, GameLocale} from './content-types.ts';
import {plainCivText,readableKey} from './civ-format.ts';
import {defaultRuleset,loadProfiles,matchingEntry,readJSON,type Ruleset} from './profiles.ts';
export type LocalizedLocale = GameLocale & {ruleset:Ruleset;t:(source:string)=>string};
export const profiles=loadProfiles();
export const getProfile=(ruleset:string=defaultRuleset)=>profiles.find(profile=>profile.ruleset===ruleset);
export const getContent=(ruleset?:string)=>getProfile(ruleset)!.content;
export const legacyEntries=getProfile()?.directory==='data'?[]:readJSON<ContentData>('data/content.json').entries.filter(entry=>!getProfile()!.entries.has(entry.key));
const localeRows=new Map<string,Promise<Record<string,string>>>();
/** Locale dictionaries are loaded once per build process and compiled into static HTML. */
export async function getLocale(slug:string,ruleset?:string):Promise<LocalizedLocale|undefined> {
 const profile=getProfile(ruleset);
 const locale=profile?.content.locales.find(l=>l.slug===slug);
 if(!profile||!locale)return undefined;
 const path=join(profile.directory,'runtime',`${locale.id}.json`);
 let rows=localeRows.get(path);
 if(!rows){
  rows=readFile(path,'utf8').then(text=>JSON.parse(text) as Record<string,string>);
  localeRows.set(path,rows);
 }
 const dictionary=await rows;
 return {...locale,ruleset:profile.ruleset,t:(source:string)=>dictionary[source]??source};
}
export function profileUrl(locale:GameLocale,ruleset:string,section?:string):string {
 return `/${locale.slug}/${ruleset}/${section?encodeURIComponent(section)+'/':''}`;
}
export function entryUrl(locale:GameLocale & {ruleset?:string},entry:Pick<GameEntry,'section'|'id'>):string {
 return profileUrl(locale,locale.ruleset??defaultRuleset,entry.section)+encodeURIComponent(entry.id)+'/';
}
export function switchUrl(locale:GameLocale,target:typeof profiles[number],section?:string,entry?:GameEntry):string {
 const match=entry&&matchingEntry(target,entry);
 if(match)return entryUrl({...locale,ruleset:target.ruleset},match);
 return profileUrl(locale,target.ruleset,section&&target.sections.has(section)?section:undefined);
}
export const getEntry=(section:string,id:string,ruleset?:string)=>getProfile(ruleset)?.entries.get(`${section}/${id}`);
export function entryName(locale:LocalizedLocale,entry:GameEntry):string {
 const name=plainCivText(locale.t(entry.name));
 return name.startsWith('LOC_')?readableKey(entry.id.replace(/^(LEADER|UNIT|BUILDING)_/u,'')):name;
}
const legacyNames=new Map<string,Map<string,string>>();
export function legacyEntryName(locale:LocalizedLocale,entry:GameEntry):string {
 let names=legacyNames.get(locale.id);
 if(!names){
  const rows=readJSON<{sectionId:string;pageId:string;name:string}[]>(`public/data/catalogs/standard-${locale.id}.json`);
  names=new Map(rows.map(row=>[`${row.sectionId}/${row.pageId}`,row.name]));
  legacyNames.set(locale.id,names);
 }
 return names.get(entry.key)??entryName(locale,entry);
}
export function sectionName(locale:LocalizedLocale,section:string):string {
 const row=getContent(locale.ruleset).sections.find(s=>s.id===section);return row?locale.t(row.name):section;
}
const sortedByLocale=new Map<string,GameEntry[]>();
export function sortedEntries(locale:LocalizedLocale,section:string):GameEntry[] {
 const key=`${locale.ruleset}/${locale.id}/${section}`;
 let entries=sortedByLocale.get(key);
 if(!entries){
  const collator=new Intl.Collator(locale.slug);
  entries=getContent(locale.ruleset).entries.filter(e=>e.section===section).sort((a,b)=>a.sort-b.sort||collator.compare(entryName(locale,a),entryName(locale,b)));
  sortedByLocale.set(key,entries);
 }
 return entries;
}
