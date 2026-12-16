import assert from 'node:assert/strict';
import test from 'node:test';
import { browserLocale } from '../../src/app/language-preference.ts';

const supported = ['en-US', 'fr-FR', 'pt-BR', 'zh-Hans-CN', 'zh-Hant-HK'];

test('browser language matching follows preference order and matches supported regions', () => {
  assert.equal(browserLocale(['fr-CA', 'en-US'], supported), 'fr-FR');
  assert.equal(browserLocale(['sv-SE', 'pt-PT', 'fr-FR'], supported), 'pt-BR');
  assert.equal(browserLocale(['EN-us'], supported), 'en-US');
});

test('browser language matching distinguishes Chinese scripts and falls back safely', () => {
  assert.equal(browserLocale(['zh-TW'], supported), 'zh-Hant-HK');
  assert.equal(browserLocale(['zh-SG'], supported), 'zh-Hans-CN');
  assert.equal(browserLocale(['zh-Hant', 'fr'], ['en-US', 'zh-Hans-CN', 'fr-FR']), 'fr-FR');
  assert.equal(browserLocale(['invalid_tag', 'sv-SE'], supported), 'en-US');
  assert.equal(browserLocale([], supported), 'en-US');
});
