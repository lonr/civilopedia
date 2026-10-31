import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import snapshot from '../../data/content.json';
import type {ContentData, GameEntry, GameLocale} from './content-types';
import {plainCivText,readableKey} from './civ-format';
export type LocalizedLocale = GameLocale & {t:(source:string)=>string};
export const getContent = ():ContentData => snapshot as unknown as ContentData;
const localeRows=new Map<string,Promise<Record<string,string>>>();
function loadLocaleRows(id:string):Promise<Record<string,string>> {
 let rows=localeRows.get(id);
 if(!rows){
  rows=readFile(resolve('public','data','runtime',`${id}.json`),'utf8').then(text=>JSON.parse(text) as Record<string,string>);
  localeRows.set(id,rows);
 }
 return rows;
}
/** Locale dictionaries are loaded once per build process and compiled into static HTML. */
export async function getLocale(slug:string):Promise<LocalizedLocale|undefined> {
 const locale=getContent().locales.find(l=>l.slug===slug);
 if(!locale) return undefined;
 const rows=await loadLocaleRows(locale.id);
 return {...locale,t:(source:string)=>rows[source]??source};
}
export function entryUrl(locale:GameLocale,entry:Pick<GameEntry,'section'|'id'>):string {
 return `/${locale.slug}/standard/${encodeURIComponent(entry.section)}/${encodeURIComponent(entry.id)}/`;
}
export const getEntry=(section:string,id:string)=>getContent().entries.find(e=>e.section===section && e.id===id);
export function entryName(locale:LocalizedLocale,entry:GameEntry):string {
 const name=plainCivText(locale.t(entry.name));
 return name.startsWith('LOC_')?readableKey(entry.id.replace(/^(LEADER|UNIT|BUILDING)_/u,'')):name;
}
export function sectionName(locale:LocalizedLocale,section:string):string {
 const row=getContent().sections.find(s=>s.id===section);return row?locale.t(row.name):section;
}
export function sortedEntries(locale:LocalizedLocale,section:string):GameEntry[] {
 const collator=new Intl.Collator(locale.slug);
 return getContent().entries.filter(e=>e.section===section).sort((a,b)=>a.sort-b.sort||collator.compare(entryName(locale,a),entryName(locale,b)));
}
