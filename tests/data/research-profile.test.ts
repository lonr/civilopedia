import assert from 'node:assert/strict';
import {makeLocalizer} from '../../src/lib/civ-format.ts';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {auditResearchFacts} from '../../tools/data/civ6/research-facts.ts';
import type {GameEntry} from '../../src/lib/content-types.ts';

test('random prerequisites are hidden without suppressing real relationship errors',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec(`CREATE TABLE TechnologyPrereqs(Technology TEXT,PrereqTech TEXT);
   CREATE TABLE CivicPrereqs(Civic TEXT,PrereqCivic TEXT);
   CREATE TABLE Civics_XP2(CivicType TEXT,RandomPrereqs BOOLEAN);
   INSERT INTO CivicPrereqs VALUES ('CIVIC_FUTURE','CIVIC_PREVIOUS');
   INSERT INTO Civics_XP2 VALUES ('CIVIC_FUTURE',1);`);
  const entry:GameEntry={key:'CIVICS/CIVIC_FUTURE',id:'CIVIC_FUTURE',section:'CIVICS',layout:'Civic',name:'LOC_FUTURE',group:null,prefix:null,sort:0,chapters:[],stats:[],related:[],nativeSidebar:[]};
  const hidden=auditResearchFacts(db,[entry]);
  assert.deepEqual(hidden.mismatches,[]);
  assert.equal(hidden.pages[0]?.prerequisitesHidden,'RandomPrereqs');
  db.exec('UPDATE Civics_XP2 SET RandomPrereqs=0');
  assert.deepEqual(auditResearchFacts(db,[entry]).mismatches[0]?.errors,['prerequisites','prerequisite heading']);
 }finally{db.close();}
});

test('expansion imports cannot implicitly replace production data',()=>{
 const result=spawnSync(process.execPath,['tools/data/civ6/capture.ts','--cache','unused','--assets','unused','--ruleset','gathering-storm'],{encoding:'utf8'});
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/requires --experimental, --snapshot and a new --output directory/);
});

test('expansion governor group labels pass the localized title to the group template', () => {
 const t=makeLocalizer({
  LOC_GROUP:{Text:'{1_GovernorShortTitle} 头衔',Gender:null,Plurality:null},
  LOC_SHORT_TITLE:{Text:'测量师',Gender:null,Plurality:null},
 });
 assert.equal(t('{LOC_GROUP << {LOC_SHORT_TITLE}}'),'测量师 头衔');
});
