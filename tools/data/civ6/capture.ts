import {applyNativeLayout} from './native-layout.ts';
import {captureNativeFacts,type NativePortrait} from './native-facts.ts';
import {auditResearchFacts} from './research-facts.ts';
import {addPromotionLinks} from './promotion-links.ts';
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import {spawnSync} from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { projectRoot } from '../../paths.ts';
import { makeLocalizer, plainCivText, readableKey } from "../../../src/lib/civ-format.ts";
import type { Chapter, ContentData, GameEntry, GameLocale, RelatedGroup, Statistic, TranslationData, TranslationRow } from "../../../src/lib/content-types.ts";

function option(name: string): string | undefined { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; }
const output = option('--output');
const root = output ? path.resolve(output) : projectRoot;
// Portable candidate exports retain their own data/ contract. Repository inputs,
// audit reports and test fixtures have separate destinations.
const inputRoot = path.join(root, output ? 'data' : 'tests/fixtures/civ6/standard');
const auditRoot = output ? inputRoot : path.join(projectRoot, 'docs/audits/civ6');
const catalogRoot = path.join(root, output ? 'public/data/catalogs' : 'tests/fixtures/civ6/catalogs');

const cache = option("--cache") ?? process.env.CIV6_CACHE;
const assets = option("--assets") ?? process.env.CIV6_ASSETS;
const ruleset = option("--ruleset") ?? "standard";
if (!cache || !assets) throw new Error("Provide --cache and --assets, or CIV6_CACHE and CIV6_ASSETS.");
const sourceRulesets:Record<string,string>={standard:'RULESET_STANDARD','rise-and-fall':'RULESET_EXPANSION_1','gathering-storm':'RULESET_EXPANSION_2'};
if(!sourceRulesets[ruleset])throw new Error('Unsupported ruleset: '+ruleset);
if(output&&existsSync(root))throw new Error('Output directory already exists; choose a new candidate directory.');
const snapshot=option('--snapshot');
let provenance:unknown;
if (ruleset !== 'standard' || snapshot) {
 if (!output || !snapshot || !process.argv.includes('--experimental')) throw new Error('A snapshot-backed import requires --experimental, --snapshot and a new --output directory.');
 const verified=spawnSync('python3',['-m','tools.data.capture.snapshots','verify',snapshot],{encoding:'utf8'});
 if(verified.status!==0)throw new Error('Snapshot verification failed: '+verified.stderr);
 const manifest=JSON.parse(readFileSync(path.join(snapshot,'manifest.json'),'utf8'));
 if(manifest.game!=='civ6'||manifest.profile?.ruleset!==ruleset||path.resolve(cache)!==path.resolve(snapshot,'cache'))throw new Error('Requested ruleset/cache does not match captured provenance.');
 provenance=manifest;
}
type Row = Record<string, string | number | null>;
const dbFile = path.join(cache, "DebugGameplay.sqlite");
const locFile = path.join(cache, "DebugLocalization.sqlite");
// Firaxis's stored queries use SQLite's historical double-quoted string literals.
const db = new DatabaseSync(dbFile, { readOnly: true, enableDoubleQuotedStringLiterals: true });
const loc = new DatabaseSync(locFile, { readOnly: true });
const config = new DatabaseSync(path.join(cache, "DebugConfiguration.sqlite"), { readOnly: true });
const configured = config.prepare("SELECT RulesetType FROM Rulesets").all() as Row[];
if (ruleset==='standard'&&(configured.length !== 1 || configured[0]?.RulesetType !== "RULESET_STANDARD")) throw new Error("Cache configuration is not an unambiguous Standard ruleset. Preserve/verify the correct snapshot first.");
config.close();
db.exec("BEGIN"); loc.exec("BEGIN");
if (db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok" || loc.prepare("PRAGMA quick_check").get()?.quick_check !== "ok") throw new Error("SQLite integrity check failed");
const tables = new Map<string, Row[]>();
function rows(table: string): Row[] {
  if (!tables.has(table)) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) return [];
    tables.set(table, db.prepare('SELECT * FROM "' + table.replaceAll('"', '""') + '"').all() as Row[]);
  }
  return tables.get(table) ?? [];
}
function str(value: unknown): string { return value === null || value === undefined ? "" : String(value); }
function matching(table: string, field: string, value: string): Row[] { return rows(table).filter((r) => r[field] === value); }
function one(table: string, field: string, value: unknown): Row | undefined { return rows(table).find((r) => r[field] === value); }
const localeNames: Record<string, string> = { en_US: "English", zh_Hans_CN: "简体中文", zh_Hant_HK: "繁體中文", de_DE: "Deutsch", es_ES: "Español", fr_FR: "Français", it_IT: "Italiano", ja_JP: "日本語", ko_KR: "한국어", pl_PL: "Polski", pt_BR: "Português", ru_RU: "Русский" };
const locales: GameLocale[] = (loc.prepare("SELECT * FROM Languages").all() as Row[]).map((r) => ({ id: str(r.Locale), slug: Intl.getCanonicalLocales(str(r.Locale).replaceAll("_", "-"))[0]!, name: localeNames[str(r.Locale)] ?? str(r.Name), pluralRule: Number(r.PluralRule) }));
locales.sort((a, b) => (a.id === "en_US" ? -1 : b.id === "en_US" ? 1 : a.slug.localeCompare(b.slug)));
mkdirSync(path.join(inputRoot, 'translations'), { recursive: true });
mkdirSync(catalogRoot, { recursive: true });
mkdirSync(inputRoot, { recursive: true });
mkdirSync(auditRoot, { recursive: true });
if(output)writeFileSync(path.join(root,'candidate-status.json'),JSON.stringify({status:'incomplete',ruleset,publishable:false},null,2)+'\n');
const translations = new Map<string, Record<string, TranslationRow>>();
let localizationPatch: Record<string, Record<string, TranslationRow | null>> = {};
if (ruleset !== 'standard' && snapshot) {
  const replay = spawnSync('python3', [
    '-m', 'tools.data.civ6.localization', assets, path.join(snapshot, 'Modding.log'),
    locFile, inputRoot,
  ], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  if (replay.status !== 0) throw new Error('Localization replay failed: ' + (replay.error ?? replay.stderr));
  localizationPatch = JSON.parse(replay.stdout);
}
// Caesar is present in this gameplay snapshot but its loose DLC text is absent
// from DebugLocalization. Fill missing keys only; never override the cache.
let supplemental:Record<string,Record<string,TranslationRow>>={};
if(ruleset==='standard' && one('Leaders','LeaderType','LEADER_JULIUS_CAESAR')){
  const result=spawnSync('python3',['-m','tools.data.civ6.read_localization',path.join(assets,'DLC/JuliusCaesar/Text')],{encoding:'utf8'});
  if(result.status!==0)throw new Error(result.stderr);
  supplemental=JSON.parse(result.stdout);
}
for (const locale of locales) {
  const entries: Record<string, TranslationRow> = {};
  for (const r of loc.prepare("SELECT Tag,Text,Gender,Plurality FROM LocalizedText WHERE Language=? ORDER BY Tag").all(locale.id) as Row[]) entries[str(r.Tag)] = { Text: r.Text === null ? null : str(r.Text), Gender: r.Gender === null ? null : str(r.Gender), Plurality: r.Plurality === null ? null : str(r.Plurality) };
  for(const [key,value] of Object.entries(supplemental[locale.id]??{}))if(!entries[key]?.Text)entries[key]=value;
  for (const [key, value] of Object.entries(localizationPatch[locale.id] ?? {})) {
    if (value === null) delete entries[key];
    else entries[key] = value;
  }
  translations.set(locale.id, entries);
  writeFileSync(path.join(inputRoot, 'translations', `${locale.id}.json`), JSON.stringify({ locale, entries } satisfies TranslationData));
}
const english = translations.get("en_US")!;
const has = (key: string) => Object.hasOwn(english, key);
const symbols: Record<string, string> = { CONCEPTS: "✦", CIVILIZATIONS: "⚑", LEADERS: "♛", CITYSTATES: "♜", DISTRICTS: "⬡", BUILDINGS: "▤", WONDERS: "△", UNITS: "⚔", UNITPROMOTIONS: "✧", GREATPEOPLE: "★", TECHNOLOGIES: "⚙", CIVICS: "❧", GOVERNMENTS: "⚖", RELIGIONS: "☼", FEATURES: "♧", RESOURCES: "◈", IMPROVEMENTS: "⌘" };
const excludedSections = new Set(rows("CivilopediaSectionExcludes").map((r) => str(r.SectionId)));
const excludedPages = new Set(rows("CivilopediaPageExcludes").map((r) => `${r.SectionId}/${r.PageId}`));
const excludedGroups = new Set(rows("CivilopediaPageGroupExcludes").map((r) => `${r.SectionId}/${r.PageGroupId}`));
const sections = rows("CivilopediaSections").filter((r) => !excludedSections.has(str(r.SectionId))).map((r) => ({ id: str(r.SectionId), name: str(r.Name), sort: Number(r.SortIndex), symbol: symbols[str(r.SectionId)] ?? "◇" })).sort((a, b) => a.sort - b.sort);
const visibleSections = new Set(sections.map((s) => s.id));
const groups: Record<string, string> = {};
const groupOrder: Record<string, number> = {};
for (const r of rows("CivilopediaPageGroups")) {const key=`${r.SectionId}/${r.PageGroupId}`;groups[key]=str(r.Name);groupOrder[key]=Number(r.SortIndex)||0;}
for (const q of rows("CivilopediaPageGroupQueries")) for (const r of db.prepare(str(q.SQL)).all() as Row[]) {const key=`${q.SectionId}/${r[str(q.PageGroupIdColumn)]}`;groups[key]=str(r[str(q.NameColumn)]);groupOrder[key]=Number(q.SortIndexColumn?r[str(q.SortIndexColumn)]:q.SortIndex)||0;}
let descriptors = [...rows("CivilopediaPages")];
for (const q of rows("CivilopediaPageQueries")) for (const r of db.prepare(str(q.SQL)).all() as Row[]) descriptors.push({ SectionId: q.SectionId!, PageId: r[str(q.PageIdColumn)]!, PageLayoutId: r[str(q.PageLayoutIdColumn)]!, Name: r[str(q.NameColumn)]!, PageGroupId: q.PageGroupIdColumn ? r[str(q.PageGroupIdColumn)] ?? null : null, TextKeyPrefix: q.TextKeyPrefixColumn ? r[str(q.TextKeyPrefixColumn)] ?? null : null, SortIndex: q.SortIndexColumn ? r[str(q.SortIndexColumn)] ?? q.SortIndex! : q.SortIndex! });
descriptors = descriptors.filter((r) => visibleSections.has(str(r.SectionId)) && !excludedPages.has(`${r.SectionId}/${r.PageId}`) && !excludedGroups.has(`${r.SectionId}/${r.PageGroupId}`));
function pageTextKey(p: Row, suffix: string): string | undefined {
  const keys = [`LOC_PEDIA_${p.SectionId}_PAGE_${p.PageId}_${suffix}`, `LOC_PEDIA_PAGE_${p.PageId}_${suffix}`, `LOC_PEDIA_PAGE_${suffix}`];
  if (p.TextKeyPrefix) keys.unshift(`${p.TextKeyPrefix}_${p.PageId}_${suffix}`, `${p.TextKeyPrefix}_${suffix}`);
  return keys.find(has);
}
function chapterKey(p: Row, chapter: string, suffix: string): string | undefined {
  const tail = `_CHAPTER_${chapter}_${suffix}`;
  const keys = [`LOC_PEDIA_${p.SectionId}_PAGE_${p.PageId}${tail}`, `LOC_PEDIA_${p.SectionId}_PAGE${tail}`, `LOC_PEDIA_PAGE_${p.PageId}${tail}`, `LOC_PEDIA_PAGE${tail}`];
  if (p.TextKeyPrefix) keys.unshift(`${p.TextKeyPrefix}_${p.PageId}${tail}`, `${p.TextKeyPrefix}${tail}`);
  return keys.find(has);
}
const entitySpecs: Record<string, [string, string]> = { Civilization: ["Civilizations", "CivilizationType"], CityState: ["Civilizations", "CivilizationType"], Leader: ["Leaders", "LeaderType"], Unit: ["Units", "UnitType"], UnitPromotion: ["UnitPromotions", "UnitPromotionType"], Building: ["Buildings", "BuildingType"], District: ["Districts", "DistrictType"], Technology: ["Technologies", "TechnologyType"], Civic: ["Civics", "CivicType"], Policy: ["Policies", "PolicyType"], Government: ["Governments", "GovernmentType"], Belief: ["Beliefs", "BeliefType"], Religion: ["Religions", "ReligionType"], Feature: ["Features", "FeatureType"], Terrain: ["Terrains", "TerrainType"], Resource: ["Resources", "ResourceType"], Improvement: ["Improvements", "ImprovementType"], Route: ["Routes", "RouteType"], Project: ["Projects", "ProjectType"], GreatPerson: ["GreatPersonIndividuals", "GreatPersonIndividualType"] };
// These native expansion layouts share the database description and chapter helper.
const expansionDescriptions: Record<string, [string, string]> = {
  Governor: ["Governors", "GovernorType"],
  GovernorPromotion: ["GovernorPromotions", "GovernorPromotionType"],
  HistoricMoment: ["Moments", "MomentType"],
};
const pagesById = new Map<string, string>();
for (const d of descriptors) if (d.PageId !== "INTRO") pagesById.set(str(d.PageId), `${d.SectionId}/${d.PageId}`);
const entries: GameEntry[] = [];
const missingContent: string[] = [];
for (const p of descriptors) {
  const id = str(p.PageId), section = str(p.SectionId), layout = str(p.PageLayoutId);
  const template = str(one("CivilopediaPageLayouts", "PageLayoutId", layout)?.ScriptTemplate || layout);
  const spec = entitySpecs[template];
  const entity = spec ? one(spec[0], spec[1], id) : undefined;
  const chapters: Chapter[] = [], stats: Statistic[] = [], related: RelatedGroup[] = [];
  const nativeSidebar: NonNullable<GameEntry["nativeSidebar"]> = [];
  const textArguments: Record<string, Record<string, string>> = {};
  function addChapter(title: string, ...paragraphs: Array<string | null | undefined>) {
    const values = paragraphs.filter((s): s is string => !!s && (!s.startsWith("LOC_") || has(s)));
    if (values.length) chapters.push({ title, paragraphs: [...new Set(values)] });
  }
  function addRelation(label: string, ...ids: Array<string | number | null | undefined>) {
    const keys = [...new Set(ids.map((v) => pagesById.get(str(v))).filter((k): k is string => !!k))].filter((k) => k !== `${section}/${id}`);
    if (!keys.length) return;
    const existing = related.find((r) => r.label === label);
    if (existing) existing.keys = [...new Set([...existing.keys, ...keys])]; else related.push({ label, keys });
  }
  const statLabels: Record<string, string> = { Cost: "productionCost", Maintenance: "maintenance", BaseMoves: "movement", Combat: "meleeStrength", RangedCombat: "rangedStrength", Bombard: "bombardStrength", Range: "range", AntiAirCombat: "antiAir", ReligiousStrength: "religiousStrength", Housing: "housing", Entertainment: "amenities", BaseSightRange: "sight", Charges: "charges", MovementCost: "movementCost", DefenseModifier: "defense", Appeal: "appeal", ActionCharges: "charges", Tier: "tier" };
  const expansionDescription = expansionDescriptions[template];
  if (expansionDescription) {
    const [table, field] = expansionDescription;
    const description = one(table, field, id)?.Description;
    if (!description) throw new Error(`Missing native description for ${section}/${id}`);
    // Preserve the expected key so the coverage audit can report missing text.
    chapters.push({ title: "LOC_UI_PEDIA_DESCRIPTION", paragraphs: [str(description)] });
  }
  if (entity) {
    if (template !== "Civilization") addChapter("description", str(entity.Description));
    for (const [field, label] of Object.entries(statLabels)) {
      const value = entity[field];
      if (typeof value === "number" && value > 0 && !(field === "Cost" && value < 0)) stats.push({ label: field === "Cost" && template === "Technology" ? "scienceCost" : field === "Cost" && template === "Civic" ? "cultureCost" : label, value });
    }
    for (const [field, label] of [["PrereqTech", "technology"], ["PrereqCivic", "civic"], ["PreReqDistrict", "district"], ["PrereqDistrict", "district"], ["ObsoleteTech", "obsoleteWith"], ["ObsoleteCivic", "obsoleteWith"], ["PrereqBuilding", "building"]]) addRelation(label!, entity[field!]);
    if (entity.EraType) { const era = one("Eras", "EraType", entity.EraType); if (era) stats.push({ label: "era", value: str(era.Name) }); }
    if (entity.TraitType) {
      addRelation("uniqueTo", ...matching("CivilizationTraits", "TraitType", str(entity.TraitType)).map((r) => r.CivilizationType), ...matching("LeaderTraits", "TraitType", str(entity.TraitType)).map((r) => r.LeaderType));
    }
    if (spec) {
      const yieldTables = [`${template}_YieldChanges`, ...(template === "Building" ? ["Building_YieldsPerEra"] : [])];
      for (const table of yieldTables) for (const row of matching(table, spec[1], id)) {
        const y = one("Yields", "YieldType", row.YieldType);
        if (y && Number(row.YieldChange)) stats.push({ label: str(y.Name), value: `${Number(row.YieldChange) > 0 ? "+" : ""}${row.YieldChange}`, icon: str(y.IconString) });
      }
    }
  }
  if (template === "Unit") {
    addRelation("upgradesTo", ...matching("UnitUpgrades", "Unit", id).map((r) => r.UpgradeUnit));
    addRelation("upgradesFrom", ...matching("UnitUpgrades", "UpgradeUnit", id).map((r) => r.Unit));
    addRelation("replaces", ...matching("UnitReplaces", "CivUniqueUnitType", id).map((r) => r.ReplacesUnitType));
    addRelation("replacedBy", ...matching("UnitReplaces", "ReplacesUnitType", id).map((r) => r.CivUniqueUnitType));
    addRelation("building", ...matching("Unit_BuildingPrereqs", "Unit", id).map((r) => r.PrereqBuilding));
    addRelation("improvements", ...matching("Improvement_ValidBuildUnits", "UnitType", id).map((r) => r.ImprovementType));
  }
  if (template === "Building" || template === "District") {
    const table = template === "Building" ? "BuildingReplaces" : "DistrictReplaces";
    const type = template;
    addRelation("replaces", ...matching(table, `CivUnique${type}Type`, id).map((r) => r[`Replaces${type}Type`]));
    addRelation("replacedBy", ...matching(table, `Replaces${type}Type`, id).map((r) => r[`CivUnique${type}Type`]));
    if (template === "Building") addRelation("building", ...matching("BuildingPrereqs", "Building", id).map((r) => r.PrereqBuilding));
  }
  if (template === "Technology" || template === "Civic") {
    const type = template === "Technology" ? "Technology" : "Civic";
    const column = `${type}Type`, prereq = template === "Technology" ? "PrereqTech" : "PrereqCivic";
    addRelation("requires", ...matching(`${type}Prereqs`, template === "Technology" ? "Technology" : "Civic", id).map((r) => r[prereq]));
    addRelation("leadsTo", ...matching(`${type}Prereqs`, prereq, id).map((r) => r[template === "Technology" ? "Technology" : "Civic"]));
    for (const [table, primary] of Object.values(entitySpecs)) addRelation("unlocks", ...matching(table, prereq, id).map((r) => r[primary]));
    for (const boost of matching("Boosts", column, id)) addChapter(template === "Technology" ? "eureka" : "inspiration", str(boost.TriggerDescription));
    for (const quote of matching(`${type}Quotes`, column, id)) addChapter("quotation", str(quote.Quote));
  }
  if (template === "Civilization" || template === "Leader" || template === "CityState") {
    const type = template === "Leader" ? "Leader" : "Civilization";
    const typeField = `${type}Type`;
    const traits = matching(`${type}Traits`, typeField, id);
    for (const association of traits) {
      const trait = one("Traits", "TraitType", association.TraitType);
      const infrastructure = ["Units", "Buildings", "Districts", "Improvements"].some(table => matching(table, "TraitType", str(association.TraitType)).length > 0);
      if (trait?.Description && template !== "Civilization") addChapter(str(trait.Name) || "ability", str(trait.Description));
      if (template === "Civilization" && !infrastructure && trait?.Name && trait.Name !== "NONE" && trait.Description) {
        const firstAbility = !chapters.some(c => c.bodyTitle);
        chapters.push({title:firstAbility ? "LOC_UI_PEDIA_UNIQUE_ABILITY" : "",bodyTitle:str(trait.Name),paragraphs:[str(trait.Description)]});
      }
      for (const table of ["Units", "Buildings", "Districts", "Improvements"]) {
        const keyField = table === "Units" ? "UnitType" : table === "Buildings" ? "BuildingType" : table === "Districts" ? "DistrictType" : "ImprovementType";
        addRelation("uniqueInfrastructure", ...matching(table, "TraitType", str(association.TraitType)).map((r) => r[keyField]));
      }
    }
    if (type === "Civilization") {
      addRelation("leaders", ...matching("CivilizationLeaders", "CivilizationType", id).map((r) => r.LeaderType));
      if (template === "Civilization") {
        const links = (ids: Array<string | number | null>) => [...new Set(ids.map(value => pagesById.get(str(value))).filter((key):key is string => !!key))];
        const unitKeys = related.flatMap(g => g.label === "uniqueInfrastructure" ? g.keys.filter(k => k.startsWith("UNITS/")) : []);
        const infrastructureKeys = related.flatMap(g => g.label === "uniqueInfrastructure" ? g.keys.filter(k => !k.startsWith("UNITS/")) : []);
        const leaderKeys = related.flatMap(g => g.label === "leaders" ? g.keys : []);
        const sections = [
          {title:"LOC_UI_PEDIA_LEADERS",keys:leaderKeys},
          {title:"LOC_UI_PEDIA_SPECIAL_UNITS",keys:unitKeys},
          {title:"LOC_UI_PEDIA_SPECIAL_INFRASTRUCTURE",keys:infrastructureKeys},
        ].filter(s => s.keys.length);
        if (sections.length) nativeSidebar.push({title:"LOC_UI_PEDIA_TRAITS",sections});
        const religions = matching("FavoredReligions", "CivilizationType", id).filter(r => r.LeaderType == null);
        const religionKeys = links(religions.map(r => r.ReligionType));
        if (religionKeys.length) nativeSidebar.push({title:"LOC_UI_PEDIA_PREFERENCES",sections:[{title:"LOC_UI_PEDIA_PREFERRED_RELIGION",keys:religionKeys}]});
        const info = matching("CivilizationInfo", "CivilizationType", id).sort((a,b) => Number(a.SortIndex)-Number(b.SortIndex));
        if (info.length) nativeSidebar.push({title:"LOC_UI_PEDIA_GEOGRAPHY_AND_SOCIAL_DATA",sections:info.map(r => ({title:str(r.Header),paragraphs:[str(r.Caption)]}))});
        related.length = 0;
      } else {
        for (const info of matching("CivilizationInfo", "CivilizationType", id)) addChapter(str(info.Header), str(info.Caption));
      }
    } else {
      addRelation("civilization", ...matching("CivilizationLeaders", "LeaderType", id).map((r) => r.CivilizationType));
      for (const info of matching("LeaderInfo", "LeaderType", id)) addChapter(str(info.Header), str(info.Caption));
      for (const agenda of matching("HistoricalAgendas", "LeaderType", id)) { const row = one("Agendas", "AgendaType", agenda.AgendaType); if (row?.Description) addChapter(str(row.Name), str(row.Description)); }
      for (const quote of matching("LeaderQuotes", "LeaderType", id)) addChapter("quotation", str(quote.Quote));
    }
  }
  if (template === "GreatPerson") {
    for (const field of ["ActionEffectTextOverride", "BirthEffectTextOverride"]) if (entity?.[field]) addChapter("ability", str(entity[field]));
    const modifierRows = [...matching("GreatPersonIndividualActionModifiers", "GreatPersonIndividualType", id), ...matching("GreatPersonIndividualBirthModifiers", "GreatPersonIndividualType", id)];
    for (const modifier of modifierRows) {
      for (const text of matching("ModifierStrings", "ModifierId", str(modifier.ModifierId))) {
        const key = str(text.Text);
        if (!has(key)) continue;
        textArguments[key] = Object.fromEntries(matching("ModifierArguments", "ModifierId", str(modifier.ModifierId)).map((r) => [str(r.Name), str(r.Value)]));
        addChapter("ability", key);
      }
    }
    if (entity?.GreatPersonClassType) {
      const cls = one("GreatPersonClasses", "GreatPersonClassType", entity.GreatPersonClassType);
      if (cls) stats.push({ label: "class", value: str(cls.Name) });
    }
  }
  if (template === "Resource") {
    if (entity?.ResourceClassType) stats.push({ label: "class", value: `LOC_${entity.ResourceClassType}_NAME` });
    addRelation("improvements", ...matching("Improvement_ValidResources", "ResourceType", id).map((r) => r.ImprovementType));
  }
  if (template === "Improvement") {
    addRelation("resources", ...matching("Improvement_ValidResources", "ImprovementType", id).map((r) => r.ResourceType));
    addRelation("terrain", ...matching("Improvement_ValidTerrains", "ImprovementType", id).map((r) => r.TerrainType));
  }
  for (const chapter of matching("CivilopediaPageLayoutChapters", "PageLayoutId", layout).sort((a, b) => Number(a.SortIndex) - Number(b.SortIndex))) {
    const cid = str(chapter.ChapterId);
    const titleOverride = rows("CivilopediaPageChapterHeaders").find((r) => r.SectionId === section && r.PageId === id && r.ChapterId === cid);
    const title = str(titleOverride?.Header) || chapterKey(p, cid, "TITLE") || (cid === "HISTORY" ? "history" : "");
    const paragraphs = rows("CivilopediaPageChapterParagraphs").filter((r) => r.SectionId === section && r.PageId === id && r.ChapterId === cid).sort((a, b) => Number(a.SortIndex) - Number(b.SortIndex)).map((r) => str(r.Paragraph));
    if (paragraphs.length) addChapter(title, ...paragraphs);
    else {
      const body = chapterKey(p, cid, "BODY");
      if (body) addChapter(title, body);
      else { const values: string[] = []; for (let i = 1; i < 200; i++) { const key = chapterKey(p, cid, `PARA_${i}`); if (!key) break; values.push(key); } addChapter(title, ...values); }
    }
  }
  const entry: GameEntry = { key: `${section}/${id}`, id, section, layout: template, name: pageTextKey(p, "TAB_NAME") || str(p.Name) || id, group: p.PageGroupId ? `${section}/${p.PageGroupId}` : null, prefix: p.TextKeyPrefix ? str(p.TextKeyPrefix) : null, sort: Number(p.SortIndex) || 0, chapters, stats, related, textArguments, ...(nativeSidebar.length ? {nativeSidebar} : {}) };
  if (!chapters.length && !stats.length && !related.length) missingContent.push(entry.key);
  applyNativeLayout(entry,{rows,one,matching,pagesById,has});
  entries.push(entry);
}
if (new Set(entries.map((e) => e.key)).size !== entries.length) throw new Error("Duplicate section/page identity in snapshot");
const nativeSources:Record<string,{path:string;sha256:string}>={};
const nativePortraits: Record<string, NativePortrait> = {};
const nativeExpressions = captureNativeFacts(db, assets, entries, english, ruleset, nativeSources,
  nativePortraits);
addPromotionLinks(db,entries,nativeExpressions);
writeFileSync(path.join(inputRoot, 'native-portraits.json'), JSON.stringify(nativePortraits));
const researchAudit=auditResearchFacts(db,entries);
if(researchAudit.mismatches.length)throw new Error('Research facts do not match database relationships: '+JSON.stringify(researchAudit.mismatches));
writeFileSync(path.join(auditRoot, 'research-facts-audit.json'),JSON.stringify(researchAudit,null,2)+'\n');
writeFileSync(path.join(inputRoot, 'native-fact-expressions.json'), JSON.stringify(nativeExpressions));
const hash = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const translationRows = ruleset === 'standard'
  ? Number(loc.prepare("SELECT count(*) AS n FROM LocalizedText").get()?.n)
  : [...translations.values()].reduce((count, locale) => count + Object.keys(locale).length, 0);
const content: ContentData = { schemaVersion: 1, ruleset, locales, sections, groups, groupOrder, entries, snapshot: { importedAt: new Date().toISOString(), gameplayHash: hash(dbFile), localizationHash: hash(locFile), pageCount: entries.length, translationRows, sourceRuleset: sourceRulesets[ruleset]! } };
if(provenance)writeFileSync(path.join(inputRoot, 'capture-provenance.json'),JSON.stringify({status:'experimental-not-publishable',capture:provenance,nativeSources,limitations:['Native source overlay is ruleset-based; mode and third-party UI overrides are not supported.','Expansion prose, facts and artwork require in-game validation.']},null,2)+'\n');
writeFileSync(path.join(inputRoot, 'content.json'), JSON.stringify(content));
const coverage: Record<string, { missingNames: string[]; emptyTranslations: number }> = {};
const referencedKeys = new Set<string>();
function collectTextKeys(value: unknown): void {
  if (typeof value === 'string') {
    const expression = nativeExpressions[value];
    if (expression) collectTextKeys(expression.expressions);
    else if (/^LOC_[A-Z0-9_]+$/iu.test(value)) referencedKeys.add(value);
    for (const match of value.matchAll(/\{(LOC_\w+)(?=[:}]|\s*<<)/gu)) referencedKeys.add(match[1]!);
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach(collectTextKeys);
  }
}
if (output) {
  collectTextKeys([sections, groups]);
  for (const entry of entries) {
    collectTextKeys([entry.name, entry.chapters, entry.quotes, entry.stats, entry.nativeSidebar, entry.textArguments]);
  }
  referencedKeys.add('LOC_UI_PEDIA_TITLE');
}
const requiredKeys = [...referencedKeys].sort();
const missingReferencedKeys: Record<string, string[]> = {};
for (const locale of locales) {
  const trans = translations.get(locale.id)!;
  if (requiredKeys.length) missingReferencedKeys[locale.id] = requiredKeys.filter(key => !trans[key]?.Text?.trim());
  const t = makeLocalizer(trans, english);
  const collator = new Intl.Collator(locale.slug);
  const catalog = entries.map((e) => ({ ruleset, locale: locale.id, sectionId: e.section, pageId: e.id, name: plainCivText(t(e.name)).startsWith("LOC_") ? readableKey(e.id.replace(/^(LEADER|UNIT|BUILDING)_/u, "")) : plainCivText(t(e.name)), group: e.group, sort: e.sort })).sort((a, b) => a.sort - b.sort || collator.compare(a.name, b.name));
  coverage[locale.id] = { missingNames: entries.filter((e) => e.name.startsWith("LOC_") && !trans[e.name]?.Text).map((e) => e.key), emptyTranslations: Object.values(trans).filter((r) => !r.Text).length };
  writeFileSync(path.join(catalogRoot, `${ruleset}-${locale.id}.json`), JSON.stringify(catalog));
}
if (requiredKeys.length) {
  writeFileSync(path.join(inputRoot, 'localization-coverage.json'), JSON.stringify({
    referencedKeyCount: requiredKeys.length,
    referencedKeys: requiredKeys,
    missingReferencedKeys,
    limitations: ['Counts direct keys, embedded keys in exported fields and native expression arguments. It cannot detect prose omitted before export or evaluate grammar and in-game parity.'],
  }, null, 2) + '\n');
}
writeFileSync(path.join(auditRoot, 'import-report.json'), JSON.stringify({ snapshot: content.snapshot, locales: coverage, entriesWithoutContent: missingContent, limitations: [ruleset==='standard'?"Only the current Standard snapshot is available.":"Experimental expansion candidate; localization, native prose and artwork require validation before publication.", "The formatter currently selects the first grammatical form. Full language-specific Civ grammar is not emulated.", "Facts use static base values; player modifiers and hidden/randomized technology trees are not emulated."] }, null, 2));
// Retain metadata inside portable candidate exports only; Solid does not read it.
if (output) {
  writeFileSync(path.join(root, 'public/data/languages.json'), JSON.stringify(locales));
  writeFileSync(path.join(inputRoot, 'shell.json'), JSON.stringify({locales, groups: Object.fromEntries(locales.map(l=> {const t = makeLocalizer(translations.get(l.id)!, english); return [l.id, Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,t(v)]))];})), sections: Object.fromEntries(locales.map(l => { const t = makeLocalizer(translations.get(l.id)!, english); return [l.id, sections.map(s => ({id:s.id, title:t(s.name), symbol:s.symbol, count:entries.filter(e=>e.section===s.id).length}))]; }))}));
}
db.exec("COMMIT"); loc.exec("COMMIT"); db.close(); loc.close();
if(output)writeFileSync(path.join(root,'candidate-status.json'),JSON.stringify({status:'extracted-unverified',ruleset,publishable:false,pageCount:entries.length,nativeFactPages:entries.filter(e=>e.nativeLayout).length,researchAuditMismatches:researchAudit.mismatches.length,missingNamesByLocale:Object.fromEntries(Object.entries(coverage).map(([locale,value])=>[locale,value.missingNames.length])),blockers:['Verify profile settings and applied native sources.', ruleset === 'standard' ? 'Review localization coverage and representative pages.' : 'Verify replayed localization, expansion prose and artwork in game.']},null,2)+'\n');
console.log(`Imported ${entries.length} entries, ${sections.length} sections, ${locales.length} languages, and ${translationRows} translation rows.`);
console.log(`Entries without prose, statistics, or relationships: ${missingContent.length}. See ${path.join(auditRoot, "import-report.json")}.`);
