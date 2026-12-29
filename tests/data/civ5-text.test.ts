import assert from 'node:assert/strict';
import requiredLocales from '../../src/lib/required-locales.json' with { type: 'json' };
import { test } from 'node:test';
import { civ5Localizer, type Civ5Expression } from '../../tools/data/civ5/text.ts';
import { readFileSync } from 'node:fs';
import { parseRichText } from '../../src/lib/rich-text.ts';
import type { Artwork } from '../../src/lib/game-data.ts';

const congressProfile = 'data/civ5/profiles/brave-new-world';
const readCongressData = (file: string) => JSON.parse(readFileSync(congressProfile + '/' + file, 'utf8'));
const congressPages = readCongressData('content.json').pages as {
  key: string;
  layout: string;
  chapters: { paragraphs: Civ5Expression[] }[];
  nativeExpressions: Record<string, Exclude<Civ5Expression, string>>;
}[];

test('V World Congress resolutions use the native World Congress portrait', () => {
  const { portraits } = readCongressData('artwork.json') as Artwork;
  const resolutions = congressPages.filter(page => page.layout === 'Resolutions');
  assert.ok(portraits['home/world-congress']);
  assert.equal(resolutions.length, 18);
  for (const page of resolutions) {
    assert.deepEqual(portraits[page.key], portraits['home/world-congress'], page.key);
  }
});

test('V international projects keep all three trophy rewards in one paragraph', () => {
  const english = readCongressData('locales/en-US.json');
  const projects = congressPages.filter(page => page.layout === 'LeagueProjects');
  assert.equal(projects.length, 3);
  for (const locale of requiredLocales['5']) {
    const rows = readCongressData(`locales/${locale}.json`);
    for (const page of projects) {
      const { t, missing, fallback } = civ5Localizer(rows, english, locale, page.nativeExpressions);
      assert.equal(page.chapters.length, 1, page.key);
      assert.equal(page.chapters[0].paragraphs.length, 1, page.key);
      const blocks = parseRichText(t(page.chapters[0].paragraphs[0]), '5');
      assert.equal(blocks.length, 1, page.key);
      const [paragraph] = blocks;
      assert.equal(paragraph.kind, 'paragraph');
      const trophies = paragraph.children.flatMap(node =>
        node.kind === 'icon' && node.name.startsWith('ICON_TROPHY_') ? [node.name] : []);
      assert.deepEqual(trophies, ['ICON_TROPHY_GOLD', 'ICON_TROPHY_SILVER', 'ICON_TROPHY_BRONZE']);
      assert.equal(paragraph.children.filter(node => node.kind === 'break').length, 2);
      assert.equal(missing.size + fallback.size, 0);
    }
  }
});

test('V Bogotá history preserves two paragraph breaks without the redundant XML newline', () => {
  const rows = JSON.parse(readFileSync('data/civ5/profiles/brave-new-world/locales/en-US.json', 'utf8'));
  const { t } = civ5Localizer(rows, {}, 'en-US');
  const blocks = parseRichText(t('TXT_KEY_CIV5_BOGOTA_TEXT'), '5');
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].kind, 'paragraph');
  if (blocks[0].kind === 'paragraph') assert.equal(blocks[0].children.filter(node => node.kind === 'break').length, 2);
  const single = civ5Localizer({ TXT_KEY_SINGLE: { text: 'First\nSecond' } }, {}, 'en-US');
  assert.equal(single.t('TXT_KEY_SINGLE'), 'First\nSecond');
});

test('V nested references, native positional templates and fallback remain observable', () => {
  const english = { TXT_KEY_ROUTE: { text: 'Road' }, TXT_KEY_TEMPLATE: { text: '{TXT_KEY_FAST} {@1_RouteName} {2_Number}' }, TXT_KEY_FAST: { text: 'Faster' } };
  const { t, fallback, missing } = civ5Localizer({ TXT_KEY_FAST: { text: 'Rapide' } }, english, 'fr-FR');
  assert.equal(t({ key: 'TXT_KEY_TEMPLATE', args: ['TXT_KEY_ROUTE', 2] }), 'Rapide Road 2');
  assert.deepEqual([...fallback].sort(), ['TXT_KEY_ROUTE', 'TXT_KEY_TEMPLATE']);
  assert.equal(t('TXT_KEY_ABSENT'), '');
  assert.deepEqual([...missing], ['TXT_KEY_ABSENT']);
});
test('V nested cycles stop and are reported as unavailable text', () => {
  const { t, missing } = civ5Localizer({ TXT_KEY_LOOP: { text: '{TXT_KEY_LOOP}' } }, {}, 'en-US');
  assert.equal(t('TXT_KEY_LOOP'), '');
  assert.deepEqual([...missing], ['TXT_KEY_LOOP']);
});

test('V native indentation and malformed shipped newline controls stay out of visible text', () => {
  const { t } = civ5Localizer({ TXT_KEY_FORMAT: { text: '[TAB]Quote[NEWLINE next paragraph' } }, {}, 'en-US');
  assert.equal(t('TXT_KEY_FORMAT'), '\u2003Quote[NEWLINE] next paragraph');
});

test('V native panel templates retain concatenated keys and positional values', () => {
  const { t, missing, fallback } = civ5Localizer({ TXT_KEY_A: { text: 'Production' }, TXT_KEY_OR: { text: '{1_Production} or {2_Faith}' } }, {}, 'en-US', {
    TXT_KEY_NATIVE_EXPR_0: { key: 'TXT_KEY_OR', args: ['75 [ICON_PRODUCTION]', '100 [ICON_PEACE'] },
  });
  assert.equal(t('{TXT_KEY_A}: {TXT_KEY_NATIVE_EXPR_0}'), 'Production: 75 [ICON_PRODUCTION] or 100 [ICON_PEACE]');
  assert.equal(missing.size + fallback.size, 0);
});


test('V native link wrappers keep their label while structured article links own navigation', () => {
  const { t } = civ5Localizer({}, {}, 'en-US');
  assert.equal(t('Construct a [LINK=IMPROVEMENT_PLANTATION]Plantation[\\LINK]'), 'Construct a Plantation');
  assert.equal(t('[link=IMPROVEMENT_FARM]Farm[\\link] and [LINK:IMPROVEMENT_MINE]Mine[/LINK]'), 'Farm and Mine');
  assert.equal(t('[LINK=IMPROVEMENT_PLANTATION]<b>Plantation</b>[ENDLINK]'), '<b>Plantation</b>');
});

test('V indexed arguments select one-based forms independently of the argument position', () => {
  const { t } = civ5Localizer({
    TXT_KEY_WORD: { text: 'Воины|воинов|воинам|воинов|воинами|воинах' },
    TXT_KEY_FORMAT: { text: '{@2_Name[5]} {1_Num} {@2_Name[6]}' },
  }, {}, 'ru-RU');
  assert.equal(t({ key: 'TXT_KEY_FORMAT', args: [2, 'TXT_KEY_WORD'] }), 'воинами 2 воинах');
  assert.equal(t('TXT_KEY_WORD'), 'Воины');
  assert.throws(() => t({ key: 'TXT_KEY_FORMAT', args: [2, 'one'] }), /Missing Civ V form/);
});

test('V Japanese Astronomy fixes only the known tutorial duplicate for display', () => {
  const key = 'TXT_KEY_ABLTY_OCEAN_EMBARK_STRING';
  const rows = readCongressData('locales/ja-JP.json');
  const { t } = civ5Localizer(rows, {}, 'ja-JP');
  assert.equal(t(key), '乗船したユニットが外海を渡れるようになる。');
  assert.match(rows[key].text, /\{1_Num\}/);
  assert.equal(civ5Localizer({ [key]: { text: '修正' } }, {}, 'ja-JP').t(key), '修正');
});

test('V repairs shipped inline controls without stripping translated labels', () => {
  const { t } = civ5Localizer({}, {}, 'ko-KR');
  assert.equal(t('[link]알렉산더[end link][NEWINE][NEWLIEN][+NEWLINE]'), '알렉산더[NEWLINE][NEWLINE][NEWLINE]');
  assert.equal(t('[ICON_BULLET] [ICON_STRENTH][ICON_STRENGHT][ICON_MOVEMENT][ICON_CULURE][ICON_RSEARCH]'),
    '• [ICON_STRENGTH][ICON_STRENGTH][ICON_MOVES][ICON_CULTURE][ICON_RESEARCH]');
});
