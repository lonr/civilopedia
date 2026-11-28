import { createEffect, createMemo, createSignal, createUniqueId, onSettled, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { articlePath, href, plain, type Catalog, type Route } from './model';
import { GameImage } from './RichText';
import { chapterKey, type createChapterState } from './chapter-state';

function SearchPanel(props: { label: string; children: JSX.Element }) {
  let panel!: HTMLElement;
  onSettled(() => {
    const viewport = window.visualViewport;
    let frame = 0;
    function measure() {
      frame = 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const top = Math.max(viewportTop, panel.getBoundingClientRect().top);
      const available = viewportTop + (viewport?.height ?? innerHeight) - top;
      panel.style.setProperty('--search-available-height', `${available}px`);
      return available;
    }
    const resize = () => { if (!frame) frame = requestAnimationFrame(measure); };
    if (measure() < panel.offsetHeight) panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    viewport?.addEventListener('resize', resize);
    addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize', resize);
      removeEventListener('resize', resize);
    };
  });
  return <section ref={panel} id="breadcrumb-search-panel" class="breadcrumb-search-panel" aria-label={props.label}>{props.children}</section>;
}

function PickerScroll(props: { initialScrollTop?: number; children: JSX.Element }) {
  let scroller!: HTMLDivElement;
  let point: { x: number; y: number } | undefined;
  let hovered: Element | null = null;

  onSettled(() => {
    if (props.initialScrollTop) scroller.scrollTop = props.initialScrollTop;
  });

  function updateHover() {
    // Native :hover can still point at the previous row after the list has scrolled.
    const hit = point ? document.elementFromPoint(point.x, point.y)?.closest('a') : null;
    const next = hit && scroller.contains(hit) ? hit : null;
    if (hovered === next) return;
    hovered?.removeAttribute('data-pointer-hover');
    next?.setAttribute('data-pointer-hover', '');
    hovered = next;
  }

  function trackPointer(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    point = { x: event.clientX, y: event.clientY };
    updateHover();
  }

  function clearPointer() {
    point = undefined;
    updateHover();
  }

  return <div ref={scroller} class="breadcrumb-picker-scroll" onPointerEnter={trackPointer} onPointerMove={trackPointer}
    onPointerLeave={clearPointer} onPointerCancel={clearPointer} onScroll={updateHover}>{props.children}</div>;
}

export default function Breadcrumb(props: {
  route: Route;
  catalog: Catalog | null;
  chapterLink: (chapter: Catalog['sections'][number]) => string;
  chapterState: ReturnType<typeof createChapterState>;
  chapterLabel: string;
  title: string;
  labels: { breadcrumb: string; chapter: string; entry: string; search: string };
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
  let openEntryList = '';
  const itemLink = (path: string) => { const [section, id] = path.split('/'); return href({ ...props.route, section, id }); };
  function close(panel: HTMLElement) {
    if (panel.matches(':is(:popover-open, .\\:popover-open)')) panel.hidePopover();
  }
  createEffect(() => props.route, () => { close(chapterPanel); close(entryPanel); });

  function position(panel: HTMLDivElement, state: string, trigger: HTMLButtonElement) {
    if (state !== 'open') return;
    const anchor = trigger.getBoundingClientRect();
    const anchorEnd = getComputedStyle(trigger).direction === 'rtl' ? document.documentElement.clientWidth - anchor.left : anchor.right;
    // Page scroll closes the picker, so the opening position only needs one measurement.
    panel.style.setProperty('--picker-anchor-end', `${anchorEnd}px`);
  }
  function beforeEntryToggle(event: ToggleEvent) {
    if (event.newState === 'open') {
      openEntryList = chapterKey(props.route);
      position(entryPanel, event.newState, entryButton);
    } else {
      const scroller = entryPanel.querySelector('.breadcrumb-picker-scroll');
      if (scroller) props.chapterState.save(openEntryList, { pickerTop: scroller.scrollTop });
    }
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
  return <div class="breadcrumb-region"><nav class={["breadcrumb", { searching: props.searchOpen }]} aria-label={props.labels.breadcrumb}>
    <ol>
      <li>
        <button ref={chapterButton} id="breadcrumb-chapter" class="breadcrumb-choice breadcrumb-chapter" type="button" disabled={!props.catalog} popovertarget={chaptersId} aria-controls={chaptersId} aria-expanded={chaptersOpen() ? 'true' : 'false'} aria-label={`${props.labels.chapter}: ${plain(section()?.name ?? props.chapterLabel)}`}><span>{plain(section()?.name ?? props.chapterLabel)}</span><Chevron /></button>
        <div ref={chapterPanel} id={chaptersId} class="breadcrumb-picker chapter-picker" popover="auto"
          onBeforeToggle={event => position(event.currentTarget, event.newState, chapterButton)}
          onToggle={event => setChaptersOpen(event.newState === 'open')}>
          <Show when={chaptersOpen()}><PickerScroll>
            <h2>{props.labels.chapter}</h2>
            <ul><For each={props.catalog?.sections ?? []}>{chapter => <li><a href={props.chapterLink(chapter)} data-chapter-switch="" aria-current={chapter.id === props.route.section ? 'location' : undefined}><Show when={chapter.icon}><GameImage image={chapter.icon!} class="breadcrumb-icon chapter-native-icon" /></Show><span>{plain(chapter.name)}</span></a></li>}</For></ul>
          </PickerScroll></Show>
        </div>
      </li>
      <Show when={props.route.id}>
        <li>
          <button ref={entryButton} class="breadcrumb-choice breadcrumb-entry" type="button" disabled={!section()} popovertarget={entriesId} aria-controls={entriesId} aria-expanded={entriesOpen() ? 'true' : 'false'} aria-label={`${props.labels.entry}: ${plain(props.title)}`} aria-current="page"><span>{plain(props.title)}</span><Chevron /></button>
        </li>
      </Show>
    </ol>
    <div ref={entryPanel} id={entriesId} class="breadcrumb-picker entry-picker" popover="auto"
      onBeforeToggle={beforeEntryToggle}
      onToggle={event => setEntriesOpen(event.newState === 'open')}>
      <Show when={entriesOpen()}><PickerScroll initialScrollTop={props.chapterState.read(openEntryList).pickerTop}>
        <h2>{plain(section()?.name ?? props.chapterLabel)}</h2>
        <For each={groups()}>{([group, items]) => <section><Show when={group}><h3>{plain(group)}</h3></Show><ul><For each={items}>{item => <li><a href={itemLink(item.path)} aria-current={item.path === articlePath(props.route) ? 'page' : undefined}>{item.name}</a></li>}</For></ul></section>}</For>
      </PickerScroll></Show>
    </div>
    <button class="breadcrumb-search" type="button" disabled={!props.catalog} aria-label={props.labels.search} aria-expanded={props.searchOpen ? 'true' : 'false'} aria-controls={props.searchOpen ? 'breadcrumb-search-panel' : undefined} onClick={search}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg></button>
    <Show when={props.searchOpen}>{props.searchInput()}</Show>
  </nav>
  <Show when={props.searchOpen}><SearchPanel label={props.labels.search}>{props.searchResults()}</SearchPanel></Show></div>;
}
