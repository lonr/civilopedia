import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {downloadPack,OfflineAssetChanged,packAssets,savedPacks,type OfflineManifest} from '../src/lib/offline-packs.ts';
const manifest:OfflineManifest={version:'v1',locale:'en_US',assets:[{url:'/_astro/app.js',bytes:10},{url:'/en-US/standard/UNITS/',bytes:20},{url:'/en-US/standard/TECHS/',bytes:30}]};
function storage(){
 const stores=new Map<string,Map<string,Response>>();
 const api={async keys(){return [...stores.keys()];},async delete(name:string){return stores.delete(name);},async open(name:string){
  if(!stores.has(name))stores.set(name,new Map());const store=stores.get(name)!;
  return {async put(url:string,response:Response){store.set(url,response.clone());},async match(url:string){return store.get(url)?.clone();}};
 }} as unknown as CacheStorage;
 return {api,stores};
}
test('language packs include pages across sections and deduplicate shared assets',()=>{
 const assets=packAssets({...manifest,assets:[...manifest.assets,manifest.assets[0]!]});
 assert.equal(assets.reduce((sum,a)=>sum+a.bytes,0),60);
 assert.deepEqual(assets.map(a=>a.url),manifest.assets.map(a=>a.url));
});
test('packs become available only after all files save; progress and removal work',async()=>{
 const s=storage(),progress:number[]=[];
 const result=await downloadPack(manifest,'English',{storage:s.api,signal:new AbortController().signal,progress:done=>progress.push(done),request:async()=>{
  for(const entry of await savedPacks(s.api))assert.equal(entry.pack.complete,false);
  return new Response('content');
 }});
 assert.deepEqual(progress,[1,2,3]);assert.equal(result.pack.bytes,60);
 assert.equal(result.pack.id,'en_US');
 assert.equal((await savedPacks(s.api))[0]!.pack.complete,true);
 await s.api.delete(result.name);assert.equal((await savedPacks(s.api)).length,0);
});
test('failed and cancelled replacements clean up without deleting the previous pack',async()=>{
 for(const cancel of [false,true]){
  const s=storage(),controller=new AbortController();
  const previous=await downloadPack(manifest,'English',{storage:s.api,signal:controller.signal,progress:()=>{},request:async()=>new Response('old')});
  let calls=0;
  await assert.rejects(downloadPack(manifest,'English',{storage:s.api,signal:controller.signal,progress:()=>{},request:async()=>{
   if(++calls===1){if(cancel)controller.abort();return new Response('new');}
   return new Response('unavailable',{status:503});
  }}));
  assert.equal(s.stores.size,1);assert.ok(s.stores.has(previous.name));
 }
});

test('Standard downloads keep their legacy identity while expansions use separate keys',async()=>{
 const s=storage();
 const save=(ruleset?:string)=>downloadPack({...manifest,ruleset},'English',{
  storage:s.api,signal:new AbortController().signal,progress:()=>{},request:async()=>new Response('content'),
 });
 const legacy=await save();
 const standard=await save('standard');
 const expansion=await save('gathering-storm');
 assert.equal(legacy.pack.id,standard.pack.id);
 assert.notEqual(expansion.pack.id,standard.pack.id);
 await s.api.delete(standard.name);
 assert.deepEqual((await savedPacks(s.api)).map(({pack})=>pack.id),['en_US','gathering-storm/en_US']);
});


test('a changed page of the same size cannot replace a completed download',async()=>{
 const s=storage();
 const options={storage:s.api,signal:new AbortController().signal,progress:()=>{}};
 const previous=await downloadPack(manifest,'English',{...options,request:async()=>new Response('old')});
 const page='/en-US/standard/UNITS/';
 const bytes='new page';
 const release={...manifest,version:'v2',assets:[{url:page,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}]};
 await assert.rejects(downloadPack(release,'English',{...options,request:async()=>new Response('old page')}),OfflineAssetChanged);
 assert.deepEqual(await s.api.keys(),[previous.name]);
 const completed=await downloadPack(release,'English',{...options,request:async()=>new Response(bytes)});
 assert.equal(completed.pack.complete,true);
});
