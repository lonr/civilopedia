#!/usr/bin/env python3
"""Publish selected extracted game artwork and authoritative icon atlas mappings."""
import argparse
import hashlib
import json
import re
import sqlite3
import struct
import zlib
import xml.etree.ElementTree as ET
from pathlib import Path
from extract_blp import png_bytes
from webp import encode_webp

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--assets',type=Path,required=True)
parser.add_argument('--cache',type=Path,required=True)
parser.add_argument('--extracted',type=Path,default=Path('artifacts/blp'))
args=parser.parse_args()
content=json.loads(Path('data/content.json').read_text())
definitions,atlases={},{}
# Only the Base and DLC present in the verified Standard content snapshot.
roots=[args.assets/'Base/Assets/UI/Icons',args.assets/'DLC/Aztec_Montezuma',args.assets/'DLC/JuliusCaesar']
for root in roots:
 for path in sorted(root.rglob('*.xml')):
  try:tree=ET.parse(path).getroot()
  except ET.ParseError:continue
  for row in tree.findall('./IconDefinitions/Row'):
   values={**row.attrib,**{c.tag:c.text for c in row}}
   if all(k in values for k in ['Name','Atlas','Index']):definitions[(values['Name'] if values['Name'].upper().startswith('ICON_') else 'ICON_'+values['Name']).upper()]=values
  for row in tree.findall('./IconTextureAtlases/Row'):
   values={**row.attrib,**{c.tag:c.text for c in row}}
   if all(k in values for k in ['Name','IconSize','IconsPerRow','IconsPerColumn','Filename']):atlases.setdefault(values['Name'],[]).append(values)
# Keep font glyphs separate: names such as Citizen, Amenities, and Housing
# collide with general ICON_* definitions but use different atlas cells.
font_tree=ET.parse(args.assets/'Base/Assets/UI/Icons/FontIcons.xml').getroot()
for row in font_tree.findall('./IconDefinitions/Row'):
 values=dict(row.attrib)
 if all(k in values for k in ['Name','Atlas','Index']):
  name=values['Name'].upper().removeprefix('ICON_')
  definitions['ICON_FONT_'+name]=values
textures={}
# Base wins over optional DLC. Never let an expansion silently replace its art.
for report in sorted(args.extracted.rglob('extraction.json'),key=lambda p:(not str(p).startswith(str(args.extracted/'Base')),str(p))):
 data=json.loads(report.read_text())
 for texture in data['textures']:textures.setdefault(texture['name'].lower(),(report.parent/texture['file'],texture))
output=Path('public/images/game');output.mkdir(parents=True,exist_ok=True)
assets={}
published={}
def publish(path):
 if path in published:return published[path]
 encoded=encode_webp(path)
 digest=hashlib.sha256(encoded).hexdigest()[:12]
 name=f'{path.stem}-{digest}.webp'
 target=output/name
 if not target.exists():target.write_bytes(encoded)
 assets[name]=str(path)
 published[path]='/images/game/'+name
 return published[path]

def icon(name,definition_override=None,max_size=None):
 definition=definition_override or definitions.get(name.upper())
 if not definition:return None
 choices=[]
 for atlas in atlases.get(definition['Atlas'],[]):
  key=Path(atlas['Filename']).stem.lower()
  if key not in textures:continue
  size=int(atlas['IconSize'])
  if max_size is not None and size>max_size:continue
  columns=int(atlas['IconsPerRow']);rows=int(atlas['IconsPerColumn']);index=int(definition['Index'])
  source,texture=textures[key]
  x,y=index%columns*size,index//columns*size
  # Some atlas declarations reuse oversized grids for single-image variants.
  if x+size>texture['width'] or y+size>texture['height']:continue
  choices.append((size,source,texture,x,y))
 if not choices:return None
 size,source,texture,x,y=max(choices,key=lambda row:row[0])
 return {'src':publish(source),'cell':size,'x':x,'y':y,'width':texture['width'],'height':texture['height']}

# Avoid publishing the entire game's unrelated UI catalog.
needed={f'ICON_CIVILOPEDIA_{s["id"]}' for s in content['sections']}
# Native sidebars can reference non-entry icons such as city-state classes.
for entry in content['entries']:
 for box in entry.get('nativeSidebar',[]):
  for item in box.get('items',[]):
   for ref in item.get('icons',[])+([item['icon']] if item.get('icon') else []):needed.add(ref['icon'].upper())
  for section in box['sections']:
   for item in section.get('icons',[]):needed.add(item['icon'].upper())
entries={}
db=sqlite3.connect(f'file:{args.cache / "DebugGameplay.sqlite"}?mode=ro',uri=True)
great=dict(db.execute('SELECT i.GreatPersonIndividualType,c.UnitType FROM GreatPersonIndividuals i JOIN GreatPersonClasses c USING(GreatPersonClassType)'))
improvements=dict(db.execute('SELECT ImprovementType,Icon FROM Improvements'))
for entry in content['entries']:
 name='ICON_'+entry['id']
 if entry['layout']=='GreatPerson':name='ICON_'+great.get(entry['id'],'')
 if entry['layout']=='Improvement':name=improvements.get(entry['id']) or name
 if name.upper() in definitions:entries[entry['key']]=name.upper();needed.add(name.upper())
# The small inline glyphs are authoritative entries from FontIcons.xml.
for path in Path('data/runtime').glob('*.json'):
 for token in re.findall(r'\[ICON_([^\]]+)\]',path.read_text()):
  needed.add(('ICON_'+token).upper())
  font_name=('ICON_FONT_'+token).upper()
  if font_name in definitions:needed.add(font_name)
# Religion names have both small white glyphs and 270px outline definitions.
# Keep size-specific definitions instead of reusing the final XML row for both.
religion_glyphs={row.get('Name').upper():dict(row.attrib) for row in ET.parse(args.assets/'Base/Assets/UI/Icons/Icons_Religions.xml').getroot().findall('./IconDefinitions/Row') if row.get('Atlas')=='ICON_ATLAS_RELIGIONS'}
icons={}
for name in sorted(needed):
 # Downsample the largest valid source rather than enlarging small atlas cells.
 # Religions100 is outline art too: white glyphs must stay at 50px or below.
 small=icon(name,religion_glyphs.get(name),max_size=50 if name in religion_glyphs else None)
 large=icon(name)
 if small:icons[name]={'small':small,'large':large or small}
entries={key:name for key,name in entries.items() if name in icons}
chrome={}
for group,names in {
 'UI_Civilopedia':['Civilopedia_Banner','Civilopedia_ChapterHeader','Civilopedia_PageHeader','Civilopedia_PageSubheader','Civilopedia_PortraitSquare','Civilopedia_PortraitTall','Civilopedia_StatsFrame','Civilopedia_TopicHeader'],
 'UI_Controls':['Parchment_PatternBright','Controls_SubHeader2','Controls_TabLedge2','Controls_TabLedge2_Fill','Controls_WindowTitle','Controls_OptionFrame','Controls_Compass','Controls_Div2','Controls_ExpandButton','Controls_Search2','Controls_Close','Controls_ArrowButtonLeft','Controls_ArrowButtonRight'],
 'UI_HUD':['LaunchBar_Hook_Button','LaunchBar_HookSelectArrow','CityPanel_ActionProduction'],
}.items():
 for name in names:
  path=args.extracted/'Base/Platforms/Windows/BLPs/UI'/group/(name+'.png')
  chrome[name]=publish(path)
def read_extracted_png(source):
 data=source.read_bytes();w,h=struct.unpack('>II',data[16:24]);compressed=b'';offset=8
 while offset<len(data):
  length=struct.unpack_from('>I',data,offset)[0]
  if data[offset+4:offset+8]==b'IDAT':compressed+=data[offset+8:offset+8+length]
  offset+=length+12
 raw=zlib.decompress(compressed);stride=1+w*4
 assert all(raw[y*stride]==0 for y in range(h)), 'Expected filter-zero extraction PNG'
 pixels=b''.join(raw[y*stride+1:(y+1)*stride] for y in range(h))
 return w,h,pixels

# Grid borders cannot select a state within a sheet. Crop native-sized states
# from our decoder's lossless, filter-zero RGBA PNG output, without resampling.
def crop_state(source,width,height,row):
 w,h,rgba=read_extracted_png(source)
 assert width<=w and (row+1)*height<=h
 pixels=b''.join(rgba[y*w*4:y*w*4+width*4] for y in range(row*height,(row+1)*height))
 path=Path('artifacts/ui-states')/f'{source.stem}_{row}.png';path.parent.mkdir(parents=True,exist_ok=True)
 path.write_bytes(png_bytes(width,height,pixels));return path
for name,width,height in [('Controls_ButtonControl_Brown',24,24),('Civilopedia_QuoteButton',102,84),('Controls_Search2',41,26)]:
 source,_=textures[name.lower()]
 chrome[name]=publish(source)
 for state,row in [('normal',0),('hover',1),('pressed',2),('disabled',3)]:
  chrome[name+'_'+state]=publish(crop_state(source,width,height,row))
# This native ledge stores RGB attenuated by alpha. Browser PNGs need straight
# alpha; leaving the RGB attenuated darkens the fade a second time when blended.
# Normalize this identified texture only, retaining the original for provenance.
ledge_source,_=textures['controls_tabledge2']
w,h,rgba=read_extracted_png(ledge_source)
straight=bytearray(rgba)
for i in range(0,len(straight),4):
 alpha=rgba[i+3]
 for c in range(3):
  straight[i+c]=min(255,(rgba[i+c]*255+alpha//2)//alpha) if alpha else 0
ledge_png=Path('artifacts/ui-states/Controls_TabLedge2_straight.png')
ledge_png.write_bytes(png_bytes(w,h,bytes(straight)))
chrome['Controls_TabLedge2_Source']=chrome['Controls_TabLedge2']
chrome['Controls_TabLedge2']=publish(ledge_png)
# A native gold bezel with blue center, 38px states (five-row sheet).
source,_=textures['controls_iconbuttonrim']
w,h,rgba=read_extracted_png(source)
straight=bytearray(rgba)
for i in range(0,len(straight),4):
 alpha=rgba[i+3]
 for c in range(3):
  straight[i+c]=min(255,(rgba[i+c]*255+alpha//2)//alpha) if alpha else 0
path=Path('artifacts/ui-states/Controls_IconButtonRim_straight.png')
path.write_bytes(png_bytes(w,h,bytes(straight)))
for state,row in [('normal',0),('hover',1),('pressed',2)]:
 chrome['Controls_IconButtonRim_'+state]=publish(crop_state(path,38,38,row))
# These translucent Civilopedia backgrounds are also stored premultiplied.
# Their native XML uses the default white tint, so no color tint is baked in.
# Keep the unmodified extraction available alongside each browser variant.
for name in ['Civilopedia_PageHeader', 'Civilopedia_PortraitSquare', 'Civilopedia_ChapterHeader']:
 source,_=textures[name.lower()]
 w,h,rgba=read_extracted_png(source)
 straight=bytearray(rgba)
 for i in range(0,len(straight),4):
  alpha=rgba[i+3]
  for c in range(3):
   straight[i+c]=min(255,(rgba[i+c]*255+alpha//2)//alpha) if alpha else 0
 path=Path('artifacts/ui-states')/(name+'_straight.png')
 path.write_bytes(png_bytes(w,h,bytes(straight)))
 chrome[name+'_Source']=chrome[name]
 chrome[name]=publish(path)
# Native footer masks store white premultiplied by coverage. Publish straight
# alpha with the exact Civilopedia_PageContentFooter vertex tint baked into RGB.
for name in ['Controls_Compass', 'Controls_Div2']:
 source,_=textures[name.lower()]
 w,h,rgba=read_extracted_png(source)
 assert all(rgba[i]==rgba[i+1]==rgba[i+2]==rgba[i+3] for i in range(0,len(rgba),4))
 pixels=bytes(v for i in range(0,len(rgba),4) for v in (120,113,102,rgba[i+3]))
 path=Path('artifacts/ui-states')/(name+'_Civilopedia.png')
 path.write_bytes(png_bytes(w,h,pixels))
 chrome[name+'_Civilopedia']=publish(path)
# The city action sheet contains two 32px states. Normalize its premultiplied
# color channels for PNG compositing, preserving both states and their alpha.
source,_=textures['citypanel_actionproduction']
w,h,rgba=read_extracted_png(source)
pixels=bytearray(rgba)
for i in range(0,len(pixels),4):
 alpha=rgba[i+3]
 for c in range(3):
  pixels[i+c]=min(255,(rgba[i+c]*255+alpha//2)//alpha) if alpha else 0
path=Path('artifacts/ui-states/CityPanel_ActionProduction_straight.png')
path.write_bytes(png_bytes(w,h,bytes(pixels)))
chrome['CityPanel_ActionProduction_Source']=chrome['CityPanel_ActionProduction']
chrome['CityPanel_ActionProduction']=publish(path)
manifest={'schemaVersion':1,'icons':icons,'entries':entries,'chrome':chrome}
variables={name:'--game-'+name.lower().replace('_','-') for name in chrome}
# Resolve native city-state tint aliases from the game's standard color palette.
color_values={}
for color_file in ['PlayerStandardColors.xml','Colors.xml']:
 for row in ET.parse(args.assets/'Base/Assets/UI/Colors'/color_file).getroot().findall('.//Row'):
  name,value=row.findtext('Type'),row.findtext('Color')
  if name and value:color_values[name]=value
color_css=''
for group in ['SCIENCE','TRADE','INDUSTRIAL','CULTURAL','RELIGIOUS','MILITARISTIC']:
 value=color_values['COLOR_PLAYER_CITY_STATE_'+group+'_SECONDARY']
 seen=set()
 while value in color_values and value not in seen:
  seen.add(value);value=color_values[value]
 channels=[int(v) for v in value.split(',')]
 color_css+='--game-citystate-'+group.lower()+'-color:rgb('+','.join(str(v) for v in channels[:3])+');'
Path('data/native-ui-css-reference.txt').write_text(':root{'+color_css+''.join(f'{variables[name]}:url("{url}");' for name,url in chrome.items())+'}\n')
Path('data/ui-art.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')
Path('data/ui-art-report.json').write_text(json.dumps({'mappedEntries':len(entries),'totalEntries':len(content['entries']),'mappedIcons':len(icons),'publicAtlasCount':len(assets),'sources':assets,'alphaConversions':{'Controls_TabLedge2':{'source':str(ledge_source),'operation':'premultiplied-to-straight RGBA; alpha and dimensions preserved'},'CityPanel_ActionProduction':{'source':str(textures['citypanel_actionproduction'][0]),'operation':'premultiplied-to-straight RGBA; two 32px states preserved'},'Civilopedia_backgrounds':{'sources':[str(textures[n.lower()][0]) for n in ['Civilopedia_PageHeader','Civilopedia_PortraitSquare','Civilopedia_ChapterHeader']],'operation':'premultiplied-to-straight RGBA; alpha and dimensions preserved; no tint'},'Civilopedia_footer':{'sources':[str(textures[n.lower()][0]) for n in ['Controls_Compass','Controls_Div2']],'operation':'verified RGB=alpha white masks; straight RGB tinted 120,113,102; alpha preserved'}}},indent=2)+'\n')
# This directory contains generated artwork; keep obsolete atlas versions out of deployments.
for previous in output.iterdir():
 if re.fullmatch(r'.+-[0-9a-f]{12}\.(?:png|webp)',previous.name) and previous.name not in assets:
  previous.unlink()
print(f'Mapped {len(entries)}/{len(content["entries"])} entries, {len(icons)} icons, {len(assets)} selected WebP atlases/chrome textures.')
