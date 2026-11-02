import {initializeChapterTooltips} from './chapter-tooltips';
import {languageStorageKey} from '../lib/start-page';
import {entryHref,type NamedEntry} from '../lib/entries';
import {initializeReadingSettings} from './reading-settings';
import {restoreTabs} from '../lib/tab-storage';
import {ui} from '../lib/ui-text';
import {initializeNativeUI} from './native-ui';
import {initializeNativeScale} from './native-scale';
const root=document.querySelector<HTMLElement>('[data-workspace]');
if(root){
 initializeNativeScale(root);
 const context=JSON.parse(root.dataset.workspace!);
 // Recover names for the existing trail without rewriting legacy saved tabs.
 try{context.historyTitles=Object.fromEntries(restoreTabs({getItem:key=>localStorage.getItem(key),setItem:()=>{}}).workspace.tabs.map(tab=>[entryHref(tab.entry),tab.title]));}catch{}
 initializeNativeUI(root,context);
 const {locale,locales,current,section}=context as {locale:{id:string;slug:string};locales:{id:string;slug:string}[];current?:NamedEntry;section?:string};
 try{localStorage.setItem(languageStorageKey,locale.slug);}catch{}
 initializeReadingSettings(root,locale);
 initializeChapterTooltips(root);
 document.querySelector<HTMLSelectElement>('[data-language-switch]')?.addEventListener('change',event=>{
  const slug=(event.target as HTMLSelectElement).value;
  // Map BCP-47 route slugs back to engine locale IDs for persistent tab identities.
  const language=locales.find(l=>l.slug===slug);if(!language)return;
  try{localStorage.setItem(languageStorageKey,language.slug);}catch{}
  location.assign(current?entryHref({...current,locale:language.id}):`/${slug}/standard/${section?`${encodeURIComponent(section)}/`:''}`);
 });
 const toggle=document.querySelector<HTMLButtonElement>('[data-theme-toggle]')!;
 const updateTheme=()=>{const light=document.documentElement.dataset.theme==='light';toggle.textContent=light?'☾':'☼';toggle.title=ui(locale.id,light?'dark':'light');toggle.setAttribute('aria-label',toggle.title);};
 updateTheme();toggle.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;try{localStorage.setItem('civilopedia.theme',next);}catch{}updateTheme();});
}
