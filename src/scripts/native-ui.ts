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
 const compactLayout=matchMedia('(max-width:1023px)');
 const toolbar=root.querySelector<HTMLElement>('.workspace-toolbar');
 const searchToggle=root.querySelector<HTMLButtonElement>('[data-search-toggle]');
 const rail=root.querySelector<HTMLElement>('[data-entry-rail]');
 const disclosure=rail?.querySelector<HTMLDetailsElement>('.rail-disclosure');
 const railHome=document.createComment('Entry rail desktop position');
 rail?.before(railHome);
 if(disclosure)disclosure.id='mobile-entry-list';
 // The compact sheet remembers its scroll and group state per visited page, so
 // every history entry owns its own contents state. The desktop sidebar keeps
 // the per-chapter position and groups instead.
 const sheetStateKey=`civilopedia.sheet.v1.${location.pathname}`;
 const desktopScrollKey=`civilopedia.scroll.${locale.id}.${context.section}`;
 function readScrollValue(key:string){
  try{const value=Number(sessionStorage.getItem(key)??0);return Number.isFinite(value)&&value>0?value:0;}catch{return 0;}
 }
 let desktopScroll=readScrollValue(desktopScrollKey);
 let sheetScroll=0;
 const sheetGroups:Record<string,boolean>={};
 try{
  const stored=JSON.parse(sessionStorage.getItem(sheetStateKey)??'null') as {scroll?:unknown;groups?:unknown}|null;
  if(stored && typeof stored.scroll==='number' && Number.isFinite(stored.scroll) && stored.scroll>0)sheetScroll=stored.scroll;
  if(stored && stored.groups && typeof stored.groups==='object')for(const [id,open] of Object.entries(stored.groups as Record<string,unknown>))if(typeof open==='boolean')sheetGroups[id]=open;
 }catch{}
 function persistDesktopScroll(){try{sessionStorage.setItem(desktopScrollKey,String(desktopScroll));}catch{}}
 function persistSheetState(){try{sessionStorage.setItem(sheetStateKey,JSON.stringify({scroll:sheetScroll,groups:sheetGroups}));}catch{}}
 const railScroller=rail;
 if(railScroller)railScroller.addEventListener('scroll',()=>{desktopScroll=railScroller.scrollTop;},{passive:true});
 const sheetScroller=disclosure;
 if(sheetScroller)sheetScroller.addEventListener('scroll',()=>{sheetScroll=sheetScroller.scrollTop;},{passive:true});
 function syncRailToggle(){
  const trigger=root.querySelector<HTMLElement>('.history-visit[aria-controls]');
  trigger?.setAttribute('aria-expanded',String(disclosure?.open??false));
 }
 function syncRailTop(){
  if(!toolbar)return;
  // The compact contents sheet fills the screen, so it starts at the toolbar's
  // current lower edge instead of a fixed offset.
  toolbar.style.setProperty('--entry-rail-top',`${Math.max(0,Math.round(toolbar.getBoundingClientRect().bottom))}px`);
 }
 function setPageInert(inert:boolean){
  for(const element of root.querySelectorAll<HTMLElement>('.page-grid, .site-footer'))element.inert=inert;
 }
 function setRailOpen(open:boolean){
  if(!disclosure)return;
  if(open)syncRailTop();
  disclosure.open=open;
  // Reopening the sheet returns to the page's remembered scroll position.
  if(open && compactLayout.matches)disclosure.scrollTop=sheetScroll;
  if(!open){
   if(compactLayout.matches)persistSheetState();
   else persistDesktopScroll();
  }
  // The sheet covers the reading page, so focus must not move behind it.
  setPageInert(open && compactLayout.matches);
  syncRailToggle();
 }
 function closeRail(){if(compactLayout.matches)setRailOpen(false);}
 function toggleRail(){
  closeSearch();
  setRailOpen(!disclosure?.open);
 }
 function closeSearch(restoreFocus=false){
  dismissed=true;
  hide();
  toolbar?.classList.remove('search-open');
  searchToggle?.setAttribute('aria-expanded','false');
  if(restoreFocus)searchToggle?.focus();
 }
 function openSearch(){
  closeRail();
  toolbar?.classList.add('search-open');
  searchToggle?.setAttribute('aria-expanded','true');
  input.focus();
 }
 searchToggle?.addEventListener('click',openSearch);
 root.querySelector('[data-search-close]')?.addEventListener('click',()=>closeSearch(true));
 disclosure?.addEventListener('toggle',()=>{
  if(!disclosure.open)setPageInert(false);
  syncRailToggle();
  // Closing the full-screen sheet must not leave keyboard focus on hidden rows.
  if(!disclosure.open && compactLayout.matches && disclosure.contains(document.activeElement))root.querySelector<HTMLElement>('.history-visit[aria-controls]')?.focus();
 });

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
  if(event.key==='Escape'){closeSearch(compactLayout.matches);event.stopPropagation();return;}
  if(results.hidden)return;
  if(event.key==='ArrowDown' || event.key==='ArrowUp'){
   event.preventDefault();if(resultLinks.length)select((active+(event.key==='ArrowDown'?1:-1)+resultLinks.length)%resultLinks.length);
  }else if(event.key==='Enter' && resultLinks.length){event.preventDefault();location.assign(resultLinks[Math.max(0,active)].href);}
 });
 document.addEventListener('pointerdown',event=>{
  const target=event.target as Node;
  if(!searchBox.contains(target) && !searchToggle?.contains(target))closeSearch();
  const railTrigger=target instanceof HTMLElement && target.closest('.history-visit[aria-controls]');
  if(!rail?.contains(target) && !railTrigger)closeRail();
 });
 document.addEventListener('click',event=>{
  root.querySelectorAll<HTMLDetailsElement>('.window-settings[open]').forEach(settings=>{
   if(!settings.contains(event.target as Node))settings.open=false;
  });
 });
 searchBox.addEventListener('focusout',event=>{if(!searchBox.contains(event.relatedTarget as Node))closeSearch();});
 // EntryRail restores the desktop groups while parsing. The compact sheet keeps
 // its own expansion per visited page, including a deliberately closed group
 // that holds the current entry.
 const groups=[...root.querySelectorAll<HTMLDetailsElement>('[data-entry-group]')];
 for(const group of groups){
  const id=group.dataset.entryGroup!;
  const sectionKey=`civilopedia.group.v2.${locale.id}.${context.section}.${id}`;
  const revealsCurrent=group.querySelector('[aria-current="page"]')!==null;
  if(compactLayout.matches){
   group.open=Object.hasOwn(sheetGroups,id)?sheetGroups[id]:revealsCurrent;
  }else{
   try{group.open=revealsCurrent || sessionStorage.getItem(sectionKey)==='open';}catch{}
  }
  group.addEventListener('toggle',()=>{
   if(compactLayout.matches){
    sheetGroups[id]=group.open;
    persistSheetState();
   }else{
    try{sessionStorage.setItem(sectionKey,group.open?'open':'closed');}catch{}
   }
  });
 }
 if(rail){
  let wasCompact=compactLayout.matches;
  const syncRailLayout=()=>{
   if(compactLayout.matches && toolbar)toolbar.append(rail);
   else railHome.after(rail);
   if(compactLayout.matches!==wasCompact){
    if(wasCompact)persistSheetState();
    else persistDesktopScroll();
    wasCompact=compactLayout.matches;
   }
   setRailOpen(!compactLayout.matches);
   if(!compactLayout.matches)rail.scrollTop=desktopScroll;
  };
  syncRailLayout();
  compactLayout.addEventListener?.('change',syncRailLayout);
  // Keep the open sheet aligned with the toolbar after viewport or font changes,
  // and let it grow to the full screen if the page scrolls past the toolbar.
  const syncOpenRailTop=()=>{if(disclosure?.open)syncRailTop();};
  window.addEventListener('resize',syncOpenRailTop);
  window.addEventListener('scroll',syncOpenRailTop,{passive:true});
  const current=rail.querySelector<HTMLElement>('[aria-current="page"]');
  if(current && rail.clientHeight && rail.scrollHeight>rail.clientHeight){
   const a=current.getBoundingClientRect(),b=rail.getBoundingClientRect();
   if(a.top<b.top || a.bottom>b.bottom)rail.scrollTop+=a.top-b.top-rail.clientHeight/2;
  }
  window.addEventListener('pagehide',()=>{persistDesktopScroll();persistSheetState();});
 }
 const reader=root.querySelector<HTMLElement>('.article-scroll');
 if(reader){
  reader.scrollTop=0;
  window.addEventListener('pageshow',event=>{if(!event.persisted)reader.scrollTop=0;});
 }
 // Keep the native back/forward controls inside the encyclopedia's own history.
 // A visit is identified by its path, not by its trail index: deduplication
 // and trimming change indices, so an index stored in history.state
 // goes stale and would make a browser back/forward look like a new visit,
 // silently discarding records.
 const back=root.querySelector<HTMLButtonElement>('[data-history-back]')!;
 const forward=root.querySelector<HTMLButtonElement>('[data-history-forward]')!;
 const historyKey='civilopedia.navigation.v1';
 const historyScrollKey='civilopedia.history.scroll.v1';
 const maxVisits=50;
 type Trail={paths:string[];ids:string[];cursor:number;titles?:Record<string,string>};
 function readTrail():Trail{
  try{
   const value=JSON.parse(sessionStorage.getItem(historyKey)??'null');
   const validPath=(path:unknown)=>{
    if(typeof path!=='string'||!/^\/[a-zA-Z-]+\/standard\/(?:[^/?#]+\/){0,2}$/u.test(path))return false;
    try{
     // A malformed percent escape drops this record, not the whole trail.
     const parts=decodeURIComponent(path).split('/');
     return !parts.some(part=>part==='.'||part==='..'||part.includes('\\'));
    }catch{return false;}
   };
   if(!value || !Array.isArray(value.paths))return {paths:[],ids:[],cursor:-1};
   const rawPaths=value.paths as unknown[];
   const rawIds=Array.isArray(value.ids)?value.ids as unknown[]:[];
   const rawCursor=Number.isInteger(value.cursor)&&value.cursor>=0&&value.cursor<rawPaths.length?value.cursor as number:rawPaths.length-1;
   const records=rawPaths.map((path,index)=>({path,index})).filter((record):record is {path:string;index:number}=>validPath(record.path));
   // A page appears once. Repetitions keep their newest occurrence, so a
   // duplicate left by an older trail version also collapses on reload.
   const newest=new Map<string,number>();
   records.forEach((record,index)=>newest.set(record.path,index));
   const unique=records.filter((record,index)=>newest.get(record.path)===index);
   const used=new Set<string>();
   let generated=0;
   const ids=unique.map(record=>{
    let id=typeof rawIds[record.index]==='string'&&(rawIds[record.index] as string).length>0?rawIds[record.index] as string:undefined;
    if(id&&used.has(id))id=undefined;
    if(!id){do{id=`r${++generated}`;}while(used.has(id));}
    used.add(id);
    return id;
   });
   const paths=unique.map(record=>record.path);
   let cursor=typeof rawPaths[rawCursor]==='string'?paths.indexOf(rawPaths[rawCursor] as string):-1;
   if(cursor<0)cursor=paths.length-1;
   if(paths.length>maxVisits){const drop=paths.length-maxVisits;paths.splice(0,drop);ids.splice(0,drop);cursor=Math.max(0,cursor-drop);}
   const titles=value.titles&&typeof value.titles==='object'?Object.fromEntries(Object.entries(value.titles).filter((item):item is [string,string]=>typeof item[1]==='string')):{};
   return {paths,ids,cursor,titles};
  }catch{}
  return {paths:[],ids:[],cursor:-1};
 }
 let trail=readTrail();
 let pendingVisitId:string|undefined;
 let visitSequence=0;
 function newVisitId(){visitSequence+=1;return `${Date.now().toString(36)}-${visitSequence.toString(36)}-${Math.random().toString(36).slice(2,6)}`;}
 function trimTrail(){
  const excess=trail.paths.length-maxVisits;
  if(excess>0){trail.paths.splice(0,excess);trail.ids.splice(0,excess);trail.cursor=Math.max(0,trail.cursor-excess);}
 }
 /** Links and language switches append a visit, removing its older occurrence.
  * Selecting a history record only moves the cursor; later records stay intact. */
 function rememberVisit(path:string){
  for(let index=trail.paths.length-1;index>=0;index--){
   if(trail.paths[index]!==path)continue;
   trail.paths.splice(index,1);
   trail.ids.splice(index,1);
  }
  trail.paths.push(path);trail.ids.push(newVisitId());
  trail.cursor=trail.paths.length-1;
  trimTrail();
 }
 function saveTrail(){
  // Persist the destination for the next document without moving this page's
  // cursor: another click must still be relative to the entry on screen.
  const pendingPosition=pendingVisitId===undefined?-1:trail.ids.indexOf(pendingVisitId);
  try{sessionStorage.setItem(historyKey,JSON.stringify({...trail,cursor:pendingPosition>=0?pendingPosition:trail.cursor}));}catch{}
 }
 function writeHistoryState(){
  try{
   const current=history.state;
   const next=current && typeof current==='object'?{...current as Record<string,unknown>}:{};
   // The id identifies this exact visit, so repeated paths stay distinguishable.
   next.civilopediaVisit=trail.ids[trail.cursor];
   delete next.civilopediaPath;
   delete next.civilopediaTrail;
   history.replaceState(next,'');
  }catch{}
 }
 function navigateHistory(position:number){
  if(position<0 || position>=trail.paths.length || position===trail.cursor)return;
  pendingVisitId=trail.ids[position];
  saveTrail();
  location.assign(trail.paths[position]);
 }
 // Restore the strip's horizontal position, then reveal the current visit only
 // if it lies outside the viewport. Tapping a visible record must not move it.
 let historyScrollRestored=false;
 function revealActiveVisit(strip:HTMLElement){
  const active=strip.querySelector<HTMLElement>('[aria-current="page"]');
  if(!active)return;
  const item=active.getBoundingClientRect(),view=strip.getBoundingClientRect();
  if(item.left<view.left)strip.scrollLeft+=item.left-view.left;
  else if(item.right>view.right)strip.scrollLeft+=item.right-view.right;
 }
 function syncHistory(event?:PageTransitionEvent){
  // A bfcached page keeps an old in-memory trail. Re-read the shared session
  // before writing, or a browser Back would erase visits recorded since.
  if(event?.persisted){pendingVisitId=undefined;trail=readTrail();}
  const path=location.pathname;
  const currentState=history.state;
  const state=currentState && typeof currentState==='object'?currentState as Record<string,unknown>:{};
  const stateId=typeof state.civilopediaVisit==='string'?state.civilopediaVisit:undefined;
  const statePath=typeof state.civilopediaPath==='string'?state.civilopediaPath:undefined;
  const legacyIndex=Number.isInteger(state.civilopediaTrail)?state.civilopediaTrail as number:undefined;
  // An entry with state already existed in the browser stack: this is a back,
  // forward, history-strip, or same-page navigation. Keep every record.
  if(stateId!==undefined){
   // A deduplicated or trimmed record may be gone; select the surviving page.
   const byId=trail.ids.indexOf(stateId);
   const byPath=trail.paths.indexOf(path);
   if(byId>=0 && trail.paths[byId]===path)trail.cursor=byId;
   else if(byPath>=0)trail.cursor=byPath;
   else rememberVisit(path);
  }else if(statePath===path || (statePath===undefined && legacyIndex!==undefined)){
   // Older entries identify the visit by path; migrate them on first use.
   const index=trail.paths.indexOf(path);
   if(index>=0)trail.cursor=index;
   else rememberVisit(path);
  }else if(trail.paths[trail.cursor]===path){
   // Reloading the current visit keeps its position and forward records.
  }else{
   rememberVisit(path);
  }
  trail.titles=Object.fromEntries(trail.paths.map(path=>{
   const parts=path.split('/').filter(Boolean);
   const category=parts[0]===locale.slug && parts.length===3?context.searchSections.find(section=>section.id===parts[2]):undefined;
   // Each visit keeps the language it was recorded in. Translate only a new
   // path; an existing path must not change label when the page language does.
   const title=trail.titles?.[path]??(path===location.pathname?context.title:undefined)??context.historyTitles?.[path]??(parts.length===2?ui(parts[0].replaceAll('-','_'),'overview'):category?.title??decodeURIComponent(parts.at(-1)??'').replace(/^(TECH|CIVIC|DISTRICT|UNIT|BUILDING)_/,'').replaceAll('_',' '));
   return [path,title];
  }));
  saveTrail();writeHistoryState();
  const strip=root.querySelector<HTMLElement>('[data-access-history]');
  if(strip){
   strip.replaceChildren();
   for(const [position,path] of trail.paths.entries()){
    const link=document.createElement('a');link.href=path;link.className='history-visit';link.title=trail.titles[path];
    // The label is wrapped so the compact layout can reserve the bold width.
    const label=document.createElement('span');label.className='history-label';label.textContent=trail.titles[path];
    link.dataset.label=trail.titles[path];link.append(label);
    if(position===trail.cursor){
     link.setAttribute('aria-current','page');
     if(compactLayout.matches && disclosure){
      link.setAttribute('role','button');link.setAttribute('aria-controls',disclosure.id);link.setAttribute('aria-expanded',String(disclosure.open));
      link.setAttribute('aria-label',`${trail.titles[path]} · ${ui(locale.id,'contents')}`);
      link.title=`${trail.titles[path]} · ${ui(locale.id,'contents')}`;
      link.addEventListener('keydown',event=>{if(event.key===' '){event.preventDefault();link.click();}});
     }
    }
    link.addEventListener('click',event=>{
     if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
     event.preventDefault();
     if(position===trail.cursor && compactLayout.matches && disclosure)toggleRail();
     else navigateHistory(position);
    });
    strip.append(link);
   }
   if(!historyScrollRestored){strip.scrollLeft=readScrollValue(historyScrollKey);historyScrollRestored=true;}
   revealActiveVisit(strip);
  }
  back.disabled=trail.cursor<=0;forward.disabled=trail.cursor>=trail.paths.length-1;
 }
 back.addEventListener('click',()=>navigateHistory(trail.cursor-1));
 forward.addEventListener('click',()=>navigateHistory(trail.cursor+1));
 window.addEventListener('pagehide',()=>{
  const strip=root.querySelector<HTMLElement>('[data-access-history]');
  if(strip)try{sessionStorage.setItem(historyScrollKey,String(strip.scrollLeft));}catch{}
 });
 syncHistory();window.addEventListener('pageshow',syncHistory);
 compactLayout.addEventListener?.('change',()=>{closeSearch();syncHistory();});
 // Escape dismisses transient menus; slash focuses search outside form fields.
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
   if(compactLayout.matches && disclosure?.open){
    closeRail();
    root.querySelector<HTMLElement>('.history-visit[aria-current=page]')?.focus();
   }
   if(toolbar?.classList.contains('search-open'))closeSearch(compactLayout.matches);
   root.querySelectorAll<HTMLDetailsElement>('.window-settings[open]').forEach(details=>{
    details.open=false;
    details.querySelector('summary')?.focus();
   });
  }
  if(event.key==='/' && !event.metaKey && !event.ctrlKey && !event.altKey && !(event.target instanceof HTMLElement && (event.target.closest('input,textarea,select') || event.target.isContentEditable))){event.preventDefault();openSearch();}
 });
 // Full-page navigation must retain the user's position in the chapter strip.
 // scrollIntoView also scrolls ancestors, including the mobile document.
 const chapterStrip=root.querySelector<HTMLElement>('.chapter-navigation');
 if(chapterStrip){
  const key=`civilopedia.chapters.scroll.${locale.id}`;
  let restored=false;
  try{
   const saved=sessionStorage.getItem(key);
   if(saved!==null && Number.isFinite(Number(saved)) && Number(saved)>=0){
    chapterStrip.scrollLeft=Number(saved);restored=true;
   }
  }catch{}
  if(!restored){
   const selected=chapterStrip.querySelector<HTMLElement>('.chapter-tab.selected');
   if(selected){
    const item=selected.getBoundingClientRect(),strip=chapterStrip.getBoundingClientRect();
    if(item.left<strip.left)chapterStrip.scrollLeft+=item.left-strip.left;
    else if(item.right>strip.right)chapterStrip.scrollLeft+=item.right-strip.right;
   }
  }
  window.addEventListener('pagehide',()=>{
   try{sessionStorage.setItem(key,String(chapterStrip.scrollLeft));}catch{}
  });
 }
 const chapters=[...root.querySelectorAll<HTMLAnchorElement>('.chapter-tab')];
 for(const [i,chapter] of chapters.entries())chapter.addEventListener('keydown',event=>{
  const target=event.key==='ArrowRight'?(i+1)%chapters.length:event.key==='ArrowLeft'?(i+chapters.length-1)%chapters.length:event.key==='Home'?0:event.key==='End'?chapters.length-1:-1;
  if(target>=0){event.preventDefault();chapters[target].focus();}
 });
}
