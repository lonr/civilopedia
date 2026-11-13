import {entryName,getLocale,type profiles} from './content.ts';
import type {GameLocale} from './content-types.ts';

export async function profileCatalog(profile:typeof profiles[number],language:GameLocale){
 const locale=(await getLocale(language.slug,profile.ruleset))!;
 return profile.content.entries.map(entry=>({
  ruleset:profile.ruleset,locale:locale.id,sectionId:entry.section,pageId:entry.id,
  name:entryName(locale,entry),group:entry.group,sort:entry.sort,
 }));
}
