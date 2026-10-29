import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {art,iconSprite,inlineIconName} from '../src/lib/ui-art.ts';

test('inline Citizen, Amenities, and Housing use native font cells despite stat-name collisions',()=>{
 for (const [name,index] of [['Housing',0],['Amenities',1],['Citizen',2]] as const) {
  const sprite=iconSprite(inlineIconName(`ICON_${name}`));
  assert.ok(sprite);
  assert.match(sprite.src,/\/FontIcons-/);
  assert.deepEqual([sprite.cell,sprite.x,sprite.y],[22,index*22,0]);
  assert.notEqual(sprite.src,iconSprite(`ICON_${name}`)?.src);
 }
});

test('inline resolver retains general icons when no font mapping exists',()=>{
 assert.equal(inlineIconName('ICON_UNIT_WARRIOR'),'ICON_UNIT_WARRIOR');
 assert.equal(inlineIconName('ICON_UNKNOWN_TOKEN'),'ICON_UNKNOWN_TOKEN');
});

test('small Catholicism icon uses the native white atlas glyph, retaining the large outline variant',()=>{
 const small=iconSprite('ICON_RELIGION_CATHOLICISM')!;
 const large=iconSprite('ICON_RELIGION_CATHOLICISM',true)!;
 assert.match(small.src,/\/Religions50-/);
 assert.deepEqual([small.cell,small.x,small.y],[50,100,0]);
 assert.match(large.src,/\/Religion_Catholicism-/);
 assert.equal(large.cell,270);
});


test('sidebar France symbol uses the highest available civilization resolution',()=>{
 const sprite=iconSprite('ICON_CIVILIZATION_FRANCE')!;
 assert.ok(sprite.cell>=256);
 assert.equal(sprite.cell,iconSprite('ICON_CIVILIZATION_FRANCE',true)!.cell);
});

test('published artwork is content-hashed WebP and every sprite fits its geometry',()=>{
 const geometry=new Map<string,[number,number]>();
 for(const path of new Set([...Object.values(art.icons).flatMap(variants=>Object.values(variants).map(sprite=>sprite.src)),...Object.values(art.chrome)])){
  const webp=readFileSync('public'+path);
  assert.ok(path.endsWith(`-${createHash('sha256').update(webp).digest('hex').slice(0,12)}.webp`),path);
  assert.equal(webp.toString('ascii',0,4),'RIFF',path);
  assert.equal(webp.toString('ascii',8,12),'WEBP',path);
  let offset=12;
  while(offset+8<=webp.length&&!['VP8L','VP8 ','VP8X'].includes(webp.toString('ascii',offset,offset+4))){
   const length=webp.readUInt32LE(offset+4);offset+=8+length+(length%2);
  }
  const chunk=webp.toString('ascii',offset,offset+4);
  assert.ok(['VP8L','VP8 ','VP8X'].includes(chunk),`${path}: expected WebP image header`);
  if(chunk==='VP8X')geometry.set(path,[webp.readUIntLE(offset+12,3)+1,webp.readUIntLE(offset+15,3)+1]);
  else if(chunk==='VP8 ')geometry.set(path,[webp.readUInt16LE(offset+14)&0x3fff,webp.readUInt16LE(offset+16)&0x3fff]);
  else {
   assert.equal(webp[offset+8],0x2f,path);
   const bits=webp.readUInt32LE(offset+9);
   geometry.set(path,[(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1]);
  }
 }
 for(const variants of Object.values(art.icons))for(const sprite of Object.values(variants)){
  const dimensions=geometry.get(sprite.src)!;
  assert.deepEqual([sprite.width,sprite.height],dimensions,sprite.src);
  assert.ok(sprite.cell>0&&sprite.x>=0&&sprite.y>=0,sprite.src);
  assert.ok(sprite.x+sprite.cell<=dimensions[0]&&sprite.y+sprite.cell<=dimensions[1],JSON.stringify(sprite));
 }
});
