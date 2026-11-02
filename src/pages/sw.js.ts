import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../workers/offline.txt?raw';

export const prerender=true;
export function GET(){
 const hash=createHash('sha256');
 hash.update(readFileSync('data/runtime-version.json'));
 hash.update(readFileSync('tools/offline-manifests.ts'));
 for(const directory of ['src','public']){
  for(const file of readdirSync(directory,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()&&!f.name.startsWith('.')).map(f=>`${f.parentPath}/${f.name}`).sort()){
   hash.update(file);hash.update(readFileSync(file));
  }
 }
 return new Response(worker.replace('__VERSION__',hash.digest('hex').slice(0,20)),{headers:{'Content-Type':'application/javascript','Cache-Control':'no-cache'}});
}
