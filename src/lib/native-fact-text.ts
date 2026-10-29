import {entryText,makeLocalizer} from './civ-format.ts';
import type {TranslationRow} from './content-types.ts';
export interface NativeExpression {source:string;args:Array<string|number|{Name:string;Value:string|number}>}
export interface NativeFactExpression {text:string;expressions:NativeExpression[]}
/** Resolve captured Locale.Lookup calls without losing nested/concatenated text. */
export function nativeFactText(expression:NativeFactExpression,rows:Record<string,TranslationRow>,fallback:Record<string,TranslationRow>,locale:string):string {
 const t=makeLocalizer(rows,fallback,locale);
 const values:string[]=[];
 const expand=(text:string):string=>text.replace(/@@NATIVE_(\d+)@@/gu,(_,id:string)=>values[Number(id)-1]??'');
 for(const item of expression.expressions){
  const source=expand(item.source);
  const args=item.args.map(a=>typeof a==='object'?{...a,Value:typeof a.Value==='string'?expand(a.Value):a.Value}:typeof a==='string'?expand(a):a);
  const positional=args.map(a=>typeof a==='object'?a.Value:a);
  const named=Object.fromEntries(args.filter((a):a is {Name:string;Value:string|number}=>typeof a==='object').map(a=>[a.Name,String(a.Value)]));
  values.push(entryText(value=>value===source?t(source,positional):t(value),{textArguments:{[source]:named}},source,locale));
 }
 return expand(expression.text);
}
