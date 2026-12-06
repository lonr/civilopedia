-- Offline adapter only. Installed game scripts are loaded as reference; no game
-- source is copied into the application or distributed with the generated data.
local input = dofile(arg[1])
unpack = table.unpack
GameInfo = {}
for name, spec in pairs(input.tables) do
  local lookup = {}
  for i, row in ipairs(spec.rows) do
    row.Index = i - 1
    lookup[i - 1] = row
    if #spec.primary == 1 then lookup[row[spec.primary[1]]] = row end
  end
  GameInfo[name] = setmetatable(lookup, {__call = function()
    local i = 0
    return function() i = i + 1; return spec.rows[i] end
  end})
end
GlobalParameters={}
for row in GameInfo.GlobalParameters() do GlobalParameters[row.Name]=tonumber(row.Value) or row.Value end
local expressions = {}
local function lookup(source, ...)
  local args = {...}
  local token = '@@NATIVE_' .. (#expressions + 1) .. '@@'
  expressions[#expressions + 1] = {source=source, args=args}
  return token
end
local function english(value)
  if value == nil then return '' end
  local text = tostring(value):gsub('@@NATIVE_(%d+)@@', function(id)
    local e = expressions[tonumber(id)]
    local s = english(e.source)
    return s:gsub('{(%d+)[^}]*}', function(n) return english(e.args[tonumber(n)]) end)
  end)
  return input.english[text] or text
end
Locale = {Lookup=lookup, HasTextKey=function(key) return input.english[key] ~= nil end,
  Compare=function(a,b) a=english(a); b=english(b); return a == b and 0 or (a < b and -1 or 1) end}
PageLayouts = {}
local noop = function() end
for _, name in ipairs({'SetPageHeader','SetPageSubHeader','AddPortrait','AddTallPortrait','AddTallImageNoScale','AddQuote','AddHeader','AddHeaderBody','AddParagraph','AddChapter','AddLeftColumnChapter'}) do _G[name] = noop end
function GetPageChapters() return {} end
local current
local portraits = {}
local function recordPortrait(kind, name)
  if name and input.capturePortraits then
    portraits[current.key] = {kind=kind, name=name}
  end
end
function AddPortrait(name) recordPortrait('icon', name) end
function AddTallPortrait(name) recordPortrait('tall-icon', name) end
function AddTallImageNoScale(name) recordPortrait('texture', name) end
local function chapterKey(section, page, chapter, tag)
  local tail = '_CHAPTER_' .. chapter .. '_' .. tag
  local keys = {'LOC_PEDIA_'..section..'_PAGE_'..page..tail, 'LOC_PEDIA_'..section..'_PAGE'..tail, 'LOC_PEDIA_PAGE_'..page..tail, 'LOC_PEDIA_PAGE'..tail}
  if current.TextKeyPrefix then
    table.insert(keys,1,current.TextKeyPrefix..tail)
    table.insert(keys,1,current.TextKeyPrefix..'_'..page..tail)
  end
  for _, key in ipairs(keys) do if Locale.HasTextKey(key) then return key end end
end
function GetChapterHeader(section,page,chapter)
  for row in GameInfo.CivilopediaPageChapterHeaders() do
    if row.SectionId==section and row.PageId==page and row.ChapterId==chapter then return row.Header end
  end
  return chapterKey(section,page,chapter,'TITLE')
end
function GetChapterBody(section,page,chapter)
  local result = {}
  for row in GameInfo.CivilopediaPageChapterParagraphs() do
    if row.SectionId==section and row.PageId==page and row.ChapterId==chapter then result[#result+1]=row.Paragraph end
  end
  if #result > 0 then return result end
  local body = chapterKey(section,page,chapter,'BODY')
  if body then return {body} end
  local i=1
  while true do
    local key = chapterKey(section,page,chapter,'PARA_'..i)
    if not key then break end
    result[#result+1]=key; i=i+1
  end
  if #result > 0 then return result end
end
local function nodes(tableName, typeField, prereqTable, ownerField, prereqField, nodeField, listField)
  local result={}
  for row in GameInfo[tableName]() do
    local n={[nodeField]=row.Index, [listField]={}}
    for p in GameInfo[prereqTable]() do
      assert(p[ownerField] ~= nil, prereqTable .. ' missing owner column ' .. ownerField)
      assert(p[prereqField] ~= nil, prereqTable .. ' missing prerequisite column ' .. prereqField)
      if p[ownerField]==row[typeField] then
        local prereq = assert(GameInfo[tableName][p[prereqField]], 'Unknown prerequisite ' .. p[prereqField])
        table.insert(n[listField],prereq.Index)
      end
    end
    result[#result+1]=n
  end
  return result
end
local techs = {GetActiveTechNodes=function() return nodes('Technologies','TechnologyType','TechnologyPrereqs','Technology','PrereqTech','TechType','PrereqTechTypes') end, IsTechRevealed=function() return true end}
local civics = {GetActiveCivicNodes=function() return nodes('Civics','CivicType','CivicPrereqs','Civic','PrereqCivic','CivicType','PrereqCivicTypes') end, IsCivicRevealed=function() return true end}
Game={GetTechs=function() return techs end, GetCulture=function() return civics end, GetLocalPlayer=function() return -1 end}
Players={[-1]={GetTechs=function() return techs end,GetCulture=function() return civics end}}
UnitManager={GetUnitTypeBaseLifespan=function(index)
  local u=GameInfo.Units[index]
  return u.Lifespan or 0
end}
local loaded={}
function include(name, optional)
  if optional or loaded[name] then return end
  loaded[name]=true
  local file=assert(io.open((input.sourceFiles and input.sourceFiles[name]) or (input.ui .. '/' .. name .. '.lua'),'r'))
  local source=file:read('*a');file:close()
  source=source:gsub('(%s*):%s*table','%1'):gsub('(%s*):%s*number','%1'):gsub('(%s*):%s*string','%1'):gsub('(%s*):%s*boolean','%1')
  assert(load(source,'@'..name))()
end
include('TechAndCivicUnlockables')
include('GameEffectsText')
for _, family in ipairs(input.families) do include('Civilopedia/CivilopediaPage_'..family) end
local boxes
local function iconData(icon)
  if not icon then return nil end
  return {icon=icon[1],tooltip=icon[2],target=icon[3],tint=icon.Color}
end
function AddRightColumnStatBox(title, populate)
  local items={}
  local s={}
  function s:AddSeparator() items[#items+1]={kind='separator'} end
  function s:AddHeader(text) assert(text); items[#items+1]={kind='header',text=text} end
  function s:AddLabel(text) assert(text); items[#items+1]={kind='label',text=text} end
  function s:AddSmallLabel(text) assert(text); items[#items+1]={kind='small',text=text} end
  function s:AddIconLabel(icon,text) assert(text); items[#items+1]={kind='icon',text=text,icon=iconData(icon)} end
  function s:AddIconNumberLabel(icon,value,text) assert(value);assert(text); items[#items+1]={kind='number',text=text,value=value,icon=iconData(icon)} end
  function s:AddIconList(...)
    local icons={};for _, icon in ipairs({...}) do icons[#icons+1]=iconData(icon) end
    items[#items+1]={kind='icons',icons=icons}
  end
  populate(s)
  for _, item in ipairs(items) do
    if item.kind~='separator' then boxes[#boxes+1]={title=title,items=items};break end
  end
end
local results={}
for _, page in ipairs(input.pages) do
  current=page; boxes={}
  local ok,err=xpcall(function() PageLayouts[page.PageLayoutId](page) end,debug.traceback)
  if not ok then io.stderr:write(page.key .. ': ' .. err .. '\n'); os.exit(1) end
  results[page.key]=boxes
end
local function json(v)
  if v==nil then return 'null' end
  if type(v)=='string' then return '"'..v:gsub('[%z\1-\31\\"]',function(c)
    if c=='"' then return '\\"' elseif c=='\\' then return '\\\\' else return string.format('\\u%04x',string.byte(c)) end
  end)..'"' end
  if type(v)=='number' or type(v)=='boolean' then return tostring(v) end
  local values={}
  if #v>0 then for _,x in ipairs(v) do values[#values+1]=json(x) end;return '['..table.concat(values,',')..']' end
  for k,x in pairs(v) do values[#values+1]=json(k)..':'..json(x) end
  return '{'..table.concat(values,',')..'}'
end
io.write(json({pages=results,expressions=expressions,portraits=portraits}))
