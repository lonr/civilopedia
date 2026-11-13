import assert from 'node:assert/strict';
import test from 'node:test';
import {getProfile,legacyEntries,switchUrl} from '../src/lib/content.ts';
import {matchingEntry} from '../src/lib/profiles.ts';

const standard=getProfile()!;
const rise=getProfile('rise-and-fall');
const storm=getProfile('gathering-storm');

test('the baseline Standard route and registry are available in either build',()=>{
 assert.equal(standard.ruleset,'standard');
 const warrior=standard.entries.get('UNITS/UNIT_WARRIOR')!;
 assert.equal(switchUrl(standard.content.locales[0]!,standard,'UNITS',warrior),'/en-US/standard/UNITS/UNIT_WARRIOR/');
});

test('the reviewed presets preserve shared articles, moved entities, and language', {skip:!rise||!storm},()=>{
 const chinese=standard.content.locales.find(locale=>locale.id==='zh_Hans_CN')!;
 const warrior=standard.entries.get('UNITS/UNIT_WARRIOR')!;
 const barbarossa=standard.entries.get('LEADERS/LEADER_BARBAROSSA')!;
 const hulche=storm!.entries.get('UNITS/UNIT_MAYAN_HULCHE')!;
 assert.equal(switchUrl(chinese,rise!,'UNITS',warrior),'/zh-Hans-CN/rise-and-fall/UNITS/UNIT_WARRIOR/');
 assert.equal(switchUrl(chinese,storm!,'LEADERS',barbarossa),'/zh-Hans-CN/gathering-storm/CIVILIZATIONS/LEADER_BARBAROSSA/');
 assert.equal(switchUrl(chinese,standard,'UNITS',hulche),'/zh-Hans-CN/standard/UNITS/');
 assert.equal(switchUrl(chinese,standard,'GOVERNORS'),'/zh-Hans-CN/standard/');
});

test('the clean Standard removes six catalog entries but preserves the legacy routes', {skip:!storm},()=>{
 assert.equal(legacyEntries.length,6);
 const aztec=legacyEntries.find(entry=>entry.key==='CIVILIZATIONS/CIVILIZATION_AZTEC')!;
 const caesar=legacyEntries.find(entry=>entry.key==='LEADERS/LEADER_JULIUS_CAESAR')!;
 assert.equal(matchingEntry(storm!,aztec)?.key,aztec.key);
 assert.equal(matchingEntry(storm!,caesar)?.key,'CIVILIZATIONS/LEADER_JULIUS_CAESAR');
 assert.equal(matchingEntry(standard,aztec),undefined);
});
