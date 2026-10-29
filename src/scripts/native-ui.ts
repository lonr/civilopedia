import {createNameSearch} from '../lib/name-search.ts';
import {entryHref,type NamedEntry} from '../lib/entries.ts';
import {ui} from '../lib/ui-text.ts';
import type {Sprite} from '../lib/ui-art.ts';
interface NativeContext {locale:{id:string;slug:string};section?:string;title?:string;historyTitles?:Record<string,string>;searchSections:{id:string;title:string;sprite?:Sprite}[];}

/** Native-style controls, implemented independently using browser primitives. */
export function initializeNativeUI(root:HTMLElement,context:NativeContext){
 const {locale}=context;
 const input=root.querySelector<HTMLInputElement>('[data-search-input]')!;
 const results=root.querySelector<HTMLElement>('[data-search-results]')!;
 const status=root.querySelector<HTMLElement>('[data-search-status]')!;
 const searchBox=root.querySelector<HTMLElement>('[data-pedia-search]')!;
 let index:ReturnType<typeof createNameSearch>|undefined;
 let loading:Promise<void>|undefined;
 let active=-1;
 let dismissed=false;
 let resultLinks:HTMLAnchorElement[]=[];
 function hide(){results.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;}
 function select(position:number){
  active=position;
  resultLinks.forEach((link,i)=>link.setAttribute('aria-selected',String(i===active)));
  if(active>=0){input.setAttribute('aria-activedescendant',resultLinks[active].id);resultLinks[active].scrollIntoView({block:'nearest'});}
  else input.removeAttribute('aria-activedescendant');
 }
 function message(text:string){const p=document.createElement('p');p.className='search-message';p.setAttribute('role','presentation');p.textContent=text;results.replaceChildren(p);status.textContent=text;}
 async function load(){
  if(index)return;
  if(!loading)loading=(async()=>{
   const response=await fetch(`/data/catalogs/standard-${encodeURIComponent(locale.id)}.json`);
   if(!response.ok)throw new Error('Catalog unavailable');
   const catalog=await response.json() as NamedEntry[];
   index=createNameSearch(catalog,{ruleset:'standard',locale:locale.id});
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
 input.addEventListener('input',()=>{void update();});
 input.addEventListener('focus',()=>{if(input.value.trim())void update();else void load().catch(()=>{});});
 input.addEventListener('keydown',event=>{
  if(event.key==='Escape'){dismissed=true;hide();event.stopPropagation();return;}
  if(results.hidden)return;
  if(event.key==='ArrowDown' || event.key==='ArrowUp'){
   event.preventDefault();if(resultLinks.length)select((active+(event.key==='ArrowDown'?1:-1)+resultLinks.length)%resultLinks.length);
  }else if(event.key==='Enter' && resultLinks.length){event.preventDefault();location.assign(resultLinks[Math.max(0,active)].href);}
 });
 document.addEventListener('pointerdown',event=>{if(!searchBox.contains(event.target as Node)){dismissed=true;hide();}});
 document.addEventListener('click',event=>{
  root.querySelectorAll<HTMLDetailsElement>('.window-settings[open]').forEach(settings=>{
   if(!settings.contains(event.target as Node))settings.open=false;
  });
 });
 searchBox.addEventListener('focusout',event=>{if(!searchBox.contains(event.relatedTarget as Node)){dismissed=true;hide();}});
 // Native list groups retain their state per chapter, while opening the current group.
 const rail=root.querySelector<HTMLElement>('[data-entry-rail]');
 const groups=[...root.querySelectorAll<HTMLDetailsElement>('[data-entry-group]')];
 for(const group of groups){
  const key=`civilopedia.group.v2.${locale.id}.${context.section}.${group.dataset.entryGroup}`;
  try{group.open=group.querySelector('[aria-current="page"]')!==null || sessionStorage.getItem(key)==='open';}catch{}
  group.addEventListener('toggle',()=>{try{sessionStorage.setItem(key,group.open?'open':'closed');}catch{}});
 }
 if(rail){
  const key=`civilopedia.scroll.${locale.id}.${context.section}`;
  const disclosure=rail.querySelector<HTMLDetailsElement>('.rail-disclosure');
  const compactLayout=matchMedia('(max-width:1023px)');
  const syncRailLayout=()=>{if(disclosure)disclosure.open=!compactLayout.matches;};
  syncRailLayout();
  compactLayout.addEventListener?.('change',syncRailLayout);
  try{rail.scrollTop=Number(sessionStorage.getItem(key)??0);}catch{}
  const current=rail.querySelector<HTMLElement>('[aria-current="page"]');
  if(current && rail.clientHeight && rail.scrollHeight>rail.clientHeight){
   const a=current.getBoundingClientRect(),b=rail.getBoundingClientRect();
   if(a.top<b.top || a.bottom>b.bottom)rail.scrollTop+=a.top-b.top-rail.clientHeight/2;
  }
  window.addEventListener('pagehide',()=>{try{sessionStorage.setItem(key,String(rail.scrollTop));}catch{}});
 }
 const reader=root.querySelector<HTMLElement>('.article-scroll');
 if(reader){
  reader.scrollTop=0;
  window.addEventListener('pageshow',event=>{if(!event.persisted)reader.scrollTop=0;});
 }
 // Keep the native back/forward controls inside the encyclopedia's own history.
 const back=root.querySelector<HTMLButtonElement>('[data-history-back]')!;
 const forward=root.querySelector<HTMLButtonElement>('[data-history-forward]')!;
 const historyKey='civilopedia.navigation.v1';
 type Trail={paths:string[];cursor:number;titles?:Record<string,string>};
 function readTrail():Trail{
  try{
   const value=JSON.parse(sessionStorage.getItem(historyKey)??'null');
   const validPath=(path:unknown)=>{
    if(typeof path!=='string'||!/^\/[a-zA-Z-]+\/standard\/(?:[^/?#]+\/){0,2}$/u.test(path))return false;
    // Malformed percent escapes must not abort initialization while drawing titles.
    const parts=decodeURIComponent(path).split('/');
    return !parts.some(part=>part==='.'||part==='..'||part.includes('\\'));
   };
   if(value && Array.isArray(value.paths) && value.paths.every(validPath) && Number.isInteger(value.cursor) && value.cursor>=0 && value.cursor<value.paths.length){
    const titles=value.titles&&typeof value.titles==='object'?Object.fromEntries(Object.entries(value.titles).filter((item):item is [string,string]=>typeof item[1]==='string')):{};
    return {paths:value.paths,cursor:value.cursor,titles};
   }
  }catch{}
  return {paths:[],cursor:-1};
 }
 let trail=readTrail();
 function syncHistory(){
  trail=readTrail();
  const state=history.state?.civilopediaTrail;
  if(Number.isInteger(state) && trail.paths[state]===location.pathname)trail.cursor=state;
  else if(trail.paths[trail.cursor]!==location.pathname){trail.paths=trail.paths.slice(0,trail.cursor+1);trail.paths.push(location.pathname);trail.cursor=trail.paths.length-1;}
  try{sessionStorage.setItem(historyKey,JSON.stringify(trail));history.replaceState({...history.state,civilopediaTrail:trail.cursor},'');}catch{}
  // The game displays at most ten visits in its horizontal access record.
  const overflow=Math.max(0,trail.paths.length-10);
  if(overflow){trail.paths=trail.paths.slice(overflow);trail.cursor=Math.max(0,trail.cursor-overflow);}
  trail.titles=Object.fromEntries(trail.paths.map(path=>{
   const parts=path.split('/').filter(Boolean);
   const category=parts.length===3?context.searchSections.find(section=>section.id===parts[2]):undefined;
   const title=parts.length===2?ui(locale.id,'overview'):category?.title??trail.titles?.[path]??context.historyTitles?.[path]??decodeURIComponent(parts.at(-1)??'').replace(/^(TECH|CIVIC|DISTRICT|UNIT|BUILDING)_/,'').replaceAll('_',' ');
   return [path,title];
  }));
  if(context.title)trail.titles[location.pathname]=context.title;
  try{sessionStorage.setItem(historyKey,JSON.stringify(trail));history.replaceState({...history.state,civilopediaTrail:trail.cursor},'');}catch{}
  const strip=root.querySelector<HTMLElement>('[data-access-history]');
  if(strip){
   strip.replaceChildren();
   for(const [position,path] of trail.paths.entries()){
    const link=document.createElement('a');link.href=path;link.className='history-visit';link.textContent=trail.titles[path];link.title=trail.titles[path];
    if(position===trail.cursor)link.setAttribute('aria-current','page');
    link.addEventListener('click',event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();trail.cursor=position;try{sessionStorage.setItem(historyKey,JSON.stringify(trail));}catch{}location.assign(path);});
    strip.append(link);
   }
   const active=strip.querySelector<HTMLElement>('[aria-current="page"]');
   if(active)strip.scrollLeft=Math.max(0,active.offsetLeft-strip.offsetLeft-strip.clientWidth+active.offsetWidth);
  }
  back.disabled=trail.cursor<=0;forward.disabled=trail.cursor>=trail.paths.length-1;
 }
 back.addEventListener('click',()=>{if(trail.cursor>0){trail.cursor--;try{sessionStorage.setItem(historyKey,JSON.stringify(trail));}catch{}location.assign(trail.paths[trail.cursor]);}});
 forward.addEventListener('click',()=>{if(trail.cursor<trail.paths.length-1){trail.cursor++;try{sessionStorage.setItem(historyKey,JSON.stringify(trail));}catch{}location.assign(trail.paths[trail.cursor]);}});
 syncHistory();window.addEventListener('pageshow',syncHistory);
 // Escape dismisses transient menus; slash focuses search outside form fields.
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){root.querySelectorAll<HTMLDetailsElement>('.window-settings[open]').forEach(details=>{details.open=false;(details.querySelector('summary') as HTMLElement)?.focus();});}
  if(event.key==='/' && !event.metaKey && !event.ctrlKey && !event.altKey && !(event.target instanceof HTMLElement && (event.target.closest('input,textarea,select') || event.target.isContentEditable))){event.preventDefault();input.focus();}
 });
 root.querySelector('.chapter-tab.selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
 const chapters=[...root.querySelectorAll<HTMLAnchorElement>('.chapter-tab')];
 for(const [i,chapter] of chapters.entries())chapter.addEventListener('keydown',event=>{
  const target=event.key==='ArrowRight'?(i+1)%chapters.length:event.key==='ArrowLeft'?(i+chapters.length-1)%chapters.length:event.key==='Home'?0:event.key==='End'?chapters.length-1:-1;
  if(target>=0){event.preventDefault();chapters[target].focus();}
 });
}
