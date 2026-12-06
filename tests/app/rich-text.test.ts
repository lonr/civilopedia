import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { articleIconLabel } from '../../src/app/article-icon-label.ts';
import english from '../../data/shared/locales/en-US.json' with { type: 'json' };
import german from '../../data/shared/locales/de-DE.json' with { type: 'json' };
import { parseRichText, type TextBlock } from '../../src/lib/rich-text.ts';

const visible = (blocks: TextBlock[]): string => blocks.map(block => block.kind === 'list' ? block.items.map(visible).join('|') : block.children.map(node => node.kind === 'text' ? node.text : node.kind === 'break' ? '\n' : `[${node.name}]`).join('')).join('');
const listAt = (blocks: TextBlock[], index = 0) => {
  const list = blocks[index]; assert.equal(list.kind, 'list');
  if (list.kind !== 'list') throw new Error('Expected list');
  return list;
};

test('VII Gilgamesh uses three list items without indentation or extra breaks', () => {
  const rows = JSON.parse(readFileSync('data/civ7/profiles/antiquity/locales/en-US.json', 'utf8'));
  const source = Object.values(rows).find((row: any) => row.Text?.includes('All basic Endeavors')) as { Text: string };
  const blocks = parseRichText(source.Text, '7');
  assert.equal(blocks.length, 1);
  const list = listAt(blocks);
  assert.equal(list.items.length, 3);
  for (const item of list.items) {
    assert.equal(item.length, 1);
    assert.doesNotMatch(visible(item), /[\r\n\t]/);
  }
  assert.match(visible(list.items[0]), /War Support/);
  const first = list.items[0][0];
  assert.ok(first.kind === 'paragraph' && first.children.some(node => node.kind === 'text' && node.bold && node.text.includes('War Support')));
});

test('VII supports mixed prose, both closing aliases, nested lists and trailing prose', () => {
  const blocks = parseRichText('Intro[BLIST][LI]First[BLIST][LI]Nested[/BLIST] continued[LI]Second[/LIST]Outro', '7');
  assert.deepEqual(blocks.map(block => block.kind), ['paragraph', 'list', 'paragraph']);
  const list = listAt(blocks, 1);
  assert.equal(list.items.length, 2);
  assert.equal(listAt(list.items[0], 1).items.length, 1);
  assert.equal(visible(blocks), 'IntroFirstNested continued|SecondOutro');
});

test('VI recognizes only bullets at line boundaries, leaving inline bullets intact', () => {
  const blocks = parseRichText('Intro [ICON_Bullet] inline[NEWLINE][ICON_Bullet] One[NEWLINE]• Two[NEWLINE]Outro', '6');
  assert.deepEqual(blocks.map(block => block.kind), ['paragraph', 'list', 'paragraph']);
  assert.equal(listAt(blocks, 1).items.length, 2);
  assert.match(visible([blocks[0]]), /\[ICON_Bullet\] inline/);
  assert.equal(visible([blocks[2]]), 'Outro');
});

test('V preserves explicit line breaks, icons, and bracketed prose without inferring lists', () => {
  const blocks = parseRichText('[COLOR_RED]Warrior[ENDCOLOR][NEWLINE][ICON_Strength] 20[NEWLINE]• prose [king]', '5');
  assert.equal(blocks.length, 1);
  assert.equal(visible(blocks), 'Warrior\n[ICON_Strength] 20\n• prose [king]');
});

test('malformed lists recover, unknown tags and HTML remain plain text', () => {
  assert.equal(visible(parseRichText('[/LIST][LI]One[LI]Two', '7')), 'One|Two');
  assert.equal(visible(parseRichText('[BLIST]Unmarked[LI]Marked[/LIST]', '7')), 'Unmarked|Marked');
  assert.equal(visible(parseRichText('[BLIST][LI]<script>alert(1)</script> [unknown]', '7')), '<script>alert(1)</script> [unknown]');
  assert.equal(visible(parseRichText('[B]outer [B]inner[/B] outer[/B] plain', '7')), 'outer inner outer plain');
});

test('inline contexts preserve list text without emitting block nodes', () => {
  const blocks = parseRichText('[BLIST][LI]One[LI]Two[/LIST]', '7', false);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].kind, 'paragraph');
  assert.match(visible(blocks), /One\n• Two/);
});

test('article icon labels preserve reward tiers and the standalone science unit', () => {
  const trophies = articleIconLabel({ game: '5', profile: 'brave-new-world', locale: 'de-DE', section: 'world-congress', id: 'resolution-world-games' }, german.messages);
  assert.deepEqual(['GOLD', 'SILVER', 'BRONZE'].map(tier => trophies('ICON_TROPHY_' + tier, '')), ['Gold', 'Silber', 'Bronze']);
  assert.equal(trophies('ICON_PRODUCTION', 'contribute '), undefined);

  const science = articleIconLabel({ game: '6', profile: 'gathering-storm', locale: 'en-US', section: 'concepts', id: 'science-2' }, english.messages);
  assert.equal(science('ICON_CITIZEN', ' '), undefined);
  assert.equal(science('ICON_CITIZEN', ' Citizens (0.5 per '), 'citizen');
  assert.equal(science('ICON_CITIZEN', ' Citizens（每位 '), 'citizen');
});

test('Colosseum yield labels respect where the native translation spells out Culture', () => {
  const route = { game: '7' as const, profile: 'antiquity', locale: 'en-US', section: 'wonders', id: 'wonder-colosseum' };
  assert.equal(articleIconLabel(route, english.messages)('ICON:YIELD_CULTURE', '+3 '), 'Culture');
  assert.equal(articleIconLabel({ ...route, locale: 'ja-JP' }, english.messages)('ICON:YIELD_CULTURE', ''), undefined);
  assert.equal(articleIconLabel({ ...route, locale: 'pl-PL' }, english.messages)('ICON:YIELD_CULTURE', ''), undefined);
});
