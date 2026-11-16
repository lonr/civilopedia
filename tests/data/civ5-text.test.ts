import assert from 'node:assert/strict';
import { test } from 'node:test';
import { civ5Localizer } from '../../tools/data/civ5/text.ts';
import { readFileSync } from 'node:fs';
import { parseRichText } from '../../src/lib/rich-text.ts';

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
