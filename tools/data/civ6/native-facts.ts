import {existsSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {GameEntry,NativeFact,NativeFactBox,TranslationRow} from '../../../src/lib/content-types.ts';

/** Serialize database values as data, never as executable strings. */
function lua(value:unknown):string {
 if(value==null)return 'nil';
 if(typeof value==='string')return '"'+value.replace(/[\\"\x00-\x1f]/gu,c=>c==='\\'?'\\\\':c==='"'?'\\"':'\\'+c.charCodeAt(0).toString().padStart(3,'0'))+'"';
 if(typeof value==='number'||typeof value==='boolean')return String(value);
 if(Array.isArray(value))return '{'+value.map(lua).join(',')+'}';
 return '{'+Object.entries(value as object).map(([k,v])=>'['+lua(k)+']='+lua(v)).join(',')+'}';
}
export interface NativeExpression {source:string;args:Array<string|number|{Name:string;Value:string|number}>}
export interface NativePortrait {kind:"icon"|"tall-icon"|"texture";name:string}
export function captureNativeFacts(db:DatabaseSync,assets:string,entries:GameEntry[],english:Record<string,TranslationRow>,ruleset='standard',sourceAudit?:Record<string,{path:string;sha256:string}>,portraits?:Record<string,NativePortrait>) {
 const ui=path.join(assets,'Base/Assets/UI');
 const roots=[...(ruleset==='gathering-storm'?[path.join(assets,'DLC/Expansion2/UI')]:[]),...(ruleset!=='standard'?[path.join(assets,'DLC/Expansion1/UI')]:[]),ui];
 const resolveSource=(name:string)=>{
  const found=roots.map(root=>path.join(root,name+'.lua')).find(existsSync);
  if(!found)throw new Error('Missing native layout source: '+name);
  return found;
 };
 const families=[...new Set(entries.map(e=>e.layout))].filter(f=>!['Simple','FrontPage'].includes(f));
 const sources=[...families.map(f=>'Civilopedia/CivilopediaPage_'+f),'TechAndCivicUnlockables','GameEffectsText'];
 const sourceFiles=Object.fromEntries(sources.map(name=>[name,resolveSource(name)]));
 if(sourceAudit)for(const [name,file] of Object.entries(sourceFiles))sourceAudit[name]={path:path.relative(assets,file),sha256:createHash('sha256').update(readFileSync(file)).digest('hex')};
 const names=new Set(sources.flatMap(f=>[...readFileSync(sourceFiles[f]!,'utf8').matchAll(/GameInfo\.([A-Za-z_0-9]+)/gu)].map(m=>m[1])));
 for(const name of ['GlobalParameters','TechnologyPrereqs','CivicPrereqs','CivilopediaPageChapterHeaders','CivilopediaPageChapterParagraphs'])names.add(name);
 const tables:Record<string,unknown>={};
 for(const name of names){
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))continue;
  const columns=db.prepare(`PRAGMA table_info("${name}")`).all();
  const booleans=columns.filter(c=>String(c.type).toUpperCase()==='BOOLEAN').map(c=>String(c.name));
  const rows=db.prepare(`SELECT * FROM "${name}"`).all().map(r=>{for(const k of booleans)if(r[k]!=null)r[k]=Boolean(r[k]) as never;return r;});
  tables[name]={primary:columns.filter(c=>Number(c.pk)>0).sort((a,b)=>Number(a.pk)-Number(b.pk)).map(c=>c.name),rows};
 }
 const pages=entries.filter(e=>families.includes(e.layout)).map(e=>({key:e.key,SectionId:e.section,PageId:e.id,PageLayoutId:e.layout,TextKeyPrefix:e.prefix,Title:e.name}));
 const dir=mkdtempSync(path.join(tmpdir(),'civ-native-facts-'));
 try{
  const input=path.join(dir,'input.lua');
  writeFileSync(input,'return '+lua({tables,pages,families,ui,sourceFiles,capturePortraits:!!portraits,english:Object.fromEntries(Object.entries(english).map(([k,v])=>[k,v.Text]))}));
  const result=spawnSync('lua',[fileURLToPath(new URL('./native-facts.lua',import.meta.url)),input],{encoding:'utf8',maxBuffer:64*1024*1024});
  if(result.status!==0)throw new Error('Native facts capture failed:\n'+result.stderr);
  const capture=JSON.parse(result.stdout) as {pages:Record<string,NativeFactBox[]|object>;expressions:NativeExpression[];portraits:Record<string,NativePortrait>};
  if(portraits)Object.assign(portraits,capture.portraits);
  const expressions:Record<string,{text:string;expressions:NativeExpression[]}>={};
  function text(value:string):string{
   if(!value.includes('@@NATIVE_'))return value;
   // Store only the dependencies used by this expression, with stable tokens.
   const dependencies:NativeExpression[]=[];
   const indices=new Map<number,number>();
   function remap(s:string):string{return s.replace(/@@NATIVE_(\d+)@@/gu,(_,id:string)=>{
    const index=Number(id)-1;
    if(!indices.has(index)){
     const e=capture.expressions[index]!;
     const mapped={source:remap(e.source),args:(Array.isArray(e.args)?e.args:[]).map(a=>typeof a==='string'?remap(a):typeof a==='object'?{Name:a.Name,Value:typeof a.Value==='string'?remap(a.Value):a.Value}:a)};
     indices.set(index,dependencies.length+1);dependencies.push(mapped);
    }
    return '@@NATIVE_'+indices.get(index)+'@@';
   });}
   const mapped=remap(value);
   const key='LOC_NATIVE_FACT_'+createHash('sha256').update(JSON.stringify([mapped,dependencies])).digest('hex').slice(0,16).toUpperCase();
   expressions[key]={text:mapped,expressions:dependencies};
   return key;
  }
  const pagesById=new Map(entries.filter(e=>e.id!=='INTRO').map(e=>[e.id,e.key]));
  for(const entry of entries){
   if(!families.includes(entry.layout))continue;
   const boxes=capture.pages[entry.key];
   entry.nativeSidebar=(Array.isArray(boxes)?boxes:[]).map(box=>({title:box.title,sections:[],items:box.items.map((item:NativeFact)=>{
    if(item.text)item.text=text(item.text);
    if(typeof item.value==='string')item.value=text(item.value);
    for(const icon of [...(item.icons??[]),...(item.icon?[item.icon]:[])]){
     if(icon.tooltip)icon.tooltip=text(icon.tooltip);
     if(icon.target){const target=pagesById.get(icon.target);if(target)icon.target=target;else delete icon.target;}
    }
    return item;
   })}));
   entry.nativeLayout=true;entry.stats=[];entry.related=[];
  }
  return expressions;
 }finally{rmSync(dir,{recursive:true,force:true});}
}
