import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {readJSON,type loadProfiles} from '../src/lib/profiles.ts';

export function validateProfile({ruleset,directory,content}:ReturnType<typeof loadProfiles>[number]){
 if(directory==='data')return;
 const manifest=readJSON<{schemaVersion:number;ruleset:string;articleCount:number;locales:string[];files:Record<string,string>}>(join(directory,'manifest.json'));
 const locales=content.locales.map(locale=>locale.id);
 if(manifest.schemaVersion!==1||manifest.ruleset!==ruleset||manifest.articleCount!==content.entries.length||JSON.stringify(manifest.locales)!==JSON.stringify(locales))
  throw new Error(`Invalid profile manifest for ${ruleset}`);
 for(const file of ['content.json','ui-art.json','native-fact-expressions.json',...locales.map(locale=>`translations/${locale}.json`)]){
  if(!manifest.files[file])throw new Error(`Missing checksum for ${ruleset}/${file}`);
 }
 for(const [file,expected] of Object.entries(manifest.files)){
  if(!/^(?:(?:translations|artwork)\/)?[\w.-]+\.(?:json|webp)$/u.test(file))throw new Error(`Unexpected profile file: ${file}`);
  if(createHash('sha256').update(readFileSync(join(directory,file))).digest('hex')!==expected)throw new Error(`Checksum mismatch for ${ruleset}/${file}`);
 }
}
