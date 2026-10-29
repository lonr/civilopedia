import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocale} from '../src/lib/start-page.ts';
const supported = ['en-US', 'de-DE', 'fr-FR', 'pt-BR', 'zh-Hans-CN', 'zh-Hant-HK'];

test('the current language takes precedence over browser preferences', () => {
 assert.equal(startLocale(supported, 'fr-FR', ['de-DE']), 'fr-FR');
});
test('missing or invalid saved languages use browser preferences in order', () => {
 assert.equal(startLocale(supported, null, ['xx-XX', 'de-DE', 'fr-FR']), 'de-DE');
 assert.equal(startLocale(supported, '/invalid/', ['pt-PT']), 'pt-BR');
 assert.equal(startLocale(supported, null, ['FR-fr']), 'fr-FR');
});
test('Chinese browser regions select the appropriate writing system', () => {
 for (const language of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant']) assert.equal(startLocale(supported, null, [language]), 'zh-Hant-HK');
 for (const language of ['zh-CN', 'zh-SG', 'zh-Hans', 'zh']) assert.equal(startLocale(supported, null, [language]), 'zh-Hans-CN');
});
test('unsupported or absent browser languages fall back to English', () => {
 assert.equal(startLocale(supported, null, ['xx-XX']), 'en-US');
 assert.equal(startLocale(supported, null, []), 'en-US');
});
