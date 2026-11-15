import { createEffect, createMemo, createSignal, createUniqueId, onSettled, For, Show } from 'solid-js';
import { articlePath, href, plain, type Catalog, type Route } from './model';
import { GameImage } from './RichText';

export default function Breadcrumb(props: {
  route: Route;
  catalog: Catalog | null;
  chapterLabel: string;
  title: string;
  labels: { chapter: string; entry: string; search: string };
  searchOpen: boolean;
  onSearch: () => void;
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
    for (const property of ['position-area', 'left', 'top', 'margin', 'max-block-size']) panel.style.removeProperty(property);
    if (!open || !panel.matches(':is(:popover-open, .\\:popover-open)')) return;
    const bounds = panel.getBoundingClientRect();
    // Prefer CSS anchors; clamp when no native placement fits (or anchors are absent).
    if (CSS.supports('position-area: block-end') && bounds.left >= 12 && bounds.right <= innerWidth - 12 && bounds.top >= 12 && bounds.bottom <= innerHeight - 12) return;
    const anchor = trigger.getBoundingClientRect();
    const below = innerHeight - anchor.bottom - 18, above = anchor.top - 18;
    panel.style.setProperty('position-area', 'none');
    panel.style.margin = '0';
    panel.style.maxBlockSize = `${Math.max(44, Math.min(420, innerHeight * .6, Math.max(below, above)))}px`;
    const box = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(12, Math.min(anchor.left, innerWidth - box.width - 12))}px`;
    panel.style.top = `${Math.max(12, Math.min(below >= box.height ? anchor.bottom + 6 : anchor.top - box.height - 6, innerHeight - box.height - 12))}px`;
  }
  onSettled(() => {
    const dismiss = (event: Event) => {
      // Scrolling a picker keeps it open; page scrolling or resizing closes it.
      if (event.target !== document && event.target !== window) return;
      close(chapterPanel); close(entryPanel);
    };
    addEventListener('scroll', dismiss, true); addEventListener('resize', dismiss);
    return () => { removeEventListener('scroll', dismiss, true); removeEventListener('resize', dismiss); };
  });
  function search() {
    close(chapterPanel); close(entryPanel);
    props.onSearch();
  }
  const Chevron = () => <svg class="breadcrumb-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>;
  return <nav class="breadcrumb" aria-label="Breadcrumb">
    <ol>
      <li>
        <button ref={chapterButton} class="breadcrumb-choice breadcrumb-chapter" type="button" disabled={!props.catalog} popovertarget={chaptersId} aria-controls={chaptersId} aria-expanded={chaptersOpen() ? 'true' : 'false'} aria-label={`${props.labels.chapter}: ${plain(section()?.name ?? props.chapterLabel)}`}><span>{plain(section()?.name ?? props.chapterLabel)}</span></button>
        <div ref={chapterPanel} id={chaptersId} class="breadcrumb-picker chapter-picker" popover="auto" onToggle={event => { setChaptersOpen(event.newState === 'open'); const panel = event.currentTarget; onSettled(() => position(panel, event.newState === 'open', chapterButton)); }}>
          <Show when={chaptersOpen()}><h2>{props.labels.chapter}</h2>
          <ul><For each={props.catalog?.sections ?? []}>{chapter => <li><a href={chapter.items[0] ? itemLink(chapter.items[0].path) : href({ ...props.route, section: chapter.id, id: '' })} aria-current={chapter.id === props.route.section ? 'location' : undefined}><Show when={chapter.icon}><GameImage image={chapter.icon!} class="breadcrumb-icon chapter-native-icon" /></Show><span>{plain(chapter.name)}</span></a></li>}</For></ul></Show>
        </div>
      </li>
      <Show when={props.route.id}>
        <li>
          <button ref={entryButton} class="breadcrumb-choice breadcrumb-entry" type="button" disabled={!section()} popovertarget={entriesId} aria-controls={entriesId} aria-expanded={entriesOpen() ? 'true' : 'false'} aria-label={`${props.labels.entry}: ${plain(props.title)}`} aria-current="page"><span>{plain(props.title)}</span><Chevron /></button>
        </li>
      </Show>
    </ol>
    <div ref={entryPanel} id={entriesId} class="breadcrumb-picker entry-picker" popover="auto" onToggle={event => { setEntriesOpen(event.newState === 'open'); const panel = event.currentTarget; onSettled(() => position(panel, event.newState === 'open', entryButton)); }}>
      <Show when={entriesOpen()}><h2>{plain(section()?.name ?? props.chapterLabel)}</h2>
      <For each={groups()}>{([group, items]) => <section><Show when={group}><h3>{plain(group)}</h3></Show><ul><For each={items}>{item => <li><a href={itemLink(item.path)} aria-current={item.path === articlePath(props.route) ? 'page' : undefined}>{item.name}</a></li>}</For></ul></section>}</For></Show>
    </div>
    <button class="breadcrumb-search" type="button" aria-label={props.labels.search} aria-controls="breadcrumb-search-panel" aria-expanded={props.searchOpen ? 'true' : 'false'} onClick={search}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg></button>
  </nav>;
}
