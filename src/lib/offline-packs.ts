export const packPrefix='civilopedia-download-';
export const packMarker='/__offline_pack__';
export interface OfflineAsset {url:string;bytes:number;sha256?:string;}
export interface OfflineManifest {version:string;locale:string;ruleset?:string;assets:OfflineAsset[];}
export class OfflineAssetChanged extends Error {}
export interface OfflinePack {id:string;locale:string;ruleset?:string;title:string;version:string;bytes:number;files:number;complete:boolean;}

export function packAssets(manifest:OfflineManifest):OfflineAsset[]{
 return [...new Map(manifest.assets.map(asset=>[asset.url,asset])).values()];
}

export async function downloadPack(manifest:OfflineManifest,title:string,options:{signal:AbortSignal;progress:(done:number,total:number)=>void;storage?:CacheStorage;request?:typeof fetch}){
 const storage=options.storage??caches,request=options.request??fetch;
 const assets=packAssets(manifest);
 const name=packPrefix+crypto.randomUUID();
 const cache=await storage.open(name);
 try{
  const pack:OfflinePack={id:manifest.ruleset&&manifest.ruleset!=='standard'?`${manifest.ruleset}/${manifest.locale}`:manifest.locale,locale:manifest.locale,ruleset:manifest.ruleset,title,version:manifest.version,bytes:assets.reduce((sum,asset)=>sum+asset.bytes,0),files:assets.length,complete:false};
  const marker=()=>new Response(JSON.stringify(pack),{headers:{'Content-Type':'application/json'}});
  await cache.put(packMarker,marker());
  let done=0;
  for(const asset of assets){
   options.signal.throwIfAborted();
   const response=await request(asset.url,{signal:options.signal,headers:{'X-Civilopedia-Download':'1'},cache:'no-cache'});
   if(!response.ok||response.redirected)throw new Error(`Download failed: ${asset.url}`);
   if(asset.sha256){
    const hash=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
    const actual=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
    if(actual!==asset.sha256)throw new OfflineAssetChanged(`Downloaded file changed: ${asset.url}`);
   }
   options.signal.throwIfAborted();
   await cache.put(asset.url,response);
   options.progress(++done,assets.length);
  }
  options.signal.throwIfAborted();
  pack.complete=true;
  await cache.put(packMarker,marker());
  return {name,pack};
 }catch(error){await storage.delete(name);throw error;}
}

export async function savedPacks(storage:CacheStorage=caches){
 const result:{name:string;pack:OfflinePack}[]=[];
 for(const name of await storage.keys()){
  if(!name.startsWith(packPrefix))continue;
  const marker=await (await storage.open(name)).match(packMarker);
  if(marker)result.push({name,pack:await marker.json()});
 }
 return result;
}
