/** Cache only public full HTML. Query, auth, and partial responses bypass it. */
export function cacheableRequest(request:Request):boolean {
 const url=new URL(request.url);
 return request.method==='GET' && !url.search && !request.headers.has('authorization') && !request.headers.has('range') && !request.headers.has('cookie');
}
export function cacheableResponse(response:Response):boolean {
 return response.status===200 && response.headers.get('content-type')?.includes('text/html')===true && !response.headers.has('set-cookie') && !/private|no-store/iu.test(response.headers.get('cache-control')??'') && !response.headers.has('vary');
}
export function cacheKey(request:Request,version:string):Request {
 const url=new URL(request.url);url.searchParams.set('__civilopedia_version',version);
 return new Request(url,{method:'GET'});
}
