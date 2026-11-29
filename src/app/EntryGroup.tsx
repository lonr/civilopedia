import { createEffect, createMemo, createSignal, untrack, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { plain, type Image } from './model';
import { GameImage } from './RichText';

export interface EntryRow {
  path: string;
  name: string;
  portrait?: Image;
  section?: string;
}

export function EntryLabel(props: { name: string; portrait?: Image; section?: string }) {
  return <span class="entry-label">
    <Show keyed when={props.portrait}>{portrait => <GameImage image={portrait} class="breadcrumb-icon" />}</Show>
    <span class="entry-label-text">{props.name}<Show when={props.section}>{section => <small>{plain(section())}</small>}</Show></span>
  </span>;
}

export default function EntryGroup(props: { label: string; reveal: boolean; savedOpen?: boolean; children: JSX.Element }) {
  const reveal = createMemo(() => props.reveal);
  const [open, setOpen] = createSignal(untrack(() => props.savedOpen ?? reveal()));
  // Reveal search results or the selected entry without closing any other group.
  createEffect(reveal, shouldOpen => { if (shouldOpen) setOpen(true); }, { defer: true });
  return <details class="entry-group" data-entry-group={props.label} open={open()} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{props.label}</summary>
    {props.children}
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
  const EntryList = (row: { group: string }) => <ul><For each={props.items(row.group)}>{item => <li>
    <a href={props.itemLink(item.path)} aria-current={item.path === props.currentPath ? 'page' : undefined}>
      <EntryLabel name={item.name} portrait={item.portrait} section={props.showSection ? item.section : undefined} />
    </a>
  </li>}</For></ul>;
  return <For each={props.groups}>{group => <Show when={!!group && props.groups.length > 1} fallback={<EntryList group={group} />}>
    <EntryGroup label={plain(group)} savedOpen={props.savedOpen?.(group)} reveal={props.reveal(group)}><EntryList group={group} /></EntryGroup>
  </Show>}</For>;
}
