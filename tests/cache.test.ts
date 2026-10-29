import test from 'node:test';
import assert from 'node:assert/strict';
import {cacheableRequest,cacheableResponse,cacheKey} from '../src/lib/response-cache.ts';
test('HTML cache isolates routes and versions and bypasses private requests',()=>{
 const request=new Request('https://civilopedia.test/en-US/standard/UNITS/UNIT_WARRIOR/');
 assert.ok(cacheableRequest(request));
 assert.notEqual(cacheKey(request,'a').url,cacheKey(request,'b').url);
 assert.notEqual(cacheKey(request,'a').url,cacheKey(new Request('https://civilopedia.test/zh-Hans-CN/standard/UNITS/UNIT_WARRIOR/'),'a').url);
 for(const headers of ([{authorization:'Bearer token'},{cookie:'session=x'},{range:'bytes=0-10'}] as Record<string,string>[]))assert.equal(cacheableRequest(new Request(request,{headers})),false);
 assert.equal(cacheableRequest(new Request(request.url+'?preview=1')),false);
 assert.equal(cacheableRequest(new Request(request,{method:'POST'})),false);
});
test('only successful public HTML is stored',()=>{
 assert.ok(cacheableResponse(new Response('html',{headers:{'content-type':'text/html'}})));
 for(const options of ([{status:404},{headers:{'set-cookie':'x=y'}},{headers:{'cache-control':'private'}},{headers:{'cache-control':'no-store'}},{headers:{vary:'Cookie'}},{headers:{'content-type':'application/json'}}] as ResponseInit[])){
  const headers=new Headers(options.headers);if(!headers.has('content-type'))headers.set('content-type','text/html');
  assert.equal(cacheableResponse(new Response('body',{...options,headers})),false);
 }
});
