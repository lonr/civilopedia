import {readingPreferencesKey,parseReadingPreferences,type ReadingPreferences} from '../lib/reading-preferences.ts';
import {ui} from '../lib/ui-text.ts';
export function initializeReadingSettings(root:HTMLElement,locale:{id:string;slug:string},ruleset='standard'){
 let preferences=parseReadingPreferences(null);
 try{preferences=parseReadingPreferences(localStorage.getItem(readingPreferencesKey));}catch{}
 const controls=[...root.querySelectorAll<HTMLInputElement>('[data-reading-preference]')];
 function applyPreferences(){
  Object.assign(document.documentElement.dataset,{comfortableTypography:String(preferences.comfortableTypography),chapterLabels:String(preferences.chapterLabels),breadcrumbs:String(preferences.breadcrumbs),entryPagination:String(preferences.entryPagination)});
  for(const control of controls)control.checked=preferences[control.dataset.readingPreference as keyof ReadingPreferences];
  for(const link of root.querySelectorAll<HTMLAnchorElement>('[data-section-link]')){
   const overview=`/${locale.slug}/${ruleset}/${link.dataset.sectionLink}/`;
   link.href=preferences.overview?overview:(link.dataset.sectionIntro??overview+'INTRO/')||overview;
  }
 }
 applyPreferences();
 for(const control of controls)control.addEventListener('change',()=>{
  preferences={...preferences,[control.dataset.readingPreference!]:control.checked};applyPreferences();
  try{localStorage.setItem(readingPreferencesKey,JSON.stringify(preferences));}catch{
   const warning=root.querySelector<HTMLElement>('[data-storage-warning]')!;warning.textContent=ui(locale.id,'preferencesUnsaved');warning.hidden=false;
  }
 });
 window.addEventListener('storage',event=>{if(event.key===readingPreferencesKey){preferences=parseReadingPreferences(event.newValue);applyPreferences();}});
}
