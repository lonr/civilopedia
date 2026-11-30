import { createEffect, createMemo, createSignal, onSettled, untrack, For, NoHydration, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { plain, type Image } from './model';
import { GameImage } from './RichText';

export interface EntryRow {
  path: string;
  name: string;
  portrait?: Image;
  section?: string;
}

export function EntryLabel(props: { name: string; portrait?: Image; section?: string; expanded?: boolean }) {
  const portrait = () => {
    const image = props.portrait;
    if (!image) return;
    if (props.expanded !== false) return <GameImage image={image} class="breadcrumb-icon" />;
    // Static pages reveal the same artwork through native details with scripting disabled.
    if (import.meta.env.SSR) return <NoHydration><noscript><GameImage image={image} class="breadcrumb-icon" /></noscript></NoHydration>;
  };
  const section = () => {
    if (props.expanded !== false && props.section) return <small>{plain(props.section)}</small>;
  };
  return <span class="entry-label" data-portrait={props.portrait ? '' : undefined}>
    {portrait()}
    <span class="entry-label-text">{props.name}{section()}</span>
  </span>;
}

export default function EntryGroup(props: { label: string; reveal: boolean; savedOpen?: boolean; children: (open: () => boolean) => JSX.Element }) {
  const reveal = createMemo(() => props.reveal);
  const [open, setOpen] = createSignal(untrack(() => props.savedOpen ?? reveal()));
  let details!: HTMLDetailsElement;
  // Adopt native disclosure changes made before hydration.
  onSettled(() => { setOpen(details.open); });
  // Reveal search results or the selected entry without closing any other group.
  createEffect(reveal, shouldOpen => { if (shouldOpen) setOpen(true); }, { defer: true });
  return <details ref={details} class="entry-group" data-entry-group={props.label} open={open()} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{props.label}</summary>
    {props.children(open)}
  </details>;
}

export function EntryGroups(props: {
  groups: readonly string[];
  items: (group: string) => readonly EntryRow[];
  currentPath: string;
  itemLink: (path: string) => string;
  reveal: (group: string) => boolean;
  savedOpen?: (group: string) => boolean | undefined;
  showSection?: boolean;
}) {
  const EntryList = (row: { group: string; expanded?: boolean }) => <ul><For each={props.items(row.group)}>{item => <li>
    <a href={props.itemLink(item.path)} aria-current={item.path === props.currentPath ? 'page' : undefined}>
      <EntryLabel name={item.name} portrait={item.portrait} section={props.showSection ? item.section : undefined} expanded={row.expanded} />
    </a>
  </li>}</For></ul>;
  return <For each={props.groups}>{group => <Show when={!!group && props.groups.length > 1} fallback={<EntryList group={group} />}>
    <EntryGroup label={plain(group)} savedOpen={props.savedOpen?.(group)} reveal={props.reveal(group)}>{open => <EntryList group={group} expanded={open()} />}</EntryGroup>
  </Show>}</For>;
}
