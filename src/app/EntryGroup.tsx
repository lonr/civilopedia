import { createEffect, createMemo, createSignal, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';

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
