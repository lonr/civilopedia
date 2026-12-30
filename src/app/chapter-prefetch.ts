import { parseRoute, type Route } from './model.ts';

/** Share a single speculative request across the rail and chapter pickers. */
export function watchChapterIntent(prefetch: (target: Route) => Promise<void>) {
  let pending: HTMLAnchorElement | undefined;
  let timer: number | undefined;
  let loading = false;
  function cancel() {
    clearTimeout(timer);
    pending = undefined;
  }
  function intent(event: PointerEvent | FocusEvent) {
    if ('pointerType' in event && event.pointerType === 'touch') return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-chapter-switch]');
    if (!link || event.relatedTarget instanceof Node && link.contains(event.relatedTarget)) return;
    if (event.type === 'pointerout' || event.type === 'focusout') {
      if (pending === link) cancel();
      return;
    }
    if (loading || pending === link || link.hasAttribute('aria-current')) return;
    cancel();
    pending = link;
    timer = window.setTimeout(async () => {
      pending = undefined;
      const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
      if (!link.isConnected || document.hidden || !navigator.onLine || connection?.saveData) return;
      const target = parseRoute(link.pathname);
      if (!target) return;
      loading = true;
      try { await prefetch(target); }
      catch { /* Navigation retries failed requests and handles errors. */ }
      finally { loading = false; }
    }, 90);
  }
  const events = ['pointerover', 'pointerout', 'focusin', 'focusout'] as const;
  for (const type of events) document.addEventListener(type, intent);
  return () => {
    cancel();
    for (const type of events) document.removeEventListener(type, intent);
  };
}
