import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {initializeReadingSettings} from '../src/scripts/reading-settings.ts';
import {parseReadingPreferences,readingPreferencesKey} from '../src/lib/reading-preferences.ts';
function setup(t:test.TestContext,path='/en-US/standard/DISTRICTS/DISTRICT_BATH/',preferences?:string){
 const window=new Window({url:'http://civilopedia.test'+path});
 window.document.body.innerHTML='<main><a href="/en-US/standard/">Overview</a><a data-section-link="DISTRICTS" href="/en-US/standard/DISTRICTS/">Districts</a><a data-section-link="UNITS" href="/en-US/standard/UNITS/">Units</a><div data-storage-warning hidden></div>'+['comfortableTypography','chapterLabels','breadcrumbs','entryPagination','overview'].map(key=>`<input type="checkbox" role="switch" checked data-reading-preference="${key}">`).join('')+'</main>';
 const redirects:string[]=[];
 const globals={window,document:window.document,localStorage:window.localStorage,location:{pathname:path,replace:(url:string)=>redirects.push(url)}};
 const previous=new Map(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
 if(preferences)window.localStorage.setItem(readingPreferencesKey,preferences);
 t.after(()=>{window.happyDOM.abort();for(const [key,descriptor] of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);});
 const root=window.document.querySelector('main')! as unknown as HTMLElement;
 const toggle=(key:string,value:boolean)=>{const control=root.querySelector<HTMLInputElement>(`[data-reading-preference="${key}"]`)!;control.checked=value;control.dispatchEvent(new window.Event('change') as unknown as Event);};
 return {window,root,redirects,toggle,start:()=>initializeReadingSettings(root,{id:'en_US',slug:'en-US'})};
}
test('reading preferences reject invalid values without losing supported options',()=>{
 assert.deepEqual(parseReadingPreferences('{"breadcrumbs":false,"entryPagination":"false"}'),{comfortableTypography:false,chapterLabels:false,breadcrumbs:false,entryPagination:true,overview:true});
 assert.deepEqual(parseReadingPreferences('broken'),{comfortableTypography:false,chapterLabels:false,breadcrumbs:true,entryPagination:true,overview:true});
});
test('switches apply immediately, persist, and restore independently on reload',t=>{
 const h=setup(t);h.start();h.toggle('breadcrumbs',false);h.toggle('entryPagination',false);
 assert.equal(h.window.document.documentElement.dataset.breadcrumbs,'false');
 assert.equal(h.window.document.documentElement.dataset.entryPagination,'false');
 assert.equal(h.root.querySelector('[data-section-link]')!.getAttribute('href'),'/en-US/standard/DISTRICTS/');
 assert.deepEqual(parseReadingPreferences(h.window.localStorage.getItem(readingPreferencesKey)),{comfortableTypography:false,chapterLabels:false,breadcrumbs:false,entryPagination:false,overview:true});
 h.start();assert.equal(h.root.querySelector<HTMLInputElement>('[data-reading-preference="breadcrumbs"]')!.checked,false);
});
test('section icons open their own introduction when Overview is disabled, without redirecting home',t=>{
 const h=setup(t,'/en-US/standard/',JSON.stringify({overview:false}));h.start();
 assert.deepEqual(h.redirects,[]);
 assert.equal(h.root.querySelector('a')!.getAttribute('href'),'/en-US/standard/');
 assert.equal(h.root.querySelector('[data-section-link="DISTRICTS"]')!.getAttribute('href'),'/en-US/standard/DISTRICTS/INTRO/');
 assert.equal(h.root.querySelector('[data-section-link="UNITS"]')!.getAttribute('href'),'/en-US/standard/UNITS/INTRO/');
 assert.equal(h.window.document.documentElement.dataset.breadcrumbs,'true');
 h.toggle('overview',true);
 assert.equal(h.root.querySelector('[data-section-link="DISTRICTS"]')!.getAttribute('href'),'/en-US/standard/DISTRICTS/');
 h.toggle('overview',false);
 assert.equal(parseReadingPreferences(h.window.localStorage.getItem(readingPreferencesKey)).overview,false);
});
test('section icon destinations follow preference changes from another tab',t=>{
 const h=setup(t);h.start();
 h.window.dispatchEvent(new h.window.StorageEvent('storage',{key:readingPreferencesKey,newValue:JSON.stringify({overview:false})}));
 assert.equal(h.root.querySelector('[data-section-link="UNITS"]')!.getAttribute('href'),'/en-US/standard/UNITS/INTRO/');
});

test('chapter labels toggle immediately and restore the saved preference',t=>{
 const h=setup(t);h.start();h.toggle('chapterLabels',false);
 assert.equal(h.window.document.documentElement.dataset.chapterLabels,'false');
 assert.equal(parseReadingPreferences(h.window.localStorage.getItem(readingPreferencesKey)).chapterLabels,false);
 h.start();
 assert.equal(h.root.querySelector<HTMLInputElement>('[data-reading-preference="chapterLabels"]')!.checked,false);
 h.toggle('chapterLabels',true);
 assert.equal(h.window.document.documentElement.dataset.chapterLabels,'true');
});

test('comfortable typography defaults off, persists and follows changes from another tab',t=>{
 const h=setup(t);h.start();
 assert.equal(h.window.document.documentElement.dataset.comfortableTypography,'false');
 h.toggle('comfortableTypography',true);
 assert.equal(h.window.document.documentElement.dataset.comfortableTypography,'true');
 assert.equal(parseReadingPreferences(h.window.localStorage.getItem(readingPreferencesKey)).comfortableTypography,true);
 h.start();
 assert.equal(h.root.querySelector<HTMLInputElement>('[data-reading-preference="comfortableTypography"]')!.checked,true);
 h.window.dispatchEvent(new h.window.StorageEvent('storage',{key:readingPreferencesKey,newValue:JSON.stringify({comfortableTypography:false})}));
 assert.equal(h.window.document.documentElement.dataset.comfortableTypography,'false');
});
