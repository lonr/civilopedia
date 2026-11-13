import {createNameSearch} from '../lib/name-search.ts';
import {entryHref,type NamedEntry} from '../lib/entries.ts';
import {ui} from '../lib/ui-text.ts';
import type {Sprite} from '../lib/ui-art.ts';

interface NativeContext {
 locale:{id:string;slug:string};
 ruleset?:string;
 searchSections:{id:string;title:string;sprite?:Sprite}[];
}

/** Search controls implemented with browser primitives. */
export function initializeNativeUI(root:HTMLElement,context:NativeContext){
 const {locale,ruleset='standard'}=context;
 const input=root.querySelector<HTMLInputElement>('[data-search-input]')!;
 const results=root.querySelector<HTMLElement>('[data-search-results]')!;
 const status=root.querySelector<HTMLElement>('[data-search-status]')!;
 const searchBox=root.querySelector<HTMLElement>('[data-pedia-search]')!;
 let index:ReturnType<typeof createNameSearch>|undefined;
 let loading:Promise<void>|undefined;
 let active=-1;
 let dismissed=false;
 let composing=false;
 let resultLinks:HTMLAnchorElement[]=[];
 const toolbar=root.querySelector<HTMLElement>('.workspace-toolbar');
 const searchToggle=root.querySelector<HTMLButtonElement>('[data-search-toggle]');

 function hide(){results.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;}
 function select(position:number){
  active=position;
  resultLinks.forEach((link,i)=>link.setAttribute('aria-selected',String(i===active)));
  if(active>=0){
   input.setAttribute('aria-activedescendant',resultLinks[active].id);
   const link=resultLinks[active];
   const top=link.offsetTop,bottom=top+link.offsetHeight;
   if(top<results.scrollTop)results.scrollTop=top;
   else if(bottom>results.scrollTop+results.clientHeight)results.scrollTop=bottom-results.clientHeight;
  }else input.removeAttribute('aria-activedescendant');
 }
 function message(text:string){const p=document.createElement('p');p.className='search-message';p.setAttribute('role','presentation');p.textContent=text;results.replaceChildren(p);status.textContent=text;}
 async function load(){
  if(index)return;
  if(!loading)loading=(async()=>{
   const response=await fetch(`/data/catalogs/${ruleset}-${encodeURIComponent(locale.id)}.json`);
   if(!response.ok)throw new Error('Catalog unavailable');
   const catalog=await response.json() as NamedEntry[];
   index=createNameSearch(catalog,{ruleset,locale:locale.id});
  })().finally(()=>{loading=undefined;});
  await loading;
 }
 async function update(){
  if(!input.value.trim()){hide();status.textContent='';return;}
  dismissed=false;results.hidden=false;input.setAttribute('aria-expanded','true');
  if(!index){resultLinks=[];active=-1;input.removeAttribute('aria-activedescendant');message(ui(locale.id,'loading'));}
  try{await load();}catch{
   if(dismissed || !input.value.trim())return;
   message(ui(locale.id,'loadFailed'));
   const retry=document.createElement('button');retry.textContent=ui(locale.id,'retry');retry.className='search-retry';retry.addEventListener('click',()=>{input.focus();void update();});results.append(retry);return;
  }
  if(dismissed || !input.value.trim())return;
  const matches=index!(input.value);resultLinks=[];active=-1;input.removeAttribute('aria-activedescendant');results.replaceChildren();
  if(!matches.length){message(ui(locale.id,'noResults'));return;}
  status.textContent=`${matches.length} ${ui(locale.id,'searchResults')}`;
  for(const {entry} of matches.slice(0,60)){
   const link=document.createElement('a');link.href=entryHref(entry);link.className='search-result';link.id=`search-result-${resultLinks.length}`;link.role='option';link.setAttribute('aria-selected','false');link.tabIndex=-1;
   const section=context.searchSections.find(s=>s.id===entry.sectionId);
   if(section?.sprite){const s=section.sprite;const scale=32/s.cell;const icon=document.createElement('span');icon.className='game-icon';icon.setAttribute('aria-hidden','true');Object.assign(icon.style,{width:'32px',height:'32px',backgroundImage:`url(${s.src})`,backgroundSize:`${s.width*scale}px ${s.height*scale}px`,backgroundPosition:`${-s.x*scale}px ${-s.y*scale}px`});link.append(icon);}
   const copy=document.createElement('span');copy.className='result-copy';const name=document.createElement('span');name.textContent=entry.name;const category=document.createElement('small');category.textContent=section?.title??entry.sectionId;copy.append(name,category);link.append(copy);const position=resultLinks.length;
   link.addEventListener('pointermove',()=>select(position));link.addEventListener('mousedown',event=>event.preventDefault());resultLinks.push(link);results.append(link);
  }
 }
 function closeSearch(restoreFocus=false){
  dismissed=true;hide();toolbar?.classList.remove('search-open');searchToggle?.setAttribute('aria-expanded','false');
  if(restoreFocus&&searchToggle&&window.getComputedStyle(searchToggle).display!=='none')searchToggle.focus();
 }
 function openSearch(){toolbar?.classList.add('search-open');searchToggle?.setAttribute('aria-expanded','true');input.focus();}

 searchToggle?.addEventListener('click',openSearch);
 root.querySelector('[data-search-close]')?.addEventListener('click',()=>closeSearch(true));
 input.addEventListener('compositionstart',()=>{composing=true;dismissed=true;hide();});
 input.addEventListener('compositionend',()=>{
  composing=false;
  if(document.activeElement===input)void update();
 });
 input.addEventListener('input',event=>{if(!composing&&!(event as InputEvent).isComposing)void update();});
 input.addEventListener('focus',()=>{if(input.value.trim())void update();else void load().catch(()=>{});});
 input.addEventListener('keydown',event=>{
  if(composing||event.isComposing)return;
  if(event.key==='Escape'){closeSearch(true);event.stopPropagation();return;}
  if(results.hidden)return;
  if(event.key==='ArrowDown' || event.key==='ArrowUp'){
   const count=resultLinks.length;
   if(!count)return;
   event.preventDefault();
   const down=event.key==='ArrowDown';
   select(active<0?(down?0:count-1):(active+(down?1:-1)+count)%count);
  }else if(event.key==='Enter' && resultLinks.length){event.preventDefault();location.assign(resultLinks[Math.max(0,active)].href);}
 });
 document.addEventListener('pointerdown',event=>{
  const target=event.target as Node;
  if(!searchBox.contains(target) && !searchToggle?.contains(target))closeSearch();
 });
 document.addEventListener('click',event=>{
  root.querySelectorAll<HTMLDetailsElement>('.window-settings[open]').forEach(settings=>{
   if(!settings.contains(event.target as Node))settings.open=false;
  });
 });
 searchBox.addEventListener('focusout',event=>{if(!searchBox.contains(event.relatedTarget as Node))closeSearch();});
 document.addEventListener('keydown',event=>{
  if(composing||event.isComposing)return;
  if(event.key==='Escape'){
   if(toolbar?.classList.contains('search-open'))closeSearch(true);
   root.querySelectorAll<HTMLDetailsElement>('.window-settings[open]').forEach(details=>{
    details.open=false;details.querySelector('summary')?.focus();
   });
  }
  if(event.key==='/' && !event.metaKey && !event.ctrlKey && !event.altKey && !(event.target instanceof HTMLElement && (event.target.closest('input,textarea,select') || event.target.isContentEditable))){event.preventDefault();openSearch();}
 });
}
