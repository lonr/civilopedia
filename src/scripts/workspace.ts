import {initializeChapterTooltips} from './chapter-tooltips';
import {entryHref,type NamedEntry} from '../lib/entries';
import {initializeReadingSettings} from './reading-settings';
import {ui} from '../lib/ui-text';
import {initializeNativeUI} from './native-ui';
import {initializeNativeScale} from './native-scale';
const root=document.querySelector<HTMLElement>('[data-workspace]');
if(root){
 initializeNativeScale(root);
 const context=JSON.parse(root.dataset.workspace!);
 initializeNativeUI(root,context);
 const {locale,locales,current,section,ruleset}=context as {locale:{id:string;slug:string};locales:{id:string;slug:string}[];current?:NamedEntry;section?:string;ruleset:string};
 initializeReadingSettings(root,locale,ruleset);
 initializeChapterTooltips(root);
 document.querySelector<HTMLSelectElement>('[data-language-switch]')?.addEventListener('change',event=>{
  const slug=(event.target as HTMLSelectElement).value;
  const language=locales.find(l=>l.slug===slug);if(!language)return;
  location.assign(current?entryHref({...current,locale:language.id}):`/${slug}/${ruleset}/${section?`${encodeURIComponent(section)}/`:''}`);
 });
 root.querySelector<HTMLSelectElement>('[data-ruleset-switch]')?.addEventListener('change',event=>{
  location.assign((event.target as HTMLSelectElement).value);
 });
 const toggle=document.querySelector<HTMLButtonElement>('[data-theme-toggle]')!;
 const updateTheme=()=>{const light=document.documentElement.dataset.theme==='light';toggle.textContent=light?'☾':'☼';toggle.title=ui(locale.id,light?'dark':'light');toggle.setAttribute('aria-label',toggle.title);};
 updateTheme();toggle.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;try{localStorage.setItem('civilopedia.theme',next);}catch{}updateTheme();});
}
