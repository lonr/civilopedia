import { createMemo, For, Show } from 'solid-js';
import { plain, type Catalog, type ChapterOverview as Overview, type Game, type Item } from './model';
import RichText, { GameImage, RichTextBlocks } from './RichText';

type Section = Catalog['sections'][number];

export default function ChapterOverview(props: {
  section: Section;
  overview?: Overview;
  game: Game;
  title: string;
  eyebrow: string;
  count: string;
  itemLink: (path: string) => string;
}) {
  const intro = () => props.overview?.intro;
  // Page updates such as the deferred full catalog must not re-parse unchanged entry text.
  const game = createMemo(() => props.game);
  const groups = createMemo(() => {
    const buckets = new Map<string, Item[]>();
    for (const item of props.section.items) {
      if (item.path === intro()?.path) continue;
      const rows = buckets.get(item.group) ?? [];
      if (!rows.length) buckets.set(item.group, rows);
      rows.push(item);
    }
    return buckets;
  });
  // Group names stay stable when the full catalog arrives, so sections are not remounted.
  const names = createMemo(() => [...groups().keys()]);
  const groupId = (name: string) => 'chapter-group-' + (names().indexOf(name) + 1);
  const indexed = () => names().filter(Boolean).length > 2;
  // Fragment changes would be treated as history navigation, so the index scrolls in place.
  function showGroup(event: MouseEvent, name: string) {
    const heading = document.getElementById(groupId(name) + '-title');
    if (!heading) return;
    event.preventDefault();
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  return <div class="chapter-grid chapter-overview">
    <header class="chapter-hero">
      <Show when={props.section.icon}>{icon => <span class="chapter-hero-emblem"><GameImage image={icon()} class="chapter-hero-icon" /></span>}</Show>
      <div class="chapter-hero-copy">
        <p class="eyebrow">{props.eyebrow}</p>
        <h1 id="article-title" tabindex="-1">{props.title}</h1>
        <p class="chapter-hero-count">{props.count}</p>
      </div>
      <Show when={intro()}>{entry => <div class="chapter-intro">
        <For each={entry().paragraphs}>{paragraph => <RichTextBlocks text={paragraph} game={game()} icons={entry().icons} />}</For>
        <a class="chapter-intro-link" href={props.itemLink(entry().path)}>{plain(entry().title)}<span aria-hidden="true">→</span></a>
      </div>}</Show>
    </header>
    <Show when={indexed()}>
      <nav class="chapter-index" aria-label={props.title}>
        <ul><For each={names().filter(Boolean)}>{name => <li><a href={'#' + groupId(name)} onClick={event => showGroup(event, name)}>{plain(name)}<span class="chapter-index-count">{groups().get(name)?.length}</span></a></li>}</For></ul>
      </nav>
    </Show>
    <For each={names()}>{name => <section class="chapter-group" id={groupId(name)} aria-labelledby={name ? groupId(name) + '-title' : undefined}>
      <Show when={name}><h2 id={groupId(name) + '-title'} tabindex="-1">{plain(name)}<span class="chapter-group-count">{groups().get(name)?.length}</span></h2></Show>
      <ul class="chapter-cards">
        <For each={groups().get(name) ?? []} keyed={item => item.path}>{item => {
          const summary = createMemo(() => props.overview?.summaries[item().path]);
          return <li><a class="chapter-card" href={props.itemLink(item().path)} data-portrait={item().portrait ? '' : undefined}>
            <span class="chapter-card-portrait">
              <Show when={item().portrait ?? props.section.icon}>{image => <GameImage image={image()} class="chapter-card-image" />}</Show>
            </span>
            <span class="chapter-card-text">
              <span class="chapter-card-name">{plain(item().name)}</span>
              <Show when={summary()}>{lead => <span class="chapter-card-summary"><RichText text={lead().text} icons={lead().icons} game={game()} /></span>}</Show>
            </span>
          </a></li>;
        }}</For>
      </ul>
    </section>}</For>
  </div>;
}
