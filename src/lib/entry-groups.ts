import type {GameEntry} from './content-types.ts';

export const entryGroupId=(group:string)=>`entry-group-${group}`;
export const entryGroupHash=(group:string)=>`#${encodeURIComponent(entryGroupId(group))}`;

/** Native page-group order is independent of the SortIndex of pages inside it. */
export function orderedEntryGroups(entries:readonly GameEntry[],order:Record<string,number>={},groupName:(group:string)=>string=group=>group,locale='en'){
 const collator=new Intl.Collator(locale);
 const buckets=new Map<string,GameEntry[]>();
 for(const entry of entries){const group=entry.group??'';if(!buckets.has(group))buckets.set(group,[]);buckets.get(group)!.push(entry);}
 return [...buckets].sort(([a],[b])=>{
  if(a===b)return 0;
  if(a==='')return -1;
  if(b==='')return 1;
  return (order[a]??Number.MAX_SAFE_INTEGER)-(order[b]??Number.MAX_SAFE_INTEGER)
   ||collator.compare(groupName(a),groupName(b))||collator.compare(a,b);
 });
}
