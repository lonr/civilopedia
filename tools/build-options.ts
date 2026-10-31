export function buildOptions(env:Record<string,string|undefined>,requireSite=false){
 const raw=env.SITE_URL;
 let site:URL|undefined;
 if(raw){
  site=new URL(raw);
  if(!['http:','https:'].includes(site.protocol) || site.pathname!=='/' || site.search || site.hash || site.username || site.password)throw new Error('SITE_URL must be an HTTP(S) origin without a path, query, fragment, or credentials.');
 }
 if(requireSite && (!site || site.protocol!=='https:'))throw new Error('Cloudflare builds require SITE_URL to be the public HTTPS origin.');
 if(env.SITE_NOINDEX!==undefined && !['0','1'].includes(env.SITE_NOINDEX))throw new Error('SITE_NOINDEX must be 0 or 1.');
 const assetFileLimit=Number(env.ASSET_FILE_LIMIT??20000);
 if(![20000,100000].includes(assetFileLimit))throw new Error('ASSET_FILE_LIMIT must be 20000 (Free) or 100000 (Paid).');
 return {site,noindex:env.SITE_NOINDEX==='1',assetFileLimit};
}
