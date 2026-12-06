import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterOverview, isIntroPath } from '../../src/app/chapter-overview.ts';
import type { Article, Catalog, Image } from '../../src/app/model.ts';

const icon = (name: string): Image => ({ src: `/media/6/${name}.webp`, cell: 22, x: 0, y: 0, width: 22, height: 22 });

function makeArticle(partial: Partial<Article> & Pick<Article, 'path' | 'title'>): Article {
  return {
    identity: partial.path.toUpperCase(),
    section: 'Districts',
    chapters: [],
    facts: [],
    quotes: [],
    icons: {},
    notices: [],
    ...partial,
  };
}

test('isIntroPath identifies native chapter intro ids across games', () => {
  assert.equal(isIntroPath('districts/intro'), true);
  assert.equal(isIntroPath('concepts/getting-started-intro'), true);
  assert.equal(isIntroPath('districts/district-campus'), false);
  assert.equal(isIntroPath('districts/introduction'), false);
});

test('chapterOverview extracts intro paragraphs, trims summaries, keeps used icons and skips history', () => {
  const section: Catalog['sections'][number] = {
    id: 'districts',
    name: 'Districts',
    count: 5,
    items: [
      { path: 'districts/intro', identity: 'DISTRICTS/INTRO', name: 'Introduction', group: '', variants: {} },
      { path: 'districts/campus', identity: 'D/CAMPUS', name: 'Campus', group: '', variants: {} },
      { path: 'districts/neighborhood', identity: 'D/NEIGHBORHOOD', name: 'Neighborhood', group: '', variants: {} },
      { path: 'districts/history-only', identity: 'D/HISTORY', name: 'History Only', group: '', variants: {} },
      { path: 'districts/long', identity: 'D/LONG', name: 'Long Entry', group: '', variants: {} },
    ],
  };

  const articles: Record<string, Article> = {
    'districts/intro': makeArticle({
      path: 'districts/intro',
      title: 'Introduction',
      chapters: [
        { title: '', paragraphs: ['First intro paragraph with [ICON_Science] Science.', 'Second intro paragraph.'] },
        { title: 'History', paragraphs: ['Should not appear in overview intro.'], history: true },
      ],
      icons: { ICON_SCIENCE: icon('science'), ICON_UNUSED: icon('unused') },
    }),
    'districts/campus': makeArticle({
      path: 'districts/campus',
      title: 'Campus',
      chapters: [
        { title: 'Description', paragraphs: ['[ICON_Bullet] A district for [ICON_Science] science.[NEWLINE]Second line ignored.'] },
        { title: 'Historical Context', paragraphs: ['History ignored.'], history: true },
      ],
      icons: { ICON_SCIENCE: icon('science'), ICON_GOLD: icon('gold') },
    }),
    'districts/neighborhood': makeArticle({
      path: 'districts/neighborhood',
      title: 'Neighborhood',
      chapters: [
        { title: 'Description', paragraphs: ['Provides housing based on Appeal:'] },
      ],
    }),
    'districts/history-only': makeArticle({
      path: 'districts/history-only',
      title: 'History Only',
      chapters: [
        { title: 'Historical Context', paragraphs: ['Only history text here.'], history: true },
      ],
    }),
    'districts/long': makeArticle({
      path: 'districts/long',
      title: 'Long Entry',
      chapters: [
        {
          title: 'Description',
          paragraphs: [
            'First sentence is concise and clear. Second sentence adds a moderate amount of detail for readers. Third sentence pushes the total well past the one hundred seventy character summary budget so it is trimmed away.',
          ],
        },
      ],
    }),
  };

  const overview = chapterOverview(section, articles);

  assert.equal(overview.intro?.path, 'districts/intro');
  assert.equal(overview.intro?.title, 'Introduction');
  assert.deepEqual(overview.intro?.paragraphs, [
    'First intro paragraph with [ICON_Science] Science.',
    'Second intro paragraph.',
  ]);
  assert.deepEqual(Object.keys(overview.intro?.icons ?? {}), ['ICON_SCIENCE']);

  assert.equal(overview.summaries['districts/intro'], undefined);
  assert.equal(overview.summaries['districts/campus']?.text, 'A district for [ICON_Science] science.');
  assert.deepEqual(Object.keys(overview.summaries['districts/campus']?.icons ?? {}), ['ICON_SCIENCE']);

  assert.equal(overview.summaries['districts/neighborhood']?.text, 'Provides housing based on Appeal…');
  assert.equal(overview.summaries['districts/neighborhood']?.icons, undefined);
  assert.equal(overview.summaries['districts/history-only'], undefined);
  assert.equal(
    overview.summaries['districts/long']?.text,
    'First sentence is concise and clear. Second sentence adds a moderate amount of detail for readers.',
  );
});

test('chapterOverview preserves CJK punctuation spacing and replaces full-width trailing colons', () => {
  const section: Catalog['sections'][number] = {
    id: 'districts',
    name: '区域',
    count: 2,
    items: [
      { path: 'districts/zh-colon', identity: 'D/ZH1', name: '社区', group: '', variants: {} },
      { path: 'districts/zh-long', identity: 'D/ZH2', name: '长词条', group: '', variants: {} },
    ],
  };

  const articles: Record<string, Article> = {
    'districts/zh-colon': makeArticle({
      path: 'districts/zh-colon',
      title: '社区',
      chapters: [{ title: '', paragraphs: ['根据单元格魅力提供住房：'] }],
    }),
    'districts/zh-long': makeArticle({
      path: 'districts/zh-long',
      title: '长词条',
      chapters: [{
        title: '',
        paragraphs: ['第一句简短说明。' + '第二句很长'.repeat(40) + '。'],
      }],
    }),
  };

  const overview = chapterOverview(section, articles);
  assert.equal(overview.summaries['districts/zh-colon']?.text, '根据单元格魅力提供住房…');
  assert.equal(overview.summaries['districts/zh-long']?.text, '第一句简短说明。');
});
