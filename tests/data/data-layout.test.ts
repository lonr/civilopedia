import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadGameData, gameProfiles } from '../../src/lib/game-data.ts';
import requiredLocales from '../../src/lib/required-locales.json' with { type: 'json' };

function fixture(root: string, game: '5' | '6' | '7', locales = requiredLocales[game].toReversed()) {
  const directory = join(root, 'civ' + game);
  mkdirSync(directory, { recursive: true });
  const files: {path:string;bytes:number;sha256:string}[] = [];
  for (const id of gameProfiles[game]) for (const name of ['content.json','artwork.json','provenance.json',...(game==='6'?['expressions.json']:[]),...locales.map(locale=>`locales/${locale}.json`)]) {
    const path=`profiles/${id}/${name}`;
    const bytes=Buffer.from(name==='artwork.json'?JSON.stringify({chapters:{},icons:{},portraits:{}}):'{}');
    mkdirSync(join(directory,path,'..'),{recursive:true});writeFileSync(join(directory,path),bytes);
    files.push({path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  const manifest={schemaVersion:2,game,imageEncoding:{format:'webp',mode:'lossy',quality:85,qualityOverrides:{},sources:{}},profiles:gameProfiles[game].map(id=>({id,name:id,articles:1,status:'verified',locales:locales.map(id=>({id,name:id}))})),files};
  writeFileSync(join(directory,'manifest.json'),JSON.stringify(manifest));
  return {directory,manifest};
}

test('every game uses the same complete-profile contract and fails when inputs are absent', () => {
  const root=mkdtempSync(join(tmpdir(),'civilopedia-contract-'));
  try {
    for (const game of ['5','6','7'] as const) {
      assert.throws(()=>loadGameData(game,root),/Missing Civilization/);
      const {directory,manifest}=fixture(root,game);
      assert.equal(loadGameData(game,root).manifest.profiles.length,3);
      writeFileSync(join(directory,'manifest.json'),JSON.stringify({...manifest,profiles:manifest.profiles.slice(1)}));
      assert.throws(()=>loadGameData(game,root),/Invalid Civilization/);
      writeFileSync(join(directory,'manifest.json'),JSON.stringify(manifest));
      writeFileSync(join(directory,'profiles',gameProfiles[game][0],'content.json'),'corrupted');
      assert.throws(()=>loadGameData(game,root),/checksum mismatch/);
    }
  } finally {rmSync(root,{recursive:true,force:true});}
});

test('a complete, registered locale set with a same-count substitution is rejected', () => {
  const root = mkdtempSync(join(tmpdir(), 'civilopedia-contract-'));
  try {
    fixture(root, '5', requiredLocales['5'].map(id => id === 'de-DE' ? 'pt-BR' : id));
    assert.throws(() => loadGameData('5', root), /Incomplete locale set/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a registered locale file beyond the required set is rejected', () => {
  const root = mkdtempSync(join(tmpdir(), 'civilopedia-contract-'));
  try {
    const { directory, manifest } = fixture(root, '5');
    const path = 'profiles/base/locales/pt-BR.json';
    const bytes = Buffer.from('{}');
    writeFileSync(join(directory, path), bytes);
    manifest.files.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest));

    assert.throws(() => loadGameData('5', root), /Unexpected locale file: civ5\/profiles\/base\/locales\/pt-BR\.json/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('unlisted files and path traversal fail the shared validator', () => {
  const root=mkdtempSync(join(tmpdir(),'civilopedia-contract-'));
  try {
    const {directory,manifest}=fixture(root,'7');
    writeFileSync(join(directory,'unexpected.json'),'{}');
    assert.throws(()=>loadGameData('7',root),/Unlisted dataset file/);
    rmSync(join(directory,'unexpected.json'));
    manifest.files[0].path='../private.json';
    writeFileSync(join(directory,'manifest.json'),JSON.stringify(manifest));
    assert.throws(()=>loadGameData('7',root),/Invalid dataset file record/);
  } finally {rmSync(root,{recursive:true,force:true});}
});
