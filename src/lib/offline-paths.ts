export function offlineManifestPath(ruleset:string,locale:string){
 return `/data/offline/${ruleset==='standard'?'':encodeURIComponent(ruleset)+'/'}${encodeURIComponent(locale)}.json`;
}
