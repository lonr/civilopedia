import {downloadPack,OfflineAssetChanged,packAssets,savedPacks,type OfflineManifest} from '../lib/offline-packs';

import {offlineManifestPath} from '../lib/offline-paths';

export function initializeOfflineDownloads(){
 const panel=document.querySelector<HTMLElement>('[data-offline-downloads]');
 const context=document.querySelector<HTMLElement>('[data-workspace]')?.dataset.workspace;
 if(!panel||!context||!('caches' in window))return;
 const {ruleset,rulesetLabel}=JSON.parse(context) as {ruleset:string;rulesetLabel:string};
 const language=panel.querySelector<HTMLSelectElement>('[data-offline-language]')!;
 const start=panel.querySelector<HTMLButtonElement>('[data-offline-start]')!;
 const cancel=panel.querySelector<HTMLButtonElement>('[data-offline-cancel]')!;
 const status=panel.querySelector<HTMLElement>('[data-offline-status]')!;
 const estimate=panel.querySelector<HTMLElement>('[data-offline-estimate]')!;
 const progress=panel.querySelector<HTMLProgressElement>('progress')!;
 const list=panel.querySelector<HTMLElement>('[data-offline-list]')!;
 const size=(bytes:number)=>`${(bytes/1024/1024).toFixed(1)} MB`;
 let manifest:OfflineManifest|undefined,controller:AbortController|undefined;
 let loadId=0;
 panel.hidden=false;

 async function render(){
  list.replaceChildren();
  for(const {name,pack} of await savedPacks()){
   const item=document.createElement('li');
   const text=document.createElement('span');
   text.textContent=`${pack.title} · ${size(pack.bytes)}${!pack.complete?' · Incomplete':manifest&&pack.version!==manifest.version?' · Earlier release':''}`;
   const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';remove.disabled=!!controller;
   remove.addEventListener('click',()=>{void caches.delete(name).then(render).catch(()=>{status.textContent='Could not remove this download.';});});
   item.append(text,remove);list.append(item);
  }
 }
 async function load(){
  if(controller)return;
  const currentLoad=++loadId;
  const locale=language.value;
  manifest=undefined;start.disabled=true;
  estimate.textContent='Calculating download size…';
  try{
   const response=await fetch(offlineManifestPath(ruleset,locale));
   if(!response.ok)throw Error('Manifest unavailable');
   const next=await response.json() as OfflineManifest;
   if(currentLoad!==loadId)return;
   if(next.locale!==locale||(next.ruleset??'standard')!==ruleset)throw Error('Unexpected download language');
   manifest=next;
   const assets=packAssets(manifest);
   estimate.textContent=`About ${size(assets.reduce((sum,asset)=>sum+asset.bytes,0))} · ${assets.length} files, including artwork. Transfer may be smaller.`;
   start.disabled=false;
   await render();
  }catch{if(currentLoad!==loadId)return;start.disabled=true;estimate.textContent='Connect to the internet to prepare a download.';}
 }
 language.addEventListener('change',()=>{void load();});
 panel.closest('details.window-settings')?.addEventListener('toggle',()=>{
  if(panel.closest('details')?.open)void load();
 });
 window.addEventListener('online',()=>{void load();});
 cancel.addEventListener('click',()=>controller?.abort());
 window.addEventListener('pagehide',()=>controller?.abort());
 start.addEventListener('click',()=>{void (async()=>{
  if(!manifest||controller)return;
  const title=`${language.selectedOptions[0]!.textContent} · ${rulesetLabel}`;
  controller=new AbortController();
  language.disabled=true;start.disabled=true;cancel.hidden=false;progress.hidden=false;progress.value=0;
  status.textContent='Downloading… Keep this page open.';
  try{
   await render();
   const result=await downloadPack(manifest,title,{signal:controller.signal,progress:(done,total)=>{
    progress.max=total;progress.value=done;status.textContent=`Saving ${done} of ${total} files. Keep this page open.`;
   }});
   // Preserve the previous download until its replacement is complete.
   const complete=(await savedPacks()).filter(({pack})=>pack.id===result.pack.id&&pack.complete);
   for(const previous of complete.slice(0,-1))await caches.delete(previous.name);
   status.textContent='Download complete. Available offline.';
  }catch(error){
   if(error instanceof OfflineAssetChanged)status.textContent='The site changed during the download. Reload and try again.';
   else status.textContent=controller.signal.aborted?'Download cancelled.':error instanceof DOMException&&error.name==='QuotaExceededError'?'Not enough storage. Remove a download and try again.':'Download failed. Check your connection and try again.';
  }finally{
   controller=undefined;language.disabled=false;start.disabled=false;cancel.hidden=true;progress.hidden=true;
   await render();
  }
 })().catch(()=>{status.textContent='Offline storage is unavailable in this browser.';});});
 void render().catch(()=>{status.textContent='Offline storage is unavailable in this browser.';});
 if(panel.closest('details')?.open)void load();
}
