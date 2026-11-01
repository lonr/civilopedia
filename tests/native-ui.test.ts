import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {initializeNativeUI} from '../src/scripts/native-ui.ts';

const context={locale:{id:'en_US',slug:'en-US'},section:'UNITS',title:'Warrior',searchSections:[{id:'UNITS',title:'Units'}]};
const warrior='/en-US/standard/UNITS/UNIT_WARRIOR/';
const archer='/en-US/standard/UNITS/UNIT_ARCHER/';
const overview='/en-US/standard/';
const fixture=`<div id="root"><div class="workspace-toolbar"><button data-search-toggle aria-expanded="false">Search</button><search data-pedia-search><input data-search-input aria-expanded="false"/><button data-search-close>Close</button><div data-search-results hidden></div><span data-search-status></span></search><div data-access-history></div><button data-history-back></button><button data-history-forward></button></div><aside data-entry-rail><details open class="rail-disclosure"><details open data-entry-group="ERA_ANCIENT"><summary>Ancient</summary><a aria-current="page">Warrior</a></details><details open data-entry-group="ERA_CLASSICAL"><summary>Classical</summary><a>Swordsman</a></details></details></aside><details class="window-settings"><summary>Settings</summary></details><div class="page-grid"></div><footer class="site-footer"></footer></div>`;
const catalog=[{ruleset:'standard',locale:'en_US',sectionId:'UNITS',pageId:'UNIT_WARRIOR',name:'Warrior'},{ruleset:'standard',locale:'en_US',sectionId:'UNITS',pageId:'UNIT_EAGLE_WARRIOR',name:'Eagle Warrior'}];
async function flush(){await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));}
function setup(t:test.TestContext,options:{path?:string;trail?:unknown;state?:number;statePath?:string;stateVisit?:string;mobile?:boolean;pageContext?:typeof context;load?:()=>Promise<Response>}={}){
 const window=new Window({url:'http://civilopedia.test'+(options.path??warrior)});
 window.document.body.innerHTML=fixture;
 const assignments:string[]=[];
 const layoutQuery=new window.EventTarget() as InstanceType<typeof window.EventTarget>&{matches:boolean};
 layoutQuery.matches=options.mobile??false;
 const values:Record<string,unknown>={window,document:window.document,HTMLElement:window.HTMLElement,HTMLInputElement:window.HTMLInputElement,sessionStorage:window.sessionStorage,history:window.history,location:{pathname:options.path??warrior,assign:(href:string)=>assignments.push(href)},matchMedia:()=>layoutQuery,fetch:options.load??(async()=>new Response(JSON.stringify(catalog)))};
 const previous=new Map(Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const [key,value] of Object.entries(values))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 t.after(()=>{window.happyDOM.abort();for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}});
 if(options.trail)window.sessionStorage.setItem('civilopedia.navigation.v1',JSON.stringify(options.trail));
 if(options.state!==undefined)window.history.replaceState({civilopediaTrail:options.state},'');
 if(options.statePath!==undefined)window.history.replaceState({civilopediaPath:options.statePath},'');
 if(options.stateVisit!==undefined)window.history.replaceState({civilopediaVisit:options.stateVisit},'');
 const root=window.document.querySelector('#root') as unknown as HTMLElement;
 const input=root.querySelector<HTMLInputElement>('[data-search-input]')!;
 const results=root.querySelector<HTMLElement>('[data-search-results]')!;
 return {window,root,input,results,assignments,layoutQuery,start:()=>initializeNativeUI(root,options.pageContext??context)};
}

function placeHistoryStrip(h:ReturnType<typeof setup>,strip:HTMLElement,activeLeft:number){
 const prototype=h.window.HTMLElement.prototype as unknown as {getBoundingClientRect(this:unknown):DOMRect};
 prototype.getBoundingClientRect=function(){
  const element=this as HTMLElement;
  if(element===strip)return new h.window.DOMRect(0,0,300,44) as unknown as DOMRect;
  if(element.hasAttribute('aria-current'))return new h.window.DOMRect(activeLeft,0,100,44) as unknown as DOMRect;
  return new h.window.DOMRect(0,0,0,0) as unknown as DOMRect;
 };
}

test('native search renders ranked names and opens the selected result with the keyboard',async t=>{
 const h=setup(t);h.start();h.input.value='warrior';h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);await flush();
 assert.equal(h.results.hidden,false);assert.equal(h.input.getAttribute('aria-expanded'),'true');
 assert.deepEqual([...h.results.querySelectorAll('.result-copy>span')].map(x=>x.textContent),['Warrior','Eagle Warrior']);
 h.input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'ArrowDown'}) as unknown as Event);
 assert.equal(h.input.getAttribute('aria-activedescendant'),'search-result-0');
 h.input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'ArrowDown'}) as unknown as Event);
 h.input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Enter'}) as unknown as Event);
 assert.equal(h.assignments[0],'http://civilopedia.test/en-US/standard/UNITS/UNIT_EAGLE_WARRIOR/');
 h.input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Escape'}) as unknown as Event);assert.equal(h.results.hidden,true);
 h.input.value='';h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);assert.equal(h.input.getAttribute('aria-expanded'),'false');
});

test('dismissed search stays closed when a pending catalog finishes loading',async t=>{
 let complete!:(response:Response)=>void;
 const h=setup(t,{load:()=>new Promise(resolve=>{complete=resolve;})});h.start();
 h.input.value='warrior';h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);
 h.input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Escape'}) as unknown as Event);
 complete(new Response(JSON.stringify(catalog)));await flush();
 assert.equal(h.results.hidden,true);assert.equal(h.results.querySelectorAll('.search-result').length,0);
});

test('search recovers from a catalog failure and announces no matches',async t=>{
 let requests=0;
 const h=setup(t,{load:async()=>++requests===1?new Response('',{status:503}):new Response(JSON.stringify(catalog))});h.start();
 h.input.value='missing';h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);await flush();assert.ok(h.results.querySelector('.search-retry'));
 (h.results.querySelector('.search-retry') as HTMLButtonElement).click();await flush();
 assert.equal(h.results.textContent,'No matching entries.');assert.equal(requests,2);
});

test('mobile contents remember group expansion per visited page and collapse the index',async t=>{
 const h=setup(t,{mobile:true});
 const sheetKey=`civilopedia.sheet.v1.${warrior}`;
 h.window.sessionStorage.setItem(sheetKey,JSON.stringify({scroll:0,groups:{ERA_ANCIENT:false}}));h.start();await flush();
 const current=h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_ANCIENT"]')!;
 const other=h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_CLASSICAL"]')!;
 assert.equal(current.open,false,'a collapsed current group stays collapsed for that page');
 assert.equal(other.open,false);assert.equal(h.root.querySelector<HTMLDetailsElement>('.rail-disclosure')!.open,false);
 other.open=true;other.dispatchEvent(new h.window.Event('toggle') as unknown as Event);
 const stored=JSON.parse(h.window.sessionStorage.getItem(sheetKey)!);
 assert.equal(stored.groups.ERA_CLASSICAL,true);assert.equal(stored.groups.ERA_ANCIENT,false);
 assert.equal(h.window.sessionStorage.getItem('civilopedia.group.v2.en_US.UNITS.ERA_CLASSICAL'),null,'compact layout leaves the desktop keys alone');
});

test('contents state is scoped to the visited page, not the whole chapter',t=>{
 const h=setup(t,{mobile:true});
 h.window.sessionStorage.setItem(`civilopedia.sheet.v1.${archer}`,JSON.stringify({scroll:200,groups:{ERA_CLASSICAL:true}}));
 h.start();
 h.root.querySelector<HTMLAnchorElement>('.history-visit[aria-current=page]')!.click();
 const disclosure=h.root.querySelector<HTMLDetailsElement>('.rail-disclosure')!;
 assert.equal(disclosure.scrollTop,0,'another page in the chapter keeps its own position');
 assert.equal(h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_CLASSICAL"]')!.open,false);
 assert.equal(h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_ANCIENT"]')!.open,true,'the current group still opens by default');
});

test('resizing restores the desktop index and collapses it when returning to compact layout',t=>{
 const h=setup(t,{mobile:true});h.start();
 const disclosure=h.root.querySelector<HTMLDetailsElement>('.rail-disclosure')!;
 assert.equal(disclosure.open,false);
 h.layoutQuery.matches=false;h.layoutQuery.dispatchEvent(new h.window.Event('change'));
 assert.equal(disclosure.open,true,'desktop hides the summary, so its content must be open');
 h.layoutQuery.matches=true;h.layoutQuery.dispatchEvent(new h.window.Event('change'));
 assert.equal(disclosure.open,false);
});

test('native history enables visited directions and navigates forward',t=>{
 const h=setup(t,{trail:{paths:[overview,warrior,archer],cursor:1},state:1});h.start();
 const back=h.root.querySelector<HTMLButtonElement>('[data-history-back]')!;
 const forward=h.root.querySelector<HTMLButtonElement>('[data-history-forward]')!;
 assert.equal(back.disabled,false);assert.equal(forward.disabled,false);forward.click();assert.equal(h.assignments[0],archer);
});

test('history arrows keep targeting the neighbor of the displayed entry while navigation is pending',t=>{
 const h=setup(t,{trail:{paths:[overview,warrior,archer],cursor:1},state:1});h.start();
 const back=h.root.querySelector<HTMLButtonElement>('[data-history-back]')!;
 const forward=h.root.querySelector<HTMLButtonElement>('[data-history-forward]')!;
 forward.click();
 back.click();
 assert.deepEqual(h.assignments,[archer,overview],'changing direction is relative to Warrior, which is still displayed');
 back.click();
 assert.deepEqual(h.assignments,[archer,overview,overview],'repeated clicks must not skip entries');
 assert.equal(h.root.querySelector('.history-visit[aria-current=page]')?.getAttribute('href'),warrior);
 h.layoutQuery.dispatchEvent(new h.window.Event('change'));
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.equal(saved.cursor,0,'a render before departure must preserve the requested destination');
 assert.equal((h.window.history.state as Record<string,unknown>).civilopediaVisit,saved.ids[1],'browser state still identifies the displayed page');
 const restored=new h.window.Event('pageshow');
 Object.defineProperty(restored,'persisted',{value:true});
 h.window.dispatchEvent(restored);
 assert.equal(JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!).cursor,1,'restoring the page clears its old pending destination');
 forward.click();
 assert.equal(h.assignments.at(-1),archer);
});

test('selecting the current desktop history record does not reload it',t=>{
 const h=setup(t);h.start();
 h.root.querySelector<HTMLAnchorElement>('.history-visit[aria-current=page]')!.click();
 assert.deepEqual(h.assignments,[]);
});

test('a new entry after going back appends without dropping later records',t=>{
 const builder='/en-US/standard/UNITS/UNIT_BUILDER/';
 const h=setup(t,{path:builder,trail:{paths:[overview,warrior,archer],cursor:1}});h.start();
 const trail=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(trail.paths,[overview,warrior,archer,builder]);assert.equal(trail.cursor,3);
 assert.equal(h.root.querySelector<HTMLButtonElement>('[data-history-forward]')!.disabled,true);
});

test('unvisited groups start collapsed even if legacy markup has open attributes',t=>{
 const h=setup(t);h.start();
 assert.equal(h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_ANCIENT"]')!.open,true);
 assert.equal(h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_CLASSICAL"]')!.open,false);
});


test('access records show every visit and navigate to a selected record',t=>{
 const paths=Array.from({length:12},(_,i)=>`/en-US/standard/UNITS/UNIT_${i}/`);
 const h=setup(t,{path:paths[11],trail:{paths,cursor:11},statePath:paths[11]});h.start();
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.equal(links.length,12,'no visit is dropped from the strip');
 assert.equal(links[0].getAttribute('href'),paths[0]);
 assert.equal(links[11].getAttribute('aria-current'),'page');
 links[1].click();
 assert.equal(h.assignments[0],paths[1]);
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.equal(saved.cursor,1);assert.equal(saved.paths.length,12);
});

test('the visit trail keeps the fifty most recent records',t=>{
 const paths=Array.from({length:55},(_,i)=>`/en-US/standard/UNITS/UNIT_${i}/`);
 const h=setup(t,{path:paths[54],trail:{paths,cursor:54},statePath:paths[54]});h.start();
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.equal(links.length,50);
 assert.equal(links[0].getAttribute('href'),paths[5]);
 assert.equal(links[49].getAttribute('aria-current'),'page');
});

test('a browser back to an older visit keeps the whole trail in order',t=>{
 const paths=Array.from({length:12},(_,i)=>`/en-US/standard/UNITS/UNIT_${i}/`);
 // The stored cursor advanced to the last visit, which is exactly what made the
 // old index-based state truncate the trail on the way back.
 const h=setup(t,{path:paths[6],trail:{paths,cursor:11},statePath:paths[6]});h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,paths,'a back navigation must not drop or reorder records');
 assert.equal(saved.cursor,6);
 const current=h.root.querySelector<HTMLAnchorElement>('.history-visit[aria-current=page]')!;
 assert.equal(current.getAttribute('href'),paths[6]);
 assert.equal(h.root.querySelector<HTMLButtonElement>('[data-history-back]')!.disabled,false);
 assert.equal(h.root.querySelector<HTMLButtonElement>('[data-history-forward]')!.disabled,false);
});

test('a bfcache restore adopts visits recorded after the page was left',t=>{
 const h=setup(t,{path:warrior,trail:{paths:[overview,warrior],cursor:1}});
 h.start();
 const stored=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 stored.paths.push(archer);stored.ids.push('archer-visit');stored.cursor=2;stored.titles[archer]='Archer';
 h.window.sessionStorage.setItem('civilopedia.navigation.v1',JSON.stringify(stored));
 const event=new h.window.Event('pageshow');
 Object.defineProperty(event,'persisted',{value:true});
 h.window.dispatchEvent(event);
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[overview,warrior,archer]);
 assert.equal(saved.cursor,1,'the restored page selects its own visit');
 assert.equal(saved.titles[archer],'Archer');
});

test('a stale legacy cursor is upgraded without rewriting the trail',t=>{
 const h=setup(t,{path:archer,trail:{paths:[overview,warrior,archer],cursor:1},state:0});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[overview,warrior,archer]);
 assert.equal(saved.cursor,2,'the page itself identifies the current visit');
 const state=h.window.history.state as Record<string,unknown>;
 assert.equal(state.civilopediaPath,undefined);
 assert.equal(state.civilopediaVisit,saved.ids[2]);
});

test('revisiting a page keeps only its newest record',t=>{
 const builder='/en-US/standard/UNITS/UNIT_BUILDER/';
 const h=setup(t,{path:archer,trail:{paths:[overview,warrior,archer,builder],cursor:3}});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[overview,warrior,builder,archer]);
 assert.equal(saved.cursor,3);
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.equal(links.filter(link=>link.getAttribute('href')===archer).length,1);
 assert.equal(links[3].getAttribute('aria-current'),'page');
});

test('revisiting a later record from the middle preserves every other record',t=>{
 const builder='/en-US/standard/UNITS/UNIT_BUILDER/';
 const h=setup(t,{path:archer,trail:{paths:[overview,warrior,archer,builder],ids:['home','warrior','old-archer','builder'],cursor:0}});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[overview,warrior,builder,archer]);
 assert.deepEqual(saved.ids.slice(0,3),['home','warrior','builder']);
 assert.notEqual(saved.ids[3],'old-archer');
 assert.equal(saved.cursor,3);
 // Re-rendering after load or a layout change must not add another visit.
 h.window.dispatchEvent(new h.window.Event('pageshow'));
 h.layoutQuery.matches=true;h.layoutQuery.dispatchEvent(new h.window.Event('change'));
 assert.deepEqual(JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!),saved);
});

test('switching overview language appends without translating saved chapter labels',t=>{
 const zhOverview='/zh-Hans-CN/standard/';
 const enUnits='/en-US/standard/UNITS/';
 const titles={[overview]:'Overview',[enUnits]:'Units',[warrior]:'Warrior'};
 const h=setup(t,{path:zhOverview,trail:{paths:[overview,enUnits,warrior],cursor:0,titles},pageContext:{locale:{id:'zh_Hans_CN',slug:'zh-Hans-CN'},section:'',title:'概览',searchSections:[{id:'UNITS',title:'单位'}]}});
 h.start();
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.deepEqual(links.map(link=>link.getAttribute('href')),[overview,enUnits,warrior,zhOverview]);
 assert.deepEqual(links.map(link=>link.textContent),['Overview','Units','Warrior','概览']);
});

test('a language switch appends a visit without relabelling older visits',t=>{
 const zhOverview='/zh-Hans-CN/standard/';
 const zhUnits='/zh-Hans-CN/standard/UNITS/';
 const zhWarrior='/zh-Hans-CN/standard/UNITS/UNIT_WARRIOR/';
 const enWarrior='/en-US/standard/UNITS/UNIT_WARRIOR/';
 const titles={[zhOverview]:'概览',[zhUnits]:'单位',[zhWarrior]:'勇士'};
 // Switch from Chinese to English while on the last record.
 const h=setup(t,{path:enWarrior,trail:{paths:[zhOverview,zhUnits,zhWarrior],cursor:2,titles}});
 h.start();
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.deepEqual(links.map(link=>link.textContent),['概览','单位','勇士','Warrior']);
 assert.deepEqual(links.map(link=>link.getAttribute('href')),[zhOverview,zhUnits,zhWarrior,enWarrior]);
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[zhOverview,zhUnits,zhWarrior,enWarrior]);
 assert.equal(saved.titles[zhOverview],'概览');
 assert.equal(saved.titles[zhUnits],'单位');
});

test('switching language in the middle of the trail keeps the forward records',t=>{
 const zhOverview='/zh-Hans-CN/standard/';
 const zhWarrior='/zh-Hans-CN/standard/UNITS/UNIT_WARRIOR/';
 const zhArcher='/zh-Hans-CN/standard/UNITS/UNIT_ARCHER/';
 const enWarrior='/en-US/standard/UNITS/UNIT_WARRIOR/';
 const h=setup(t,{path:enWarrior,trail:{paths:[zhOverview,zhWarrior,zhArcher],cursor:1,titles:{[zhOverview]:'概览',[zhWarrior]:'勇士',[zhArcher]:'弓箭手'}}});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[zhOverview,zhWarrior,zhArcher,enWarrior]);
 assert.equal(saved.cursor,3);
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.deepEqual(links.map(link=>link.textContent),['概览','勇士','弓箭手','Warrior']);
 assert.equal(links[3].getAttribute('aria-current'),'page');
 const forward=h.root.querySelector<HTMLButtonElement>('[data-history-forward]')!;
 assert.equal(forward.disabled,true);
 const back=h.root.querySelector<HTMLButtonElement>('[data-history-back]')!;
 back.click();
 assert.equal(h.assignments[0],zhArcher);
});

test('switching back to a visited language moves its record to the end',t=>{
 const zhOverview='/zh-Hans-CN/standard/';
 const zhWarrior='/zh-Hans-CN/standard/UNITS/UNIT_WARRIOR/';
 const enWarrior='/en-US/standard/UNITS/UNIT_WARRIOR/';
 const h=setup(t,{path:zhWarrior,trail:{paths:[zhOverview,zhWarrior,enWarrior],cursor:2,titles:{[zhOverview]:'概览',[zhWarrior]:'勇士'}}});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[zhOverview,enWarrior,zhWarrior],'the older occurrence is removed');
 assert.equal(saved.cursor,2,'the Chinese record is appended');
 assert.equal(saved.titles[zhWarrior],'勇士');
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.equal(links.filter(link=>link.getAttribute('href')===zhWarrior).length,1);
 assert.equal(links[2].getAttribute('aria-current'),'page');
});

test('switching after clicking a language record moves the destination past later entries',t=>{
 const enEgypt='/en-US/standard/CIVILIZATIONS/CIVILIZATION_EGYPT/';
 const zhEgypt='/zh-Hans-CN/standard/CIVILIZATIONS/CIVILIZATION_EGYPT/';
 // The reader switched en->zh, clicked the earlier English record, then switched to zh again.
 const h=setup(t,{path:zhEgypt,trail:{paths:[enEgypt,zhEgypt,archer],cursor:0}});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[enEgypt,archer,zhEgypt]);
 assert.equal(saved.cursor,2);
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.equal(links.filter(link=>link.getAttribute('href')===zhEgypt).length,1);
 assert.equal(links[2].getAttribute('aria-current'),'page');
});

test('a browser entry whose record was deduplicated selects the surviving page',t=>{
 const h=setup(t,{path:warrior,trail:{paths:[overview,warrior,archer],cursor:2},stateVisit:'removed-visit'});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[overview,warrior,archer],'the surviving record is reused');
 assert.equal(saved.cursor,1);
});

test('a stale visit id cannot select a different page after legacy migration',t=>{
 // Migration can reuse an old generated id for a different surviving path.
 const h=setup(t,{path:warrior,trail:{paths:[overview,warrior,archer],ids:['r1','r2','r3'],cursor:2},stateVisit:'r1'});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[overview,warrior,archer]);
 assert.equal(saved.cursor,1);
 assert.equal(h.root.querySelector('.history-visit[aria-current=page]')!.getAttribute('href'),warrior);
});

test('legacy state for a different path does not suppress a new visit',t=>{
 const h=setup(t,{path:archer,trail:{paths:[overview,warrior],cursor:0},statePath:overview});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[overview,warrior,archer]);
 assert.equal(saved.cursor,2);
});

test('legacy duplicate records collapse to their newest occurrence',t=>{
 const h=setup(t,{path:overview,trail:{paths:[overview,warrior,overview,archer],cursor:2}});
 h.start();
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(saved.paths,[warrior,overview,archer]);
 assert.equal(saved.cursor,1);
 assert.equal(h.root.querySelectorAll('[data-access-history] a').length,3);
});

test('tapping a visible history record keeps the strip position',t=>{
 const h=setup(t,{path:archer,trail:{paths:[overview,warrior,archer],cursor:2},statePath:archer});
 h.window.sessionStorage.setItem('civilopedia.history.scroll.v1','120');
 h.start();
 const strip=h.root.querySelector<HTMLElement>('[data-access-history]')!;
 assert.equal(strip.scrollLeft,120,'the strip restores its recorded position');
 // Each page load redraws the strip, so measure through the prototype to cover
 // the replacement links as well.
 placeHistoryStrip(h,strip,150);
 h.window.dispatchEvent(new h.window.Event('pageshow'));
 assert.equal(strip.scrollLeft,120,'a record already in view must not move');
 strip.scrollLeft=250;
 h.window.dispatchEvent(new h.window.Event('pagehide'));
 assert.equal(h.window.sessionStorage.getItem('civilopedia.history.scroll.v1'),'250');
});

test('a new visit is revealed at the right edge of the history strip',t=>{
 const builder='/en-US/standard/UNITS/UNIT_BUILDER/';
 const h=setup(t,{path:builder,trail:{paths:[overview,warrior,archer],cursor:2}});
 h.window.sessionStorage.setItem('civilopedia.history.scroll.v1','60');
 h.start();
 const strip=h.root.querySelector<HTMLElement>('[data-access-history]')!;
 placeHistoryStrip(h,strip,600);
 strip.scrollLeft=60;
 h.window.dispatchEvent(new h.window.Event('pageshow'));
 assert.equal(strip.scrollLeft,460,'only the overflowing new visit scrolls into view');
});

test('invalid records are dropped without discarding the valid trail',t=>{
 const h=setup(t,{trail:{paths:[overview,'/en-US/standard/UNITS/%ZZ/'],cursor:1}});
 assert.doesNotThrow(()=>h.start());
 const trail=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(trail.paths,[overview,warrior]);
 assert.equal(trail.cursor,1);
});


test('mobile current history toggles the entry list without navigating and restores its desktop position',t=>{
 const h=setup(t,{mobile:true});h.start();
 const current=h.root.querySelector<HTMLAnchorElement>('.history-visit[aria-current=page]')!;
 const rail=h.root.querySelector<HTMLElement>('[data-entry-rail]')!;
 const disclosure=rail.querySelector<HTMLDetailsElement>('.rail-disclosure')!;
 assert.equal(rail.parentElement?.className,'workspace-toolbar');
 assert.equal(current.getAttribute('role'),'button');
 current.click();assert.equal(disclosure.open,true);assert.equal(current.getAttribute('aria-expanded'),'true');
 assert.deepEqual(h.assignments,[]);
 h.window.document.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Escape'}));
 assert.equal(disclosure.open,false);assert.equal(h.window.document.activeElement,current);
 current.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:' ',bubbles:true}) as unknown as Event);
 assert.equal(disclosure.open,true);
 h.window.document.body.dispatchEvent(new h.window.Event('pointerdown',{bubbles:true}));
 assert.equal(disclosure.open,false);
 h.layoutQuery.matches=false;h.layoutQuery.dispatchEvent(new h.window.Event('change'));
 assert.equal(rail.parentElement,h.root);assert.equal(disclosure.open,true);
 assert.equal(h.root.querySelector('.history-visit[aria-current=page]')!.hasAttribute('aria-controls'),false);
});

test('mobile contents sheet starts at the toolbar lower edge and fills the screen',t=>{
 const h=setup(t,{mobile:true});
 const toolbar=h.root.querySelector<HTMLElement>('.workspace-toolbar')!;
 toolbar.getBoundingClientRect=()=>new h.window.DOMRect(0,120,390,60);
 h.start();
 const current=h.root.querySelector<HTMLAnchorElement>('.history-visit[aria-current=page]')!;
 current.click();
 assert.equal(toolbar.style.getPropertyValue('--entry-rail-top'),'180px');
 const page=h.root.querySelector<HTMLElement>('.page-grid')!;
 assert.equal(page.inert,true,'focus cannot move into the covered reading page');
 assert.equal(h.root.querySelector<HTMLElement>('.site-footer')!.inert,true);
 toolbar.getBoundingClientRect=()=>new h.window.DOMRect(0,60,390,60);
 h.window.dispatchEvent(new h.window.Event('resize'));
 assert.equal(toolbar.style.getPropertyValue('--entry-rail-top'),'120px');
 toolbar.getBoundingClientRect=()=>new h.window.DOMRect(0,-100,390,60);
 h.window.dispatchEvent(new h.window.Event('scroll'));
 assert.equal(toolbar.style.getPropertyValue('--entry-rail-top'),'0px','a sheet scrolled past the toolbar fills the screen');
 const disclosure=h.root.querySelector<HTMLDetailsElement>('.rail-disclosure')!;
 disclosure.querySelector<HTMLElement>('summary')!.focus();
 disclosure.open=false;disclosure.dispatchEvent(new h.window.Event('toggle') as unknown as Event);
 assert.equal(h.window.document.activeElement,current,'closing the sheet returns focus to the visit');
 assert.equal(page.inert,false,'closing the sheet restores the reading page');
});

test('reopening the mobile contents sheet returns to the position it was closed at',t=>{
 const h=setup(t,{mobile:true});h.start();
 const sheetKey=`civilopedia.sheet.v1.${warrior}`;
 const current=h.root.querySelector<HTMLAnchorElement>('.history-visit[aria-current=page]')!;
 const disclosure=h.root.querySelector<HTMLDetailsElement>('.rail-disclosure')!;
 current.click();
 disclosure.scrollTop=420;
 disclosure.dispatchEvent(new h.window.Event('scroll') as unknown as Event);
 const other=h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_CLASSICAL"]')!;
 other.open=true;other.dispatchEvent(new h.window.Event('toggle') as unknown as Event);
 current.click();
 const stored=JSON.parse(h.window.sessionStorage.getItem(sheetKey)!);
 assert.equal(stored.scroll,420);assert.equal(stored.groups.ERA_CLASSICAL,true);
 current.click();
 assert.equal(disclosure.open,true);
 assert.equal(disclosure.scrollTop,420,'reopening returns to the last closed position');
 assert.equal(other.open,true,'group expansion is part of the page record');
});

test('mobile search focuses on open, replaces the entry panel, and dismisses with focus restoration',async t=>{
 const h=setup(t,{mobile:true});h.start();
 const toggle=h.root.querySelector<HTMLButtonElement>('[data-search-toggle]')!;
 const disclosure=h.root.querySelector<HTMLDetailsElement>('.rail-disclosure')!;
 h.root.querySelector<HTMLAnchorElement>('.history-visit[aria-current=page]')!.click();
 toggle.click();assert.equal(disclosure.open,false);
 assert.equal(h.root.querySelector('.workspace-toolbar')!.classList.contains('search-open'),true);
 assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.equal(h.window.document.activeElement,h.input);
 h.input.value='warrior';h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);await flush();
 assert.equal(h.results.hidden,false);
 h.input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}) as unknown as Event);
 assert.equal(h.results.hidden,true);assert.equal(toggle.getAttribute('aria-expanded'),'false');
 assert.equal(h.window.document.activeElement,toggle);
 toggle.click();h.root.querySelector<HTMLButtonElement>('[data-search-close]')!.click();
 assert.equal(h.window.document.activeElement,toggle);
 toggle.click();h.window.document.body.dispatchEvent(new h.window.Event('pointerdown',{bubbles:true}));
 assert.equal(toggle.getAttribute('aria-expanded'),'false');
});

test('chapter navigation restores and saves its horizontal position without scrolling the document',t=>{
 const h=setup(t,{mobile:true});
 const strip=h.window.document.createElement('nav');strip.className='chapter-navigation';
 const chapter=h.window.document.createElement('a');chapter.className='chapter-tab selected';strip.append(chapter);h.window.document.querySelector('#root')!.prepend(strip);
 chapter.scrollIntoView=()=>assert.fail('chapter initialization must not scroll ancestors');
 h.window.sessionStorage.setItem('civilopedia.chapters.scroll.en_US','365');
 h.start();assert.equal(strip.scrollLeft,365);
 strip.scrollLeft=420;
 h.window.dispatchEvent(new h.window.Event('pagehide'));
 assert.equal(h.window.sessionStorage.getItem('civilopedia.chapters.scroll.en_US'),'420');
});

test('a first visit reveals the selected chapter using only horizontal strip scrolling',t=>{
 const h=setup(t,{mobile:true});
 const strip=h.window.document.createElement('nav');strip.className='chapter-navigation';
 const chapter=h.window.document.createElement('a');chapter.className='chapter-tab selected';strip.append(chapter);h.window.document.querySelector('#root')!.prepend(strip);
 strip.getBoundingClientRect=()=>new h.window.DOMRect(6,0,390,104);
 chapter.getBoundingClientRect=()=>new h.window.DOMRect(900,0,76,80);
 chapter.scrollIntoView=()=>assert.fail('chapter initialization must not scroll ancestors');
 h.start();assert.equal(strip.scrollLeft,580);
});
