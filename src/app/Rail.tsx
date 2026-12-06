import { onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';

export default function Rail(props: { children: JSX.Element }) {
  let rail!: HTMLElement;
  onSettled(() => {
    const workspace = rail.parentElement!;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (getComputedStyle(rail).position !== 'sticky') return;
      const inset = parseFloat(getComputedStyle(rail).top);
      // Measure the normal-flow start so growing the rail cannot feed back into its position.
      const top = Math.max(inset, workspace.getBoundingClientRect().top + parseFloat(getComputedStyle(workspace).paddingTop));
      rail.style.setProperty('--rail-top', `${top}px`);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const observer = new ResizeObserver(schedule);
    observer.observe(workspace);
    observer.observe(document.documentElement);
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      removeEventListener('scroll', schedule);
      removeEventListener('resize', schedule);
    };
  });
  return <aside class="rail" ref={rail}>{props.children}</aside>;
}
