import type {GameEntry, Chapter, SidebarBox, SidebarSection} from '../../../src/lib/content-types.ts';
type Row=Record<string,string|number|null>;
interface Context { has:(key:string)=>boolean; rows:(table:string)=>Row[]; one:(table:string,field:string,value:unknown)=>Row|undefined; matching:(table:string,field:string,value:string)=>Row[]; pagesById:Map<string,string>; }
const str=(v:unknown)=>v==null?'':String(v);
const heading:Record<string,string>={uniqueTo:'LOC_UI_PEDIA_UNIQUE_TO',replaces:'LOC_UI_PEDIA_REPLACES',replacedBy:'LOC_UI_PEDIA_REPLACED_BY',upgradesTo:'LOC_UI_PEDIA_UPGRADES_TO',upgradesFrom:'LOC_UI_PEDIA_UPGRADE_FROM',obsoleteWith:'LOC_UI_PEDIA_MADE_OBSOLETE_BY',technology:'LOC_TECHNOLOGY_NAME',civic:'LOC_CIVIC_NAME',district:'LOC_DISTRICT_NAME',building:'LOC_BUILDING_NAME',resources:'LOC_RESOURCE_NAME',terrain:'LOC_UI_PEDIA_PLACEMENT',improvements:'LOC_UI_PEDIA_IMPROVED_BY',civilization:'LOC_UI_PEDIA_CIVILIZATIONS',leaders:'LOC_UI_PEDIA_LEADERS',requires:'LOC_UI_PEDIA_PROMOTIONS'};
const costs=new Set(['productionCost','scienceCost','cultureCost','maintenance']);
const statHeading:Record<string,string>={productionCost:'LOC_UI_PEDIA_PRODUCTION_COST',scienceCost:'LOC_UI_PEDIA_RESEARCH_COST',cultureCost:'LOC_UI_PEDIA_CULTURE_COST',maintenance:'LOC_UI_PEDIA_MAITENANCE_COST'};
const statIcon:Record<string,string>={movement:'[ICON_Movement]',meleeStrength:'[ICON_Strength]',rangedStrength:'[ICON_Ranged]',bombardStrength:'[ICON_Bombard]',religiousStrength:'[ICON_Religion]',range:'[ICON_Range]',charges:'[ICON_Charges]',productionCost:'[ICON_Production]',scienceCost:'[ICON_Science]',cultureCost:'[ICON_Culture]',maintenance:'[ICON_Gold]'};

/** Native column/box placement, derived independently from the game's Lua layouts.
 * Static database values are retained; no running-game player modifiers are invented. */
export function applyNativeLayout(entry:GameEntry, c:Context):void {
 const {layout,id}=entry;
 if (layout==='Simple'||layout==='FrontPage') return;
 entry.nativeLayout=true;
 const boxes:SidebarBox[]=entry.nativeSidebar??[];
 const box=(title:string)=>{let b=boxes.find(b=>b.title===title);if(!b){b={title,sections:[]};boxes.push(b);}return b;};
 const add=(title:string,s:SidebarSection)=>{if(s.keys?.length||s.paragraphs?.length||s.stats?.length||s.icons?.length)box(title).sections.push(s);};
 const key=(id:unknown)=>c.pagesById.get(str(id));
 const keys=(ids:unknown[])=>[...new Set(ids.map(key).filter((v):v is string=>!!v))];
 const link=(title:string,header:string,ids:unknown[])=>add(title,{title:header,keys:keys(ids)});
 const paragraph=(title:string,header:string,values:unknown[])=>add(title,{title:header,paragraphs:values.map(str).filter(Boolean)});
 const TRAITS='LOC_UI_PEDIA_TRAITS',REQ='LOC_UI_PEDIA_REQUIREMENTS',USE='LOC_UI_PEDIA_USAGE',PREF='LOC_UI_PEDIA_PREFERENCES',GEO='LOC_UI_PEDIA_GEOGRAPHY_AND_SOCIAL_DATA';
 entry.quotes=[];
 const quoted=entry.chapters.filter(ch=>ch.title==='quotation').flatMap(ch=>ch.paragraphs);
 for(const text of quoted)entry.quotes.push({text});
 entry.chapters=entry.chapters.filter(ch=>ch.title!=='quotation');
 const entityTables:Record<string,[string,string]>={Leader:['Leaders','LeaderType'],CityState:['Civilizations','CivilizationType'],Building:['Buildings','BuildingType'],Unit:['Units','UnitType'],District:['Districts','DistrictType'],Technology:['Technologies','TechnologyType'],Civic:['Civics','CivicType'],Improvement:['Improvements','ImprovementType'],Feature:['Features','FeatureType'],Terrain:['Terrains','TerrainType'],Resource:['Resources','ResourceType'],Policy:['Policies','PolicyType'],Belief:['Beliefs','BeliefType'],Project:['Projects','ProjectType'],Religion:['Religions','ReligionType'],Route:['Routes','RouteType'],Government:['Governments','GovernmentType'],UnitPromotion:['UnitPromotions','UnitPromotionType'],GreatPerson:['GreatPersonIndividuals','GreatPersonIndividualType']};
 const spec=entityTables[layout],entity=spec?c.one(spec[0],spec[1],id):undefined;
 if(entity?.Quote&&!entry.quotes.some(q=>q.text===entity.Quote))entry.quotes.push({text:str(entity.Quote)});
 if(layout==='Leader'||layout==='CityState'){
  entry.chapters=entry.chapters.filter(ch=>ch.title.startsWith('LOC_PEDIA_'));
  entry.hidePortrait=false;
  const leaderIds=new Set<string>();
  const inherit=(leaderId:string)=>{if(leaderIds.has(leaderId))return;leaderIds.add(leaderId);const parent=c.one('Leaders','LeaderType',leaderId)?.InheritFrom;if(parent)inherit(str(parent));};
  if(layout==='Leader')inherit(id);else for(const r of c.matching('CivilizationLeaders','CivilizationType',id))inherit(str(r.LeaderType));
  const traits=new Set<string>();
  for(const r of c.rows('LeaderTraits'))if(leaderIds.has(str(r.LeaderType)))traits.add(str(r.TraitType));
  if(layout==='CityState')for(const r of c.matching('CivilizationTraits','CivilizationType',id))traits.add(str(r.TraitType));
  const units:unknown[]=[],infra:unknown[]=[],abilities:Chapter[]=[];
  for(const traitId of traits){
   let infrastructure=false;
   for(const [table,field] of [['Units','UnitType'],['Buildings','BuildingType'],['Districts','DistrictType'],['Improvements','ImprovementType']]){
    const rows=c.matching(table!,'TraitType',traitId);infrastructure ||= rows.length>0;
    for(const row of rows)(table==='Units'?units:infra).push(row[field!]);
   }
   const trait=c.one('Traits','TraitType',traitId);
   if(trait?.Name&&trait.Description&&c.has(str(trait.Description))&&!trait.InternalOnly&&(!infrastructure||layout==='CityState'))abilities.push({title:abilities.length?'':'LOC_UI_PEDIA_UNIQUE_ABILITY',bodyTitle:str(trait.Name),paragraphs:[str(trait.Description)]});
  }
  entry.chapters.unshift(...abilities);
  if(layout==='Leader'){
   // ARX Civ_LEADER images are civilization crests, not leader portraits.
   delete entry.portrait;
   link(TRAITS,'LOC_UI_PEDIA_CIVILIZATIONS',c.rows('CivilizationLeaders').filter(r=>leaderIds.has(str(r.LeaderType))).map(r=>r.CivilizationType));
   link(TRAITS,'LOC_UI_PEDIA_SPECIAL_UNITS',units);link(TRAITS,'LOC_UI_PEDIA_SPECIAL_INFRASTRUCTURE',infra);
   const agendas=c.rows('HistoricalAgendas').filter(r=>leaderIds.has(str(r.LeaderType))).flatMap(r=>{const a=c.one('Agendas','AgendaType',r.AgendaType);return a?[a.Name,a.Description]:[];});
   paragraph(PREF,'LOC_UI_PEDIA_AGENDAS',agendas);
   entry.quotes=c.rows('LeaderQuotes').filter(r=>leaderIds.has(str(r.LeaderType))).map(r=>({text:str(r.Quote)}));
  }else{
   const types:Record<string,[string,string]>={INDUSTRIAL:['INDUSTRIAL','INDUSTRIAL'],CULTURAL:['CULTURE','CULTURAL'],TRADE:['TRADE','TRADE'],MILITARISTIC:['MILITARISTIC','MILITARISTIC'],RELIGIOUS:['FAITH','RELIGIOUS'],SCIENTIFIC:['SCIENCE','SCIENTIFIC']};
   for(const [suffix,[icon,type]] of Object.entries(types))if(leaderIds.has('LEADER_MINOR_CIV_'+suffix))add('LOC_UI_PEDIA_CITY_STATE_TYPE',{title:'',icons:[{icon:'ICON_CITYSTATE_'+icon,label:'LOC_CITY_STATES_TYPE_'+type,color:'#fff'}]});
  }
  const religions=c.rows('FavoredReligions').filter(r=>layout==='Leader'?r.CivilizationType==null&&leaderIds.has(str(r.LeaderType)):(r.CivilizationType==null||r.CivilizationType===id)&&(r.LeaderType==null||leaderIds.has(str(r.LeaderType))));
  link(PREF,'LOC_UI_PEDIA_PREFERRED_RELIGION',religions.map(r=>r.ReligionType));
  const info=layout==='Leader'?c.rows('LeaderInfo').filter(r=>leaderIds.has(str(r.LeaderType))):c.matching('CivilizationInfo','CivilizationType',id);
  for(const r of info.sort((a,b)=>Number(a.SortIndex)-Number(b.SortIndex)))paragraph(GEO,str(r.Header),[r.Caption]);
  entry.related=[];entry.stats=[];
 } else if(layout!=='Civilization'){
  // Classify existing facts into the native boxes, retaining every imported value.
  const traitRelations=new Set(['uniqueTo','replaces','replacedBy','upgradesTo','upgradesFrom','obsoleteWith']);
  for(const group of entry.related){
   if(layout==='UnitPromotion'&&group.label==='leadsTo')continue;
   let title=traitRelations.has(group.label)?TRAITS:REQ;
   let label=heading[group.label]??group.label;
   if(group.label==='unlocks'){title='LOC_UI_PEDIA_UNLOCKS';label='';}
   if(group.label==='leadsTo'){title='LOC_UI_PEDIA_PROGRESSION';label=layout==='Technology'?'LOC_UI_PEDIA_LEADS_TO_TECHS':'LOC_UI_PEDIA_LEADS_TO_CIVICS';}
   if(group.label==='requires'&&(layout==='Technology'||layout==='Civic'))label=layout==='Technology'?'LOC_UI_PEDIA_REQUIRED_TECHNOLOGIES':'LOC_UI_PEDIA_REQUIRED_CIVICS';
   if(group.label==='improvements'){title=USE;label=layout==='Unit'?'LOC_UI_PEDIA_USAGE_CAN_CONSTRUCT':'LOC_UI_PEDIA_IMPROVED_BY';}
   if(group.label==='resources'&&['Terrain','Feature'].includes(layout)){title=TRAITS;label='LOC_UI_PEDIA_VALID_RESOURCES';}
   add(title,{title:label,keys:group.keys});
  }
  for(const stat of entry.stats){
   if(layout==='Government' || (layout==='Project'&&costs.has(stat.label)))continue;
   const title=costs.has(stat.label)||(stat.label==='era'&&['Technology','Civic','Route'].includes(layout))?REQ:TRAITS;
   const value={...stat,icon:stat.icon??statIcon[stat.label]};
   // Native units do not expose the generic imported sight range field.
   if(layout==='Unit'&&stat.label==='sight')continue;
   add(title,{title:statHeading[stat.label]??'',stats:[value]});
  }
  entry.related=[];entry.stats=[];
  if(layout==='Technology'||layout==='Civic'){
   const boostTitle=layout==='Technology'?'eureka':'inspiration';
   const boost=entry.chapters.filter(ch=>ch.title===boostTitle).flatMap(ch=>ch.paragraphs);
   paragraph(REQ,'LOC_UI_PEDIA_BOOSTS',boost);
   entry.chapters=entry.chapters.filter(ch=>ch.title!==boostTitle);
  }
  if(layout==='GreatPerson'){
   for(const ch of entry.chapters)if(ch.title==='ability')ch.title='LOC_UI_PEDIA_UNIQUE_ABILITY';
  }
  if(layout==='Government'||layout==='UnitPromotion')entry.hidePortrait=true;
  if(['Government','Terrain','Resource','Religion','GreatPerson'].includes(layout))entry.chapters=entry.chapters.filter(ch=>ch.title!=='description');
  if(layout==='Policy')link(TRAITS,'LOC_UI_PEDIA_MADE_OBSOLETE_BY',c.matching('ObsoletePolicies','ObsoletePolicy',id).map(r=>r.PolicyType));
  if(layout==='Unit'&&entity?.Spy){
   for(const mission of c.rows('UnitOperations').filter(r=>r.InterfaceMode==='INTERFACEMODE_SPY_CHOOSE_MISSION')){
    const stats=[];
    if(Number(mission.Turns)>0)stats.push({label:'turns',value:Number(mission.Turns)});
    if(Number(mission.BaseProbability)>0){
     const weights=[0,0,1,3,6,10,15,21,25,27,27,25,21,15,10,6,3,1];
     const probability=Math.round(weights.slice(Number(mission.BaseProbability)-1).reduce((a,b)=>a+b,0)/216*100);
     stats.push({label:'baseProbability',value:probability+'%'});
    }
    add('LOC_UI_PEDIA_ESPIONAGE_MISSIONS',{title:'',icons:[{icon:str(mission.Icon),label:str(mission.Description)}],stats,keys:keys([mission.TargetDistrict])});
   }
  }
  if(layout==='Religion')link('LOC_UI_PEDIA_FOLLOWERS','',c.matching('FavoredReligions','ReligionType',id).flatMap(r=>[r.CivilizationType,r.LeaderType]));
  if(layout==='Belief'){
   const modifiers=new Set(c.matching('BeliefModifiers','BeliefType',id).map(r=>str(r.ModifierID)));
   const args=c.rows('ModifierArguments').filter(r=>modifiers.has(str(r.ModifierId)));
   link(TRAITS,'LOC_UI_PEDIA_SPECIAL_INFRASTRUCTURE',args.filter(r=>['BuildingType','ImprovementType'].includes(str(r.Name))).map(r=>r.Value));
   link(TRAITS,'LOC_UI_PEDIA_SPECIAL_UNITS',args.filter(r=>r.Name==='UnitType').map(r=>r.Value));
  }
  if(['Building','Unit'].includes(layout)&&entity?.PurchaseYield&&Number(entity.Cost)>0){
   const y=c.one('Yields','YieldType',entity.PurchaseYield);
   const other=Number(c.one('GlobalParameters','Name','GOLD_EQUIVALENT_OTHER_YIELDS')?.Value??2);
   const gold=Number(c.one('GlobalParameters','Name','GOLD_PURCHASE_MULTIPLIER')?.Value??2);
   if(y)add(REQ,{title:'LOC_UI_PEDIA_PURCHASE_COST',stats:[{label:str(y.Name),value:Number(entity.Cost)*other*(entity.PurchaseYield==='YIELD_GOLD'?gold:1),icon:str(y.IconString)}]});
  }
  if(layout==='GreatPerson'){
   const works=c.matching('GreatWorks','GreatPersonIndividualType',id);
   if(works.length)entry.chapters.unshift({title:'LOC_UI_PEDIA_GREAT_WORKS',paragraphs:works.map(r=>str(r.Name))});
   const modifiers=new Set(c.matching('GreatPersonIndividualActionModifiers','GreatPersonIndividualType',id).map(r=>str(r.ModifierId)));
   link(USE,'LOC_UI_PEDIA_CREATES',c.rows('ModifierArguments').filter(r=>modifiers.has(str(r.ModifierId))&&r.Name==='ResourceType').map(r=>r.Value));
  }
  if(layout==='Belief'&&entity?.BeliefClassType){const cls=c.one('BeliefClasses','BeliefClassType',entity.BeliefClassType);if(cls)paragraph(TRAITS,'LOC_UI_PEDIA_BELIEF_CLASS',[cls.Name]);}
  if(layout==='UnitPromotion'&&entity?.PromotionClass){const cls=c.one('UnitPromotionClasses','PromotionClassType',entity.PromotionClass);if(cls)paragraph(TRAITS,'LOC_UI_PEDIA_PROMOTION_CLASS',[cls.Name]);}
  if(layout==='Resource'&&entity?.Happiness) add(TRAITS,{title:'',stats:[{label:'amenities',value:Number(entity.Happiness),icon:'[ICON_Amenities]'}]});
  if(layout==='Terrain'||layout==='Feature'||layout==='Resource'){
   const field=layout+'Type';
   const yieldRows=c.matching(layout+'_YieldChanges',field,id);
   for(const row of yieldRows){const y=c.one('Yields','YieldType',row.YieldType);if(y&&Number(row.YieldChange))add(TRAITS,{title:'',stats:[{label:str(y.Name),value:'+'+row.YieldChange,icon:str(y.IconString)}]});}
   if(layout==='Terrain')link(TRAITS,'LOC_UI_PEDIA_VALID_RESOURCES',c.matching('Resource_ValidTerrains','TerrainType',id).map(r=>r.ResourceType));
   if(layout==='Feature')link(TRAITS,'LOC_UI_PEDIA_VALID_RESOURCES',c.matching('Resource_ValidFeatures','FeatureType',id).map(r=>r.ResourceType));
  }
  if(layout==='Improvement')link(USE,'LOC_UI_PEDIA_BUILT_BY',c.matching('Improvement_ValidBuildUnits','ImprovementType',id).map(r=>r.UnitType));
  if(layout==='District'){
   link(USE,'LOC_UI_PEDIA_USAGE_UNLOCKS_BUILDINGS',c.matching('Buildings','PrereqDistrict',id).map(r=>r.BuildingType));
   link(USE,'LOC_UI_PEDIA_USAGE_UNLOCKS_UNITS',c.matching('Units','PrereqDistrict',id).map(r=>r.UnitType));
  }
  if(layout==='Route'){
   link(USE,'LOC_UI_PEDIA_BUILT_BY',[...c.matching('Route_ValidBuildUnits','RouteType',id).map(r=>r.UnitType),'UNIT_TRADER']);
   if(entity?.PrereqEra){const era=c.one('Eras','EraType',entity.PrereqEra);if(era)paragraph(REQ,'LOC_ERA_NAME',[era.Name]);}
  }
 }
 // Match source declaration order for each native page family.
 const orders:Record<string,string[]>={Technology:[TRAITS,'LOC_UI_PEDIA_UNLOCKS',REQ,'LOC_UI_PEDIA_PROGRESSION'],Civic:[TRAITS,'LOC_UI_PEDIA_UNLOCKS',REQ,'LOC_UI_PEDIA_PROGRESSION'],Project:['LOC_UI_PEDIA_UNLOCKS',TRAITS,REQ]};
 const order=orders[layout]??[TRAITS,'LOC_UI_PEDIA_CITY_STATE_TYPE',REQ,USE,PREF,GEO];
 boxes.sort((a,b)=>{const ai=order.indexOf(a.title),bi=order.indexOf(b.title);return (ai<0?99:ai)-(bi<0?99:bi);});
 // Native unit traits show identity/replacement links before upgrade links and numbers.
 if(layout==='Unit'){
  const headers=['LOC_UI_PEDIA_UNIQUE_TO','LOC_UI_PEDIA_REPLACES','LOC_UI_PEDIA_REPLACED_BY','LOC_UI_PEDIA_UPGRADES_TO','LOC_UI_PEDIA_UPGRADE_FROM','LOC_UI_PEDIA_MADE_OBSOLETE_BY'];
  const traits=boxes.find(b=>b.title===TRAITS);
  traits?.sections.sort((a,b)=>{const ai=headers.indexOf(a.title),bi=headers.indexOf(b.title);return (ai<0?99:ai)-(bi<0?99:bi);});
 }
 entry.nativeSidebar=boxes.filter(b=>b.sections.length);
 if(!entry.quotes.length)delete entry.quotes;
}
