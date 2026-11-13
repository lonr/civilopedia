import {join} from 'node:path';
import {getProfile} from './content.ts';
import type {GameEntry} from './content-types.ts';
import type {NativeFactExpression} from './native-fact-text.ts';
import {readJSON,type Ruleset} from './profiles.ts';

const indexes=new Map<Ruleset,ReturnType<typeof buildIndex>>();

function buildIndex(ruleset:Ruleset){
 const profile=getProfile(ruleset)!;
 const groupsByName=new Map<string,string>();
 for(const entry of profile.content.entries){
  if(entry.layout!=='UnitPromotion'||!entry.group)continue;
  const name=profile.content.groups[entry.group];
  if(name)groupsByName.set(name,entry.group);
 }
 const expressions=readJSON<Record<string,NativeFactExpression>>(join(profile.directory,'native-fact-expressions.json'));
 const groupsByFact=new Map<string,string>();
 for(const [fact,expression] of Object.entries(expressions)){
  const lookup=expression.expressions[0];
  if(expression.text!=='@@NATIVE_1@@'||expression.expressions.length!==1||lookup?.source!=='LOC_UNIT_PROMOTION_CLASS')continue;
  const name=lookup.args[0];
  const group=typeof name==='string'?groupsByName.get(name):undefined;
  if(group)groupsByFact.set(fact,group);
 }
 const unitsByGroup=new Map<string,GameEntry[]>();
 for(const unit of profile.content.entries){
  if(unit.layout!=='Unit')continue;
  const classFact=unit.nativeSidebar?.flatMap(box=>box.items??[])
   .find(item=>item.kind==='label'&&item.text&&groupsByFact.has(item.text));
  if(!classFact?.text)continue;
  const group=groupsByFact.get(classFact.text)!;
  const units=unitsByGroup.get(group)??[];
  units.push(unit);
  unitsByGroup.set(group,units);
 }
 return {groupsByFact,unitsByGroup};
}

export function promotionClasses(ruleset:Ruleset){
 let index=indexes.get(ruleset);
 if(!index){
  index=buildIndex(ruleset);
  indexes.set(ruleset,index);
 }
 return index;
}
