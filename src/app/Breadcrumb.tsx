import { createEffect, createMemo, createSignal, createUniqueId, onSettled, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { articlePath, href, plain, type Catalog, type Route } from './model';
import { GameImage } from './RichText';

function SearchPanel(props: { label: string; children: JSX.Element }) {
  let panel!: HTMLElement;
  onSettled(() => {
    const viewport = window.visualViewport;
    const viewportTop = viewport?.offsetTop ?? 0;
    const top = Math.max(viewportTop, panel.getBoundingClientRect().top);
    const available = viewportTop + (viewport?.height ?? innerHeight) - top;
    panel.style.setProperty('--search-available-height', `${available}px`);
  });
  return <section ref={panel} id="breadcrumb-search-panel" class="breadcrumb-search-panel" aria-label={props.label}>{props.children}</section>;
}

export default function Breadcrumb(props: {
  route: Route;
  catalog: Catalog | null;
  chapterLabel: string;
  title: string;
  labels: { chapter: string; entry: string; search: string };
  searchOpen: boolean;
  onSearch: () => void;
  searchInput: () => JSX.Element;
  searchResults: () => JSX.Element;
}) {
  const chaptersId = createUniqueId(), entriesId = createUniqueId();
  const [chaptersOpen, setChaptersOpen] = createSignal(false), [entriesOpen, setEntriesOpen] = createSignal(false);
  const section = createMemo(() => props.catalog?.sections.find(row => row.id === props.route.section));
  const groups = createMemo(() => {
    const grouped = new Map<string, NonNullable<ReturnType<typeof section>>['items']>();
    for (const item of section()?.items ?? []) {
      const rows = grouped.get(item.group);
      if (rows) rows.push(item);
      else grouped.set(item.group, [item]);
    }
    return [...grouped];
  });
  let chapterButton!: HTMLButtonElement, entryButton!: HTMLButtonElement;
  let chapterPanel!: HTMLDivElement, entryPanel!: HTMLDivElement;
  const itemLink = (path: string) => { const [section, id] = path.split('/'); return href({ ...props.route, section, id }); };
  function close(panel: HTMLElement) {
    if (panel.matches(':is(:popover-open, .\\:popover-open)')) panel.hidePopover();
  }
  createEffect(() => props.route, () => { close(chapterPanel); close(entryPanel); });

  function position(panel: HTMLDivElement, open: boolean, trigger: HTMLButtonElement) {
    if (!open || CSS.supports('inset-inline-start: anchor(end)') || !panel.matches(':is(:popover-open, .\\:popover-open)')) return;
    const viewportWidth = document.documentElement.clientWidth;
    const anchor = trigger.getBoundingClientRect();
    const anchorEnd = getComputedStyle(panel).direction === 'rtl' ? viewportWidth - anchor.left : anchor.right;
    const maxStart = viewportWidth - panel.getBoundingClientRect().width - 12;
    panel.style.setProperty('--picker-inline-start', `${Math.max(12, Math.min(anchorEnd + 6, maxStart))}px`);
  }
  onSettled(() => {
    const dismiss = (event: Event) => {
      // Scrolling a picker keeps it open; page scrolling or resizing closes it.
      if (event.target !== document && event.target !== window) return;
      close(chapterPanel); close(entryPanel);
    };
    addEventListener('scroll', dismiss, true); addEventListener('resize', dismiss);
    return () => {
      removeEventListener('scroll', dismiss, true);
      removeEventListener('resize', dismiss);
    };
  });
  function search() {
    close(chapterPanel); close(entryPanel);
    props.onSearch();
  }
  const Chevron = () => <span class="breadcrumb-chevron" aria-hidden="true">{'\u2060'}</span>; // Keep the icon with the preceding text.
  return <div class="breadcrumb-region"><nav class={["breadcrumb", { searching: props.searchOpen }]} aria-label="Breadcrumb">
    <ol>
      <li>
        <button ref={chapterButton} class="breadcrumb-choice breadcrumb-chapter" type="button" disabled={!props.catalog} popovertarget={chaptersId} aria-controls={chaptersId} aria-expanded={chaptersOpen() ? 'true' : 'false'} aria-label={`${props.labels.chapter}: ${plain(section()?.name ?? props.chapterLabel)}`}><span>{plain(section()?.name ?? props.chapterLabel)}</span><Chevron /></button>
        <div ref={chapterPanel} id={chaptersId} class="breadcrumb-picker chapter-picker" popover="auto" onToggle={event => { setChaptersOpen(event.newState === 'open'); const panel = event.currentTarget; onSettled(() => position(panel, event.newState === 'open', chapterButton)); }}>
          <Show when={chaptersOpen()}><div class="breadcrumb-picker-scroll">
            <h2>{props.labels.chapter}</h2>
            <ul><For each={props.catalog?.sections ?? []}>{chapter => <li><a href={chapter.items[0] ? itemLink(chapter.items[0].path) : href({ ...props.route, section: chapter.id, id: '' })} aria-current={chapter.id === props.route.section ? 'location' : undefined}><Show when={chapter.icon}><GameImage image={chapter.icon!} class="breadcrumb-icon chapter-native-icon" /></Show><span>{plain(chapter.name)}</span></a></li>}</For></ul>
          </div></Show>
        </div>
      </li>
      <Show when={props.route.id}>
        <li>
          <button ref={entryButton} class="breadcrumb-choice breadcrumb-entry" type="button" disabled={!section()} popovertarget={entriesId} aria-controls={entriesId} aria-expanded={entriesOpen() ? 'true' : 'false'} aria-label={`${props.labels.entry}: ${plain(props.title)}`} aria-current="page"><span>{plain(props.title)}</span><Chevron /></button>
        </li>
      </Show>
    </ol>
    <div ref={entryPanel} id={entriesId} class="breadcrumb-picker entry-picker" popover="auto" onToggle={event => { setEntriesOpen(event.newState === 'open'); const panel = event.currentTarget; onSettled(() => position(panel, event.newState === 'open', entryButton)); }}>
      <Show when={entriesOpen()}><div class="breadcrumb-picker-scroll">
        <h2>{plain(section()?.name ?? props.chapterLabel)}</h2>
        <For each={groups()}>{([group, items]) => <section><Show when={group}><h3>{plain(group)}</h3></Show><ul><For each={items}>{item => <li><a href={itemLink(item.path)} aria-current={item.path === articlePath(props.route) ? 'page' : undefined}>{item.name}</a></li>}</For></ul></section>}</For>
      </div></Show>
    </div>
    <button class="breadcrumb-search" type="button" disabled={!props.catalog} aria-label={props.labels.search} aria-expanded={props.searchOpen ? 'true' : 'false'} onClick={search}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg></button>
    <Show when={props.searchOpen}>{props.searchInput()}</Show>
  </nav>
  <Show when={props.searchOpen}><SearchPanel label={props.labels.search}>{props.searchResults()}</SearchPanel></Show></div>;
}
