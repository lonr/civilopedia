import manifest from '../../data/ui-art.json' with {type:'json'};
export interface Sprite {src:string;cell:number;x:number;y:number;width:number;height:number;}
export const art=manifest as unknown as {icons:Record<string,{small:Sprite;large:Sprite}>;entries:Record<string,string>;chrome:Record<string,string>};
export function entryIcon(key:string):string|undefined{return art.entries[key];}
export function iconSprite(name:string|undefined,large=false):Sprite|undefined{return name?art.icons[name.toUpperCase()]?.[large?'large':'small']:undefined;}

// Inline text uses FontIcons.xml; general stat/entry icons retain their mapping.
export function inlineIconName(name:string):string {
  const normalized=name.toUpperCase();
  const fontName='ICON_FONT_'+normalized.replace(/^ICON_/, '');
  return art.icons[fontName]?fontName:normalized;
}
