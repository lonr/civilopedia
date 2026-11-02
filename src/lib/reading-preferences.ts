export const readingPreferencesKey='civilopedia.reading-preferences.v1';
export interface ReadingPreferences {comfortableTypography:boolean;chapterLabels:boolean;breadcrumbs:boolean;entryPagination:boolean;overview:boolean;}
export const defaultReadingPreferences:ReadingPreferences={comfortableTypography:false,chapterLabels:false,breadcrumbs:true,entryPagination:true,overview:true};
export function parseReadingPreferences(raw:string|null):ReadingPreferences {
 try{const value=JSON.parse(raw??'null');return Object.fromEntries(Object.entries(defaultReadingPreferences).map(([key,fallback])=>[key,typeof value?.[key]==='boolean'?value[key]:fallback])) as unknown as ReadingPreferences;}catch{return {...defaultReadingPreferences};}
}
