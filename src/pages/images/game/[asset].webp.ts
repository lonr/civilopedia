import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {APIRoute} from 'astro';
import {profileSources} from '../../../lib/profiles';

export function getStaticPaths(){
 const files=new Map<string,string>();
 for(const profile of profileSources()){
  if(profile.directory==='data')continue;
  const directory=join(profile.directory,'artwork');
  if(!existsSync(directory))continue;
  for(const name of readdirSync(directory)){
   if(!/^[\w.-]+-[a-f\d]{12}\.webp$/u.test(name)||existsSync(join('public/images/game',name)))continue;
   files.set(name.slice(0,-5),join(directory,name));
  }
 }
 return [...files].map(([asset,file])=>({params:{asset},props:{file}}));
}

export const GET:APIRoute=({props})=>new Response(new Uint8Array(readFileSync(props.file)),{headers:{'Content-Type':'image/webp'}});
