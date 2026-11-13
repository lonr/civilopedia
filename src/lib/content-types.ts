export interface GameLocale { id: string; slug: string; name: string; pluralRule: number; }
export interface Section { id: string; name: string; sort: number; symbol: string; }
export interface Chapter { title: string; paragraphs: string[]; bodyTitle?: string; }
export interface Statistic { label: string; value: string | number; icon?: string; }
export interface RelatedGroup { label: string; keys: string[]; }
export interface SidebarSection { title:string; keys?:string[]; paragraphs?:string[]; stats?:Statistic[]; icons?:Array<{icon:string;label:string;color?:string}>; }
export interface NativeFactIcon {icon:string;tooltip?:string;target?:string;tint?:unknown;}
export interface NativeFact {kind:'separator'|'header'|'label'|'small'|'icon'|'number'|'icons';text?:string;value?:string|number;icon?:NativeFactIcon;icons?:NativeFactIcon[];target?:string;}
export interface NativeFactBox {title:string;items:NativeFact[];}
export interface SidebarBox { title:string; sections:SidebarSection[]; items?:NativeFact[]; }
export interface GameEntry {
  key: string; id: string; section: string; layout: string; name: string;
  group: string | null; prefix: string | null; sort: number;
  chapters: Chapter[]; stats: Statistic[]; related: RelatedGroup[];
  nativeSidebar?: SidebarBox[];
  nativeLayout?: boolean;
  hidePortrait?: boolean;
  quotes?:Array<{text:string}>;
  portrait?: string;
  textArguments?: Record<string, Record<string, string>>;
}
export interface ContentData {
  schemaVersion: 1; ruleset: string; locales: GameLocale[]; sections: Section[];
  groups: Record<string, string>; groupOrder?: Record<string, number>; entries: GameEntry[];
  snapshot: { importedAt: string; gameplayHash: string; localizationHash: string; pageCount: number; translationRows: number; sourceRuleset: string; };
}
export interface TranslationRow { Text: string | null; Gender: string | null; Plurality: string | null; }
export interface TranslationData { locale: GameLocale; entries: Record<string, TranslationRow>; }
