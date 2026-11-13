import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {initializeNativeUI} from '../src/scripts/native-ui.ts';

const context={locale:{id:'en_US',slug:'en-US'},searchSections:[{id:'UNITS',title:'Units'}]};
const warrior='/en-US/standard/UNITS/UNIT_WARRIOR/';
const fixture=`<div id="root"><div class="workspace-toolbar"><button data-search-toggle aria-expanded="false">Search</button><search data-pedia-search><input data-search-input aria-expanded="false"/><button data-search-close>Close</button><div data-search-results hidden></div><span data-search-status></span></search></div><aside data-entry-rail></aside><details class="window-settings"><summary>Settings</summary></details><div class="page-grid"></div><footer class="site-footer"></footer></div>`;
const catalog=[{ruleset:'standard',locale:'en_US',sectionId:'UNITS',pageId:'UNIT_WARRIOR',name:'Warrior'},{ruleset:'standard',locale:'en_US',sectionId:'UNITS',pageId:'UNIT_EAGLE_WARRIOR',name:'Eagle Warrior'}];
async function flush(){await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));}
function setup(t:test.TestContext,options:{load?:()=>Promise<Response>}={}){
 const window=new Window({url:'http://civilopedia.test'+warrior});
 window.document.body.innerHTML=fixture;
 const assignments:string[]=[];
 const values:Record<string,unknown>={window,document:window.document,HTMLElement:window.HTMLElement,HTMLInputElement:window.HTMLInputElement,location:{pathname:warrior,assign:(href:string)=>assignments.push(href)},fetch:options.load??(async()=>new Response(JSON.stringify(catalog)))};
 const previous=new Map(Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const [key,value] of Object.entries(values))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 t.after(()=>{window.happyDOM.abort();for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}});
 const root=window.document.querySelector('#root') as unknown as HTMLElement;
 const input=root.querySelector<HTMLInputElement>('[data-search-input]')!;
 const results=root.querySelector<HTMLElement>('[data-search-results]')!;
 return {window,root,input,results,assignments,start:()=>initializeNativeUI(root,context)};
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

test('desktop search preserves focus and leaves composition keys to the input method',async t=>{
 const h=setup(t);h.start();
 h.root.querySelector<HTMLButtonElement>('[data-search-toggle]')!.style.display='none';
 h.input.focus();
 h.input.value='warrior';
 h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);
 await flush();
 const press=(key:string)=>h.input.dispatchEvent(new h.window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}) as unknown as Event);
 press('ArrowUp');
 assert.equal(h.input.getAttribute('aria-activedescendant'),'search-result-1');
 h.input.dispatchEvent(new h.window.Event('compositionstart') as unknown as Event);
 h.input.value='eagle';
 h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);
 await flush();
 assert.equal(h.results.hidden,true);
 for(const key of ['ArrowDown','Enter','Escape'])assert.equal(press(key),true);
 assert.deepEqual(h.assignments,[]);
 h.input.dispatchEvent(new h.window.Event('compositionend') as unknown as Event);
 await flush();
 assert.deepEqual([...h.results.querySelectorAll('.result-copy>span')].map(x=>x.textContent),['Eagle Warrior']);
 press('Escape');
 assert.equal(h.results.hidden,true);
 assert.equal(h.window.document.activeElement,h.input);
});

test('search recovers from a catalog failure and announces no matches',async t=>{
 let requests=0;
 const h=setup(t,{load:async()=>++requests===1?new Response('',{status:503}):new Response(JSON.stringify(catalog))});h.start();
 h.input.value='missing';h.input.dispatchEvent(new h.window.Event('input') as unknown as Event);await flush();assert.ok(h.results.querySelector('.search-retry'));
 (h.results.querySelector('.search-retry') as HTMLButtonElement).click();await flush();
 assert.equal(h.results.textContent,'No matching entries.');assert.equal(requests,2);
});

test('mobile search focuses on open and dismisses with focus restoration',async t=>{
 const h=setup(t);h.start();
 const toggle=h.root.querySelector<HTMLButtonElement>('[data-search-toggle]')!;
 toggle.click();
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
