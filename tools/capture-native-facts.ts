import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {GameEntry,NativeFact,NativeFactBox,TranslationRow} from '../src/lib/content-types.ts';

/** Serialize database values as data, never as executable strings. */
function lua(value:unknown):string {
 if(value==null)return 'nil';
 if(typeof value==='string')return '"'+value.replace(/[\\"\x00-\x1f]/gu,c=>c==='\\'?'\\\\':c==='"'?'\\"':'\\'+c.charCodeAt(0).toString().padStart(3,'0'))+'"';
 if(typeof value==='number'||typeof value==='boolean')return String(value);
 if(Array.isArray(value))return '{'+value.map(lua).join(',')+'}';
 return '{'+Object.entries(value as object).map(([k,v])=>'['+lua(k)+']='+lua(v)).join(',')+'}';
}
export interface NativeExpression {source:string;args:Array<string|number|{Name:string;Value:string|number}>}
export function captureNativeFacts(db:DatabaseSync,assets:string,entries:GameEntry[],english:Record<string,TranslationRow>) {
 const ui=path.join(assets,'Base/Assets/UI');
 const families=[...new Set(entries.map(e=>e.layout))].filter(f=>!['Simple','FrontPage'].includes(f));
 const sources=[...families.map(f=>'Civilopedia/CivilopediaPage_'+f),'TechAndCivicUnlockables','GameEffectsText'];
 const names=new Set(sources.flatMap(f=>[...readFileSync(path.join(ui,f+'.lua'),'utf8').matchAll(/GameInfo\.([A-Za-z_0-9]+)/gu)].map(m=>m[1])));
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
  writeFileSync(input,'return '+lua({tables,pages,families,ui,english:Object.fromEntries(Object.entries(english).map(([k,v])=>[k,v.Text]))}));
  const result=spawnSync('lua',['tools/capture-native-facts.lua',input],{encoding:'utf8',maxBuffer:64*1024*1024});
  if(result.status!==0)throw new Error('Native facts capture failed:\n'+result.stderr);
  const capture=JSON.parse(result.stdout) as {pages:Record<string,NativeFactBox[]|object>;expressions:NativeExpression[]};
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
