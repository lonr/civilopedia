import { createEffect, createMemo, createSignal, createUniqueId, onSettled, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { articleHref, articlePath, href, plain, type Catalog, type Route } from './model';
import { GameImage } from './RichText';
import { EntryGroups } from './EntryGroup';
import { chapterKey, type createChapterState } from './chapter-state';

const tabs = ['chapter', 'entry', 'search'] as const;
type Tab = typeof tabs[number];

function PickerScroll(props: { initialScrollTop?: number; revealCurrent?: boolean; onScrollTop?: (top: number) => void; children: JSX.Element }) {
  let scroller!: HTMLDivElement;
  let point: { x: number; y: number } | undefined;
  let hovered: Element | null = null;

  onSettled(() => {
    if (props.initialScrollTop !== undefined) scroller.scrollTop = props.initialScrollTop;
    else if (props.revealCurrent) {
      const current = scroller.querySelector('a[aria-current]')?.getBoundingClientRect();
      const viewport = scroller.getBoundingClientRect();
      if (current && current.bottom > viewport.bottom) scroller.scrollTop = current.bottom - viewport.bottom;
    }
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
    onPointerLeave={clearPointer} onPointerCancel={clearPointer} onScroll={() => {
      updateHover();
      if (scroller.clientHeight) props.onScrollTop?.(scroller.scrollTop);
    }}>{props.children}</div>;
}

export default function Breadcrumb(props: {
  ready: boolean;
  mobile: boolean;
  route: Route;
  catalog: Catalog | null;
  chapterLink: (chapter: Catalog['sections'][number]) => string;
  chapterState: ReturnType<typeof createChapterState>;
  chapterLabel: string;
  title: string;
  labels: { breadcrumb: string; browse: string; chapter: string; entry: string; search: string; searchTab: string; close: string };
  onMobileDismiss: () => void;
  rememberSearchScroll: (list: HTMLElement) => void;
  mobileStatus: () => JSX.Element;
  mobileArticles: (browseOnly: () => boolean, onSearch: () => void) => JSX.Element;
}) {
  const chaptersId = createUniqueId(), entriesId = createUniqueId();
  const [chaptersOpen, setChaptersOpen] = createSignal(false), [entriesOpen, setEntriesOpen] = createSignal(false);
  const [mobileOpen, setMobileOpen] = createSignal(false);
  const [activeTab, setActiveTab] = createSignal<Tab>('chapter');
  const chapterOnly = () => props.route.game === '5' && articlePath(props.route) === 'home/home';
  const section = createMemo(() => props.catalog?.sections.find(row => row.id === props.route.section));
  const chapterName = () => plain(section()?.name ?? props.chapterLabel);
  const groupedEntries = createMemo(() => {
    const grouped = new Map<string, NonNullable<ReturnType<typeof section>>['items']>();
    for (const item of section()?.items ?? []) {
      const rows = grouped.get(item.group);
      if (rows) rows.push(item);
      else grouped.set(item.group, [item]);
    }
    return grouped;
  });
  const groups = createMemo(() => [...groupedEntries().keys()]);
  let chapterButton!: HTMLButtonElement, entryButton!: HTMLButtonElement, searchButton!: HTMLButtonElement;
  let chapterPanel!: HTMLDivElement, entryPanel!: HTMLDivElement;
  let mobileDialog!: HTMLDialogElement;
  let railFocused = false;
  let openEntryList = '';
  let mobileChapterTop: number | undefined;
  const itemLink = (path: string) => articleHref(props.route, path);
  const tabLabel = (tab: Tab) => tab === 'search' ? props.labels.searchTab : props.labels[tab];
  const tabId = (tab: Tab) => `browse-tab-${tab}`;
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
  function sizeMobileDialog() {
    const viewport = window.visualViewport;
    if (!mobileDialog.open || !viewport) return;
    mobileDialog.style.setProperty('--browse-height', `${viewport.height}px`);
    mobileDialog.style.setProperty('--browse-top', `${viewport.offsetTop}px`);
  }
  function saveMobileTabScroll() {
    const searchResults = mobileDialog.querySelector<HTMLElement>('#mobile-article-results');
    if (searchResults) props.rememberSearchScroll(searchResults);
  }
  function selectTab(tab: Tab, focusSearch = false) {
    if (tab !== activeTab()) saveMobileTabScroll();
    setActiveTab(tab);
    if (focusSearch) onSettled(() => mobileDialog.querySelector<HTMLInputElement>('#mobile-search')?.focus({ preventScroll: true }));
  }
  function openMobile(tab: Tab, opener: HTMLButtonElement) {
    close(chapterPanel); close(entryPanel);
    opener.focus({ preventScroll: true });
    mobileDialog.returnValue = '';
    setMobileOpen(true);
    selectTab(tab);
    mobileDialog.showModal();
    sizeMobileDialog();
    onSettled(() => {
      const target = tab === 'search' ? '#mobile-search' : `#${tabId(tab)}`;
      mobileDialog.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
    });
  }
  function openPicker(event: MouseEvent & { currentTarget: HTMLButtonElement }, tab: 'chapter' | 'entry') {
    if (!props.mobile) return;
    event.preventDefault();
    openMobile(tab, event.currentTarget);
  }
  function moveTab(event: KeyboardEvent, tab: Tab) {
    const index = tabs.indexOf(tab);
    const rtl = getComputedStyle(mobileDialog).direction === 'rtl';
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1)
      : event.key === (rtl ? 'ArrowRight' : 'ArrowLeft') ? tabs[(index + tabs.length - 1) % tabs.length]
      : event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? tabs[(index + 1) % tabs.length] : undefined;
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    mobileDialog.querySelector<HTMLButtonElement>(`#${tabId(next)}`)?.focus();
  }
  createEffect(() => props.mobile, mobile => {
    if (mobile && railFocused && props.ready && props.catalog) {
      onSettled(() => {
        if (chapterOnly()) chapterButton?.focus({ preventScroll: true });
        else openMobile('search', searchButton);
      });
    } else if (!mobile && mobileDialog.open) {
      mobileDialog.close();
      if (activeTab() === 'search') onSettled(() => document.getElementById('search')?.focus({ preventScroll: true }));
    }
  }, { defer: true });
  onSettled(() => {
    const viewport = window.visualViewport;
    const rememberFocus = (event: FocusEvent) => { railFocused = (event.target as Element).closest('.rail') !== null; };
    document.addEventListener('focusin', rememberFocus);
    viewport?.addEventListener('resize', sizeMobileDialog);
    viewport?.addEventListener('scroll', sizeMobileDialog);
    const dismiss = (event: Event) => {
      // Scrolling a picker keeps it open; page scrolling or resizing closes it.
      if (event.target !== document && event.target !== window) return;
      close(chapterPanel); close(entryPanel);
    };
    addEventListener('scroll', dismiss, true); addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('focusin', rememberFocus);
      viewport?.removeEventListener('resize', sizeMobileDialog);
      viewport?.removeEventListener('scroll', sizeMobileDialog);
      removeEventListener('scroll', dismiss, true);
      removeEventListener('resize', dismiss);
    };
  });
  const ChapterLinks = () => <ul>
    <For each={props.catalog?.sections ?? []}>{chapter => <li><a href={props.chapterLink(chapter)} data-chapter-switch="" aria-current={chapter.id === props.route.section ? 'location' : undefined}><Show when={chapter.icon}><GameImage image={chapter.icon!} class="breadcrumb-icon chapter-native-icon" /></Show><span>{plain(chapter.name)}</span></a></li>}</For></ul>;
  const EntryLinks = () => <EntryGroups groups={groups()} items={group => groupedEntries().get(group) ?? []} currentPath={articlePath(props.route)} itemLink={itemLink} reveal={() => true} />;
  const Chevron = (chevronProps: { static?: boolean }) => <span class={chevronProps.static ? 'breadcrumb-chevron breadcrumb-chevron-static' : 'breadcrumb-chevron'} aria-hidden="true">{'\u2060'}</span>; // Keep the icon with the preceding text.
  return <><nav class="breadcrumb" aria-label={props.labels.breadcrumb}>
    <ol>
      <li>
        <Show when={props.ready && section()} fallback={
          <Show when={section()} fallback={<span class="breadcrumb-choice">{chapterName()}</span>}>
            <a id="breadcrumb-chapter" class="breadcrumb-choice breadcrumb-chapter" href={href({ ...props.route, id: '' })}><span>{chapterName()}</span><Chevron static /></a>
          </Show>
        }>
          <button ref={chapterButton} id="breadcrumb-chapter" class="breadcrumb-choice breadcrumb-chapter" type="button" popovertarget={props.mobile ? undefined : chaptersId} aria-controls={props.mobile ? 'mobile-navigation' : chaptersId} aria-haspopup={props.mobile ? 'dialog' : undefined} aria-expanded={props.mobile ? undefined : chaptersOpen() ? 'true' : 'false'} onClick={event => openPicker(event, 'chapter')} aria-label={`${props.labels.chapter}: ${chapterName()}`}><span>{chapterName()}</span><Chevron /></button>
        </Show>
        <div ref={chapterPanel} id={chaptersId} class="breadcrumb-picker chapter-picker" popover="auto" hidden={!props.ready}
          onBeforeToggle={event => position(event.currentTarget, event.newState, chapterButton)}
          onToggle={event => setChaptersOpen(event.newState === 'open')}>
          <Show when={chaptersOpen()}><PickerScroll>
            <h2>{props.labels.chapter}</h2>
            <ChapterLinks />
          </PickerScroll></Show>
        </div>
      </li>
      <Show when={props.route.id && !chapterOnly()}>
        <li>
          <Show when={props.ready && section()} fallback={
            <span class="breadcrumb-choice breadcrumb-entry" aria-current="page"><span>{plain(props.title)}</span><Chevron static /></span>
          }>
            <button ref={entryButton} class="breadcrumb-choice breadcrumb-entry" type="button" popovertarget={props.mobile ? undefined : entriesId} aria-controls={props.mobile ? 'mobile-navigation' : entriesId} aria-haspopup={props.mobile ? 'dialog' : undefined} aria-expanded={props.mobile ? undefined : entriesOpen() ? 'true' : 'false'} onClick={event => openPicker(event, 'entry')} aria-label={`${props.labels.entry}: ${plain(props.title)}`} aria-current="page"><span>{plain(props.title)}</span><Chevron /></button>
          </Show>
        </li>
      </Show>
    </ol>
    <div ref={entryPanel} id={entriesId} class="breadcrumb-picker entry-picker" popover="auto" hidden={!props.ready}
      onBeforeToggle={beforeEntryToggle}
      onToggle={event => setEntriesOpen(event.newState === 'open')}>
      <Show when={entriesOpen()}><PickerScroll initialScrollTop={props.chapterState.read(openEntryList).pickerTop}>
        <h2>{plain(section()?.name ?? props.chapterLabel)}</h2>
        <EntryLinks />
      </PickerScroll></Show>
    </div>
    <Show when={props.catalog && !chapterOnly()}>
      <Show when={props.ready} fallback={<span class="breadcrumb-search-slot" aria-hidden="true" />}>
        <button ref={searchButton} class="breadcrumb-search" type="button" aria-label={props.labels.search} aria-haspopup="dialog" aria-controls="mobile-navigation" onClick={() => openMobile('search', searchButton)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg></button>
      </Show>
    </Show>
  </nav>
  <dialog ref={mobileDialog} id="mobile-navigation" class="mobile-navigation" aria-label={props.labels.browse}
    onBeforeToggle={event => { if (event.newState === 'closed') saveMobileTabScroll(); }} onClose={() => {
    if (mobileDialog.open) return;
    setMobileOpen(false);
    if (!mobileDialog.returnValue) props.onMobileDismiss();
  }}>
    <header class="browse-header">
      <div class="browse-tabs" role="tablist" aria-label={props.labels.browse}>
        <For each={tabs}>{tab => <button id={tabId(tab)} role="tab" type="button" aria-selected={activeTab() === tab ? 'true' : 'false'} tabindex={activeTab() === tab ? 0 : -1}
          onClick={event => selectTab(tab, tab === 'search' && event.detail > 0)} onKeyDown={event => moveTab(event, tab)}>{tabLabel(tab)}</button>}</For>
      </div>
      <form method="dialog"><button class="browse-close" type="submit" aria-label={props.labels.close} autofocus><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></form>
    </header>
    <Show when={mobileOpen()}>{props.mobileStatus()}</Show>
    <Show when={mobileOpen()}>
      <Show when={activeTab() !== 'chapter'} fallback={
        <div class="browse-panel" role="tabpanel" aria-labelledby={tabId('chapter')}>
          <div class="mobile-picker"><PickerScroll initialScrollTop={mobileChapterTop} revealCurrent onScrollTop={top => { mobileChapterTop = top; }}><ChapterLinks /></PickerScroll></div>
        </div>
      }>
        <div class="browse-panel" role="tabpanel" aria-labelledby={tabId(activeTab())}>
          {props.mobileArticles(() => activeTab() === 'entry', () => selectTab('search', true))}
        </div>
      </Show>
    </Show>
  </dialog></>;
}
