/** Escape overflow clipping in the compact strip and scaling on desktop. */
export function initializeChapterTooltips(root:HTMLElement){
 const tooltip=document.createElement('div');
 tooltip.className='chapter-floating-tooltip';
 tooltip.setAttribute('role','tooltip');
 // Chapter links already expose the same localized accessible name.
 tooltip.setAttribute('aria-hidden','true');
 tooltip.hidden=true;
 document.body.append(tooltip);
 const hide=()=>{tooltip.hidden=true;};
 function show(chapter:HTMLElement){
  if(document.documentElement.dataset.chapterLabels!=='false')return;
  tooltip.textContent=chapter.querySelector('.chapter-tooltip')?.textContent??'';
  tooltip.hidden=false;
  const rect=chapter.getBoundingClientRect();
  const width=tooltip.getBoundingClientRect().width;
  tooltip.style.left=`${Math.max(8,Math.min(rect.left+(rect.width-width)/2,window.innerWidth-width-8))}px`;
  tooltip.style.top=`${rect.bottom+6}px`;
 }
 for(const chapter of root.querySelectorAll<HTMLElement>('.chapter-tab')){
  chapter.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')show(chapter);});
  chapter.addEventListener('pointerleave',hide);
  chapter.addEventListener('focus',()=>show(chapter));
  chapter.addEventListener('blur',hide);
  chapter.addEventListener('click',hide);
 }
 document.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
 document.addEventListener('scroll',hide,true);
 root.addEventListener('change',hide);
 window.addEventListener('resize',hide);
 window.addEventListener('storage',hide);
}
