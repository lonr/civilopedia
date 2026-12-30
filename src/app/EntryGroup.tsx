import { createEffect, createMemo, createSignal, onSettled, untrack, For, NoHydration, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { plain, type Image } from './model';
import { GameImage } from './RichText';
import { createPortraitQueue } from './portrait-queue';

export interface EntryRow {
  path: string;
  name: string;
  portrait?: Image;
  section?: string;
}

// Solid uses this return value as the effect cleanup.
type WatchPortrait = (label: HTMLElement, src: string, reveal: () => void) => (() => void) | undefined;

export function EntryLabel(props: { name: string; portrait?: Image; section?: string; expanded?: boolean; watchPortrait?: WatchPortrait }) {
  let label!: HTMLSpanElement;
  // Unwatched portraits (including the current row) appear immediately.
  // Keep them visible when selection moves to another row.
  const [visible, setVisible] = createSignal<boolean>(shown => shown || !props.watchPortrait);
  createEffect(() => props.portrait && props.expanded !== false && !visible() && props.watchPortrait, watch => {
    if (watch) return watch(label, props.portrait!.src, () => setVisible(true));
  });
  const showPortrait = createMemo(() => !!props.portrait && props.expanded !== false && visible());
  const portrait = () => {
    if (showPortrait()) return <GameImage image={props.portrait!} class="breadcrumb-icon" />;
    // A hidden rail can still fetch SVG images before hydration. Keep its artwork
    // available to scriptless readers without activating those URLs on phones.
    if (import.meta.env.SSR && props.portrait) return <NoHydration><noscript><GameImage image={props.portrait} class="breadcrumb-icon" /></noscript></NoHydration>;
  };
  const section = () => {
    if (props.expanded !== false && props.section) return <small>{plain(props.section)}</small>;
  };
  return <span ref={label} class="entry-label" data-portrait={props.portrait ? '' : undefined}>
    {portrait()}
    <span class="entry-label-text">{props.name}{section()}</span>
  </span>;
}

export default function EntryGroup(props: { label: string; reveal: boolean | string; savedOpen?: boolean; children: (open: () => boolean) => JSX.Element }) {
  const reveal = createMemo(() => props.reveal);
  const [open, setOpen] = createSignal(untrack(() => props.savedOpen ?? !!reveal()));
  let details!: HTMLDetailsElement;
  // Adopt native disclosure changes made before hydration.
  onSettled(() => { setOpen(details.open); });
  // A new search term reopens retained groups. Appending rows for the same
  // term leaves the reader's manual disclosures alone.
  createEffect(reveal, shouldOpen => {
    // The native state can lead its queued toggle event.
    if (shouldOpen) details.open = true;
  }, { defer: true });
  return <details ref={details} class="entry-group" data-entry-group={props.label} open={open()} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{props.label}</summary>
    {props.children(open)}
  </details>;
}

export function EntryGroups(props: {
  groups: readonly string[];
  grouped?: boolean;
  items: (group: string) => readonly EntryRow[];
  currentPath: string;
  itemLink: (path: string) => string;
  reveal: (group: string) => boolean | string;
  savedOpen?: (group: string) => boolean | undefined;
  showSection?: boolean;
  portraitLoading?: 'visible' | 'queued';
  navigating?: boolean;
}) {
  // Share one observer per scrolling results pane. Once revealed, a portrait
  // stays mounted while scrolling back and forth through the same results.
  let observer: IntersectionObserver | undefined;
  let queue: ReturnType<typeof createPortraitQueue> | undefined;
  const pending = new WeakMap<Element, () => void>();
  const watchPortrait: WatchPortrait = (label, src, reveal) => {
    if (typeof IntersectionObserver === 'undefined') { reveal(); return; }
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) pending.get(entry.target)?.();
        else queue?.remove(entry.target);
      }
    }, { root: label.closest('.article-list'), rootMargin: '300px 0px' });
    pending.set(label, () => {
      if (props.portraitLoading !== 'queued') { reveal(); return; }
      queue ??= createPortraitQueue(() => !!props.navigating);
      queue.enqueue(label, src, reveal);
    });
    observer.observe(label);
    return () => {
      observer?.unobserve(label);
      pending.delete(label);
      queue?.remove(label);
    };
  };
  createEffect(() => props.navigating, busy => {
    if (!busy) queue?.resume();
  });
  onSettled(() => () => {
    observer?.disconnect();
    queue?.dispose();
  });
  function watchEntry(path: string) {
    if (!props.portraitLoading) return;
    if (props.portraitLoading === 'queued' && path === props.currentPath) return;
    return watchPortrait;
  }
  const EntryList = (row: { group: string; expanded?: boolean }) => <ul><For each={props.items(row.group)}>{item => <li>
    <a href={props.itemLink(item.path)} aria-current={item.path === props.currentPath ? 'page' : undefined}>
      <EntryLabel name={item.name} portrait={item.portrait} section={props.showSection ? item.section : undefined}
        expanded={row.expanded} watchPortrait={watchEntry(item.path)} />
    </a>
  </li>}</For></ul>;
  return <For each={props.groups}>{group => <Show when={!!group && (props.grouped ?? props.groups.length > 1)} fallback={<EntryList group={group} />}>
    <EntryGroup label={plain(group)} savedOpen={props.savedOpen?.(group)} reveal={props.reveal(group)}>{open => <EntryList group={group} expanded={open()} />}</EntryGroup>
  </Show>}</For>;
}
