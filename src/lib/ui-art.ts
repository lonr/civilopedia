import manifest from '../../data/ui-art.json' with {type:'json'};
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {profileDirectory,readJSON,type Ruleset} from './profiles.ts';
export interface Sprite {src:string;cell:number;x:number;y:number;width:number;height:number;}
export const art=manifest as unknown as {icons:Record<string,{small:Sprite;large:Sprite}>;entries:Record<string,string>;chrome:Record<string,string>};
const byRuleset=new Map<Ruleset,typeof art>();
function getArt(ruleset:Ruleset='standard'){
  if(!byRuleset.has(ruleset)){
    const file=join(profileDirectory,ruleset,'ui-art.json');
    byRuleset.set(ruleset,existsSync(file)?readJSON<typeof art>(file):art);
  }
  return byRuleset.get(ruleset)!;
}
export function entryIcon(key:string,ruleset?:Ruleset):string|undefined{return getArt(ruleset).entries[key];}
export function iconSprite(name:string|undefined,large=false,ruleset?:Ruleset):Sprite|undefined{return name?getArt(ruleset).icons[name.toUpperCase()]?.[large?'large':'small']:undefined;}

// Inline text uses FontIcons.xml; general stat/entry icons retain their mapping.
export function inlineIconName(name:string,ruleset?:Ruleset):string {
  const normalized=name.toUpperCase();
  const fontName='ICON_FONT_'+normalized.replace(/^ICON_/, '');
  return getArt(ruleset).icons[fontName]?fontName:normalized;
}
