import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function harness(){
 const handlers:Record<string,Function>={};
 const stores=new Map<string,Map<string,Response>>();
 let online=true;
 const key=(request:any)=>new URL(request.url||request,'https://civilopedia.test').href;
 const caches={
  async open(name:string){
   if(!stores.has(name))stores.set(name,new Map());
   const store=stores.get(name)!;
   return {async match(r:any){return store.get(key(r))?.clone();},async put(r:any,response:Response){store.set(key(r),response);},async keys(){return [...store.keys()].map(url=>({url}));},async delete(r:any){return store.delete(key(r));},async addAll(urls:string[]){for(const url of urls)store.set(key(url),new Response(url));}};
  },
  async keys(){return [...stores.keys()];},async delete(name:string){return stores.delete(name);},
  async match(r:any){for(const store of stores.values()){const value=store.get(key(r));if(value)return value.clone();}}
 };
 vm.runInNewContext(readFileSync('src/workers/offline.txt','utf8'),{
  self:{location:{origin:'https://civilopedia.test'},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(type:string,fn:Function)=>handlers[type]=fn},
  caches,URL,Response,fetch:async(r:any)=>{if(!online)throw Error('offline');return new Response(key(r));}
 });
 async function emit(type:string,event:any={}){
  const waits:Promise<any>[]=[];let response:Promise<Response>|undefined;
  handlers[type]({...event,waitUntil:(p:Promise<any>)=>waits.push(p),respondWith:(p:Promise<Response>)=>response=p});
  const result=await response;await Promise.all(waits);return result;
 }
 const navigate=(path:string)=>emit('fetch',{request:{url:key(path),method:'GET',mode:'navigate'}});
 return {emit,navigate,stores,offline:()=>online=false};
}

test('visited pages and catalogs survive loss of network; uncached navigation gets fallback',async()=>{
 const h=harness();await h.emit('install');
 await h.navigate('/en-US/standard/UNITS/UNIT_SETTLER/');
 await h.emit('message',{data:{type:'WARM',urls:['/data/catalogs/standard-en_US.json','/images/game/test.webp']}});
 h.offline();
 assert.match(await (await h.navigate('/en-US/standard/UNITS/UNIT_SETTLER/'))!.text(),/UNIT_SETTLER/);
 assert.equal(await (await h.navigate('/en-US/standard/UNITS/UNIT_MISSING/'))!.text(),'/offline.html');
 const response=await h.emit('fetch',{request:{url:'https://civilopedia.test/data/catalogs/standard-en_US.json',method:'GET',mode:'cors'}});
 assert.match(await response!.text(),/standard-en_US.json/);
 assert.equal(await h.navigate('https://external.test/'),undefined);
});

test('page cache is bounded and preserves launch and fallback pages',async()=>{
 const h=harness();await h.emit('install');
 for(let i=0;i<85;i++)await h.navigate(`/en-US/standard/UNITS/${i}/`);
 const store=[...h.stores.values()][0];assert.equal(store.size,82);
 h.offline();assert.equal(await (await h.navigate('/'))!.text(),'/');
 assert.equal(await (await h.navigate('/en-US/standard/UNITS/0/'))!.text(),'/offline.html');
 assert.match(await (await h.navigate('/en-US/standard/UNITS/84/'))!.text(),/84/);
});

test('activation retains previous assets and asset fetches can recover them offline',async()=>{
 const h=harness();await h.emit('install');
 h.stores.set('civilopedia-offline-previous',new Map([['https://civilopedia.test/_astro/previous.12345678.js',new Response('previous build')]]));
 await h.emit('activate');
 assert.ok(h.stores.has('civilopedia-offline-previous'));
 h.offline();
 const response=await h.emit('fetch',{request:{url:'https://civilopedia.test/_astro/previous.12345678.js',method:'GET',mode:'cors'}});
 assert.equal(await response!.text(),'previous build');
});

test('completed downloads serve uncached articles offline; incomplete downloads do not',async()=>{
 const h=harness();await h.emit('install');
 const url='https://civilopedia.test/en-US/standard/UNITS/DOWNLOADED/';
 h.stores.set('civilopedia-download-ready',new Map([[url,new Response('saved article')],['https://civilopedia.test/__offline_pack__',new Response(JSON.stringify({complete:true}))]]));
 h.stores.set('civilopedia-download-partial',new Map([['https://civilopedia.test/en-US/standard/UNITS/PARTIAL/',new Response('incomplete')],['https://civilopedia.test/__offline_pack__',new Response(JSON.stringify({complete:false}))]]));
 h.offline();
 assert.equal(await (await h.navigate('/en-US/standard/UNITS/DOWNLOADED/'))!.text(),'saved article');
 assert.equal(await (await h.navigate('/en-US/standard/UNITS/PARTIAL/'))!.text(),'/offline.html');
 h.stores.delete('civilopedia-download-ready');
 assert.equal(await (await h.navigate('/en-US/standard/UNITS/DOWNLOADED/'))!.text(),'/offline.html');
});

test('explicit downloads bypass the automatic recent-page cache',async()=>{
 const h=harness();await h.emit('install');
 const result=await h.emit('fetch',{request:{url:'https://civilopedia.test/en-US/standard/UNITS/DOWNLOAD/',method:'GET',mode:'cors',headers:new Headers({'X-Civilopedia-Download':'1'})}});
 assert.equal(result,undefined);
 assert.equal([...h.stores.values()][0]!.size,2);
});
