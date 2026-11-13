import {initializeOfflineDownloads} from './offline-downloads';
// Development pages must never be cached by a production service worker.
if(import.meta.env.PROD&&'serviceWorker' in navigator){
 void (async()=>{
  let updating=false;
  let downloadsInitialized=false;
  function enableDownloads(){
   if(downloadsInitialized||!navigator.serviceWorker.controller)return;
   const channel=new MessageChannel();
   const timeout=window.setTimeout(()=>channel.port1.close(),5000);
   channel.port1.onmessage=event=>{
    clearTimeout(timeout);channel.port1.close();
    if(event.data?.downloads&&!downloadsInitialized){downloadsInitialized=true;initializeOfflineDownloads();}
   };
   navigator.serviceWorker.controller.postMessage({type:'CAPABILITIES'},[channel.port2]);
  }
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(updating)location.reload();else {warm();enableDownloads();}});
  const registration=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
  await navigator.serviceWorker.ready;
  enableDownloads();
  function warm(){
   const context=document.querySelector<HTMLElement>('[data-workspace]')?.dataset.workspace;
   const {locale,ruleset}=context?JSON.parse(context):{};
   const urls=[location.pathname,'/',...performance.getEntriesByType('resource').map(resource=>resource.name)];
   if(locale)urls.push(`/${locale.slug}/${ruleset}/`,`/data/catalogs/${ruleset}-${locale.id}.json`);
   navigator.serviceWorker.controller?.postMessage({type:'WARM',urls:[...new Set(urls)]});
  }
  if(document.readyState==='complete')warm();else window.addEventListener('load',warm,{once:true});
  function offerUpdate(){
   if(!registration.waiting||document.querySelector('[data-offline-update]'))return;
   const panel=document.createElement('aside');panel.dataset.offlineUpdate='';
   panel.setAttribute('aria-label','App update');
   panel.style.cssText='position:fixed;bottom:24px;right:16px;z-index:1000;background:#302421;color:#fff0c4;padding:14px;border:1px solid #b59b63;max-width:calc(100vw - 32px);font:14px system-ui';
   panel.append('An update is available. ');
   const button=document.createElement('button');button.textContent='Update and reload';
   button.addEventListener('click',()=>{if(registration.waiting){updating=true;registration.waiting.postMessage({type:'ACTIVATE'});}});
   panel.append(button);document.body.append(panel);
  }
  offerUpdate();
  registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',offerUpdate));
 })().catch(()=>{/* Installation or storage failure must not block reading. */});
}
