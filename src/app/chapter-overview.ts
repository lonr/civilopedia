import { plain, type Article, type Catalog, type ChapterOverview, type Image } from './model.ts';

type Section = Catalog['sections'][number];

const SUMMARY_LIMIT = 170;
const INTRO_LIMIT = 900;
const iconToken = /\[(ICON_\w+|icon:\w+)\]/gi;

/** Chapter introductions use a native `intro` page id in every game. */
export const isIntroPath = (path: string) => /(?:^|-)intro$/.test(path.split('/')[1] ?? '');

function usedIcons(text: string, icons: Record<string, Image>) {
  const used: Record<string, Image> = {};
  for (const [, name] of text.matchAll(iconToken)) {
    const token = name.toUpperCase();
    if (icons[token]) used[token] = icons[token];
  }
  return Object.keys(used).length ? used : undefined;
}

/** The first readable line of an entry, kept as game markup so inline icons still render. */
function leadLine(paragraph: string) {
  const lines = paragraph
    .split(/\[(?:NEWLINE|N|BR|BLIST|LIST|\/LIST|\/BLIST|LI|\/LI)\]|\r\n|[\r\n]/i)
    .map(line => line.replace(/^\s*(?:\[ICON_BULLET\]|\[BULLET\]|•)\s*/i, '').trim());
  return lines.find(line => plain(line)) ?? '';
}

function shorten(line: string) {
  if (plain(line).length <= SUMMARY_LIMIT) return line;
  const sentences = line.split(/(?<=[.!?。！？])\s*/u);
  let text = '';
  for (const sentence of sentences) {
    if (text && plain(text + sentence).length > SUMMARY_LIMIT) break;
    text += (text && !/[。！？]$/u.test(text) ? ' ' : '') + sentence;
  }
  // A single long sentence is clamped visually rather than cut mid-markup.
  return text;
}

export function chapterOverview(section: Section, articles: Record<string, Article>): ChapterOverview {
  const overview: ChapterOverview = { summaries: {} };
  for (const item of section.items) {
    const article = articles[item.path];
    if (!article) continue;
    const body = article.chapters.filter(chapter => !chapter.history && chapter.paragraphs.some(paragraph => plain(paragraph)));
    if (isIntroPath(item.path)) {
      if (overview.intro) continue;
      const paragraphs: string[] = [];
      let length = 0;
      for (const paragraph of body.flatMap(chapter => chapter.paragraphs)) {
        const size = plain(paragraph).length;
        if (!size) continue;
        if (paragraphs.length && length + size > INTRO_LIMIT) break;
        paragraphs.push(paragraph);
        length += size;
      }
      if (paragraphs.length) overview.intro = { path: item.path, title: article.title, paragraphs, icons: usedIcons(paragraphs.join(' '), article.icons) ?? {} };
      continue;
    }
    const first = body[0]?.paragraphs.find(paragraph => plain(paragraph));
    if (!first) continue;
    // A lead that introduces a list reads as an unfinished sentence on its own.
    const text = shorten(leadLine(first)).replace(/\s*[:：]\s*$/u, '…');
    if (!plain(text)) continue;
    const icons = usedIcons(text, article.icons);
    overview.summaries[item.path] = icons ? { text, icons } : { text };
  }
  return overview;
}
