import type {Chapter} from './content-types.ts';

/** Source keys are shared by every locale; never classify translated headings. */
export function isPriorityChapter(chapter:Chapter):boolean {
 return chapter.paragraphs.length>0 && (
  chapter.title==='description' ||
  chapter.title==='LOC_UI_PEDIA_UNIQUE_ABILITY' ||
  // City-state abilities can have a named trait but no chapter heading.
  (!chapter.title && Boolean(chapter.bodyTitle?.startsWith('LOC_LEADER_TRAIT_')))
 );
}
