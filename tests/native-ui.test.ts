import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {initializeNativeUI} from '../src/scripts/native-ui.ts';

const context={locale:{id:'en_US',slug:'en-US'},section:'UNITS',title:'Warrior',searchSections:[{id:'UNITS',title:'Units'}]};
const warrior='/en-US/standard/UNITS/UNIT_WARRIOR/';
const archer='/en-US/standard/UNITS/UNIT_ARCHER/';
const overview='/en-US/standard/';
const fixture=`<div id="root"><div class="workspace-toolbar"><button data-search-toggle aria-expanded="false">Search</button><search data-pedia-search><input data-search-input aria-expanded="false"/><button data-search-close>Close</button><div data-search-results hidden></div><span data-search-status></span></search><div data-access-history></div><button data-history-back></button><button data-history-forward></button></div><aside data-entry-rail><details open class="rail-disclosure"><details open data-entry-group="ERA_ANCIENT"><summary>Ancient</summary><a aria-current="page">Warrior</a></details><details open data-entry-group="ERA_CLASSICAL"><summary>Classical</summary><a>Swordsman</a></details></details></aside><details class="window-settings"><summary>Settings</summary></details></div>`;
const catalog=[{ruleset:'standard',locale:'en_US',sectionId:'UNITS',pageId:'UNIT_WARRIOR',name:'Warrior'},{ruleset:'standard',locale:'en_US',sectionId:'UNITS',pageId:'UNIT_EAGLE_WARRIOR',name:'Eagle Warrior'}];
async function flush(){await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));}
function setup(t:test.TestContext,options:{path?:string;trail?:unknown;state?:number;mobile?:boolean;load?:()=>Promise<Response>}={}){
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
 const root=window.document.querySelector('#root') as unknown as HTMLElement;
 const input=root.querySelector<HTMLInputElement>('[data-search-input]')!;
 const results=root.querySelector<HTMLElement>('[data-search-results]')!;
 return {window,root,input,results,assignments,layoutQuery,start:()=>initializeNativeUI(root,context)};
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

test('native list restores collapsed groups, opens the current group, and collapses the mobile index',async t=>{
 const h=setup(t,{mobile:true});
 h.window.sessionStorage.setItem('civilopedia.group.v2.en_US.UNITS.ERA_ANCIENT','closed');
 h.window.sessionStorage.setItem('civilopedia.group.v2.en_US.UNITS.ERA_CLASSICAL','closed');h.start();await flush();
 const current=h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_ANCIENT"]')!;
 const other=h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_CLASSICAL"]')!;
 assert.equal(current.open,true);assert.equal(other.open,false);assert.equal(h.root.querySelector<HTMLDetailsElement>('.rail-disclosure')!.open,false);
 other.open=true;other.dispatchEvent(new h.window.Event('toggle') as unknown as Event);
 assert.equal(h.window.sessionStorage.getItem('civilopedia.group.v2.en_US.UNITS.ERA_CLASSICAL'),'open');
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

test('a new entry after going back starts a fresh forward branch',t=>{
 const builder='/en-US/standard/UNITS/UNIT_BUILDER/';
 const h=setup(t,{path:builder,trail:{paths:[overview,warrior,archer],cursor:1}});h.start();
 const trail=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(trail.paths,[overview,warrior,builder]);assert.equal(trail.cursor,2);
 assert.equal(h.root.querySelector<HTMLButtonElement>('[data-history-forward]')!.disabled,true);
});

test('unvisited groups start collapsed even if legacy markup has open attributes',t=>{
 const h=setup(t);h.start();
 assert.equal(h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_ANCIENT"]')!.open,true);
 assert.equal(h.root.querySelector<HTMLDetailsElement>('[data-entry-group="ERA_CLASSICAL"]')!.open,false);
});


test('access records show the current visit, retain ten visits, and navigate to a selected record',t=>{
 const paths=Array.from({length:12},(_,i)=>`/en-US/standard/UNITS/UNIT_${i}/`);
 const h=setup(t,{trail:{paths,cursor:11}});h.start();
 const links=[...h.root.querySelectorAll<HTMLAnchorElement>('[data-access-history] a')];
 assert.equal(links.length,10);
 assert.equal(links[0].getAttribute('href'),paths[3]);
 assert.equal(links[9].textContent,'Warrior');
 assert.equal(links[9].getAttribute('aria-current'),'page');
 links[1].click();
 assert.equal(h.assignments[0],paths[4]);
 const saved=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.equal(saved.cursor,1);assert.equal(saved.paths.length,10);
});

test('invalid stored navigation paths recover without breaking native controls',t=>{
 const h=setup(t,{trail:{paths:[overview,'/en-US/standard/UNITS/%ZZ/'],cursor:1}});
 assert.doesNotThrow(()=>h.start());
 const trail=JSON.parse(h.window.sessionStorage.getItem('civilopedia.navigation.v1')!);
 assert.deepEqual(trail.paths,[warrior]);
 assert.equal(h.root.querySelector<HTMLButtonElement>('[data-history-back]')!.disabled,true);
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
