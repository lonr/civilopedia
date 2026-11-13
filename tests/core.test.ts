import assert from "node:assert/strict";
import test from "node:test";
import { entryHref, type NamedEntry } from "../src/lib/entries.ts";
import { createNameSearch, normalizeName } from "../src/lib/name-search.ts";

const context = { ruleset: "standard", locale: "en_US" };
function entry(pageId: string, name: string, extra: Partial<NamedEntry> = {}): NamedEntry {
  return { ...context, sectionId: "UNITS", pageId, name, ...extra };
}
const warrior = entry("UNIT_WARRIOR", "Warrior");
const archer = entry("UNIT_ARCHER", "Archer");

test("search only examines names, never descriptions or identifiers", () => {
  const records = [{ ...archer, description: "A warrior with ranged strength" }, warrior];
  const search = createNameSearch(records, context);
  assert.deepEqual(search("warrior").map((r) => r.entry.pageId), ["UNIT_WARRIOR"]);
  assert.deepEqual(search("UNIT_ARCHER"), []);
  assert.deepEqual(search("ranged strength"), []);
});

test("exact, prefix, and substring results have deterministic priority", () => {
  const search = createNameSearch([
    entry("A", "Eagle Warrior"), entry("B", "Warrior Monk"), warrior,
  ], context);
  assert.deepEqual(search("Warrior").map((r) => [r.entry.name, r.match]), [
    ["Warrior", "exact"], ["Warrior Monk", "prefix"], ["Eagle Warrior", "substring"],
  ]);
});

test("matching handles capitalization, whitespace, and compatibility width", () => {
  assert.equal(normalizeName("  ＷＡＲＲＩＯＲ  ", "en_US"), "warrior");
  const search = createNameSearch([entry("A", "Eagle   Warrior")], context);
  assert.equal(search("  EAGLE WARRIOR  ").length, 1);
});

test("blank queries return no results", () => {
  const search = createNameSearch([warrior], context);
  assert.deepEqual(search(" \t\n"), []);
  assert.deepEqual(search(""), []);
});

test("names retain punctuation and accents; misspellings are not expanded", () => {
  const search = createNameSearch([entry("A", "Château"), entry("B", "Queen's Bibliothèque")], context);
  assert.equal(search("chateau").length, 0);
  assert.equal(search("château").length, 1);
  assert.equal(search("queen's").length, 1);
  assert.equal(search("queen’s").length, 1);
  assert.equal(search("bibliothque").length, 0);
});

test("Chinese name substring matching needs no word tokenizer", () => {
  const locale = "zh_Hans_CN";
  const search = createNameSearch([
    entry("A", "勇士", { locale }), entry("B", "雄鹰战士", { locale }),
  ], { ruleset: "standard", locale });
  assert.equal(search("鹰战")[0]?.entry.name, "雄鹰战士");
  assert.deepEqual(search("yongshi"), []);
});

test("case folding respects the selected language", () => {
  assert.equal(normalizeName("İSTANBUL", "tr_TR"), "istanbul");
  assert.equal(normalizeName("TEST", "not-a-valid-locale-123456789"), "test");
});

test("search isolates ruleset and locale", () => {
  const search = createNameSearch([
    warrior, entry("UNIT_WARRIOR", "Warrior", { ruleset: "gathering-storm" }),
    entry("UNIT_WARRIOR", "勇士", { locale: "zh_Hans_CN" }),
  ], context);
  assert.equal(search("warrior").length, 1);
  assert.equal(search("勇士").length, 0);
});

test("same-name entries in different sections remain distinct", () => {
  const a = entry("INTRO", "Introduction", { sectionId: "UNITS" });
  const b = entry("INTRO", "Introduction", { sectionId: "BUILDINGS" });
  assert.equal(createNameSearch([a, b], context)("intro").length, 2);
  assert.throws(() => createNameSearch([a, a], context), /Duplicate/);
});

test("search index snapshots its input", () => {
  const original = { ...warrior };
  const search = createNameSearch([original], context);
  original.name = "Changed";
  assert.equal(search("warrior")[0]?.entry.name, "Warrior");
  assert.deepEqual(search("changed"), []);
});

test("entry URLs use clean paths with escaped segments", () => {
  assert.equal(entryHref(warrior), "/en-US/standard/UNITS/UNIT_WARRIOR/");
  assert.equal(entryHref({ ...warrior, pageId: "entry/name#test" }), "/en-US/standard/UNITS/entry%2Fname%23test/");
});
