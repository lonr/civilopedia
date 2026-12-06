import {createHash} from 'node:crypto';
import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import type {ContentData,GameEntry,RelatedGroup} from '../../../src/lib/content-types.ts';
import type {NativeFactExpression} from '../../../src/lib/native-fact-text.ts';

const preceding='precedingPromotions';
const following='followingPromotions';

export function addPromotionLinks(db:DatabaseSync,entries:GameEntry[],expressions:Record<string,NativeFactExpression>){
 const promotions=new Map(entries.filter(entry=>entry.layout==='UnitPromotion').map(entry=>[entry.id,entry]));
 const entriesByKey=new Map([...promotions.values()].map(entry=>[entry.key,entry]));
 const rows=db.prepare('SELECT UnitPromotion, PrereqUnitPromotion FROM UnitPromotionPrereqs ORDER BY UnitPromotion, PrereqUnitPromotion').all();
 const groups=new Map<GameEntry,RelatedGroup[]>();
 function link(entry:GameEntry,label:string,target:GameEntry){
  const related=groups.get(entry)??[];
  let group=related.find(item=>item.label===label);
  if(!group){group={label,keys:[]};related.push(group);groups.set(entry,related);}
  if(!group.keys.includes(target.key))group.keys.push(target.key);
 }
 for(const row of rows){
  const next=promotions.get(String(row.UnitPromotion));
  const previous=promotions.get(String(row.PrereqUnitPromotion));
  if(!next||!previous||next===previous)continue;
  link(next,preceding,previous);
  link(previous,following,next);
 }
 for(const entry of promotions.values()){
  const links=groups.get(entry)??[];
  const requirements=links.find(group=>group.label===preceding);
  const targets=new Map(requirements?.keys.flatMap(key=>{
   const target=entriesByKey.get(key);
   return target?[[target.name,key] as const]:[];
  }));
  const linked=new Set<string>();
  const box=entry.nativeSidebar?.find(box=>box.title==='LOC_UI_PEDIA_REQUIREMENTS');
  for(const item of box?.items??[]){
   if(item.kind!=='label'||!item.text)continue;
   const expression=expressions[item.text];
   if(expression?.text!=='[ICON_Bullet] @@NATIVE_1@@'||expression.expressions.length!==1)continue;
   const key=targets.get(expression.expressions[0]!.source);
   if(key){item.target=key;linked.add(key);}
  }
  if(requirements)requirements.keys=requirements.keys.filter(key=>!linked.has(key));
  entry.related=[
   ...entry.related.filter(group=>group.label!==preceding&&group.label!==following),
   ...links.filter(group=>group.keys.length).sort((a,b)=>Number(a.label===following)-Number(b.label===following)),
  ];
 }
}

if(import.meta.main){
 const [contentArg,gameplayArg]=process.argv.slice(2);
 if(!contentArg||!gameplayArg)throw new Error('Usage: node tools/data/civ6/promotion-links.ts <content.json> <DebugGameplay.sqlite>');
 const file=resolve(contentArg),gameplay=resolve(gameplayArg);
 const content=JSON.parse(readFileSync(file,'utf8')) as ContentData;
 const hash=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
 if(hash(readFileSync(gameplay))!==content.snapshot.gameplayHash)throw new Error('Gameplay database does not match this content snapshot.');
 const db=new DatabaseSync(gameplay,{readOnly:true});
 const expressions=JSON.parse(readFileSync(join(dirname(file),'native-fact-expressions.json'),'utf8')) as Record<string,NativeFactExpression>;
 try{addPromotionLinks(db,content.entries,expressions);}finally{db.close();}
 const bytes=JSON.stringify(content);
 const manifestFile=join(dirname(file),'manifest.json');
 if(existsSync(manifestFile)){
  const manifest=JSON.parse(readFileSync(manifestFile,'utf8'));
  if(manifest.ruleset!==content.ruleset||manifest.files?.['content.json']!==hash(readFileSync(file)))
   throw new Error('Installed profile manifest does not match the source content.');
  manifest.files['content.json']=hash(bytes);
  writeFileSync(manifestFile+'.next',JSON.stringify(manifest,null,2)+'\n');
 }
 writeFileSync(file+'.next',bytes);
 renameSync(file+'.next',file);
 if(existsSync(manifestFile))renameSync(manifestFile+'.next',manifestFile);
}
