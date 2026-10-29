import assert from "node:assert/strict";
import test from "node:test";
import { entryHref, entryKey, type NamedEntry } from "../src/lib/entries.ts";
import { createNameSearch, normalizeName } from "../src/lib/name-search.ts";
import { activateTab, activeEntry, checkTabs, closeTab, emptyWorkspace, openEntry } from "../src/lib/entry-tabs.ts";
import { parseWorkspace, persistTabs, restoreTabs, TAB_STORAGE_KEY, type StoragePort } from "../src/lib/tab-storage.ts";

const context = { ruleset: "standard", locale: "en_US" };
function entry(pageId: string, name: string, extra: Partial<NamedEntry> = {}): NamedEntry {
  return { ...context, sectionId: "UNITS", pageId, name, ...extra };
}
const warrior = entry("UNIT_WARRIOR", "Warrior");
const archer = entry("UNIT_ARCHER", "Archer");
const builder = entry("UNIT_BUILDER", "Builder");

function memoryStorage(): StoragePort & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  };
}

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

test("blank queries return no results and do not open tabs", () => {
  const search = createNameSearch([warrior], context);
  assert.deepEqual(search(" \t\n"), []);
  assert.deepEqual(search(""), []);
  assert.equal(emptyWorkspace().tabs.length, 0);
});

test("names retain punctuation and accents; misspellings are not expanded", () => {
  const search = createNameSearch([entry("A", "Château"), entry("B", "Queen's Bibliothèque")], context);
  assert.equal(search("chateau").length, 0);
  assert.equal(search("château").length, 1);
  assert.equal(search("queen's").length, 1);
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

test("opening results creates persistent entry tabs, not query tabs", () => {
  const first = openEntry(emptyWorkspace(), warrior);
  const second = openEntry(first, archer);
  assert.equal(first.tabs.length, 1);
  assert.equal(second.tabs.length, 2);
  assert.deepEqual(activeEntry(second), {
    ruleset: "standard", locale: "en_US", sectionId: "UNITS", pageId: "UNIT_ARCHER",
  });
});

test("reopening an entry activates its existing tab and refreshes its title", () => {
  const initial = openEntry(openEntry(emptyWorkspace(), warrior), archer);
  const result = openEntry(initial, { ...warrior, name: "Updated Warrior" });
  assert.equal(result.tabs.length, 2);
  assert.equal(result.activeTabId, entryKey(warrior));
  assert.equal(result.tabs[0]?.title, "Updated Warrior");
});

test("tabs preserve each entry's ruleset and language", () => {
  let state = openEntry(emptyWorkspace(), warrior);
  state = openEntry(state, { ...warrior, locale: "zh_Hans_CN", name: "勇士" });
  state = openEntry(state, { ...warrior, ruleset: "gathering-storm" });
  assert.equal(state.tabs.length, 3);
});

test("closing the active tab focuses the right neighbor, then the left", () => {
  let state = openEntry(openEntry(openEntry(emptyWorkspace(), warrior), archer), builder);
  state = activateTab(state, entryKey(archer));
  state = closeTab(state, entryKey(archer));
  assert.equal(state.activeTabId, entryKey(builder));
  state = closeTab(state, entryKey(builder));
  assert.equal(state.activeTabId, entryKey(warrior));
  state = closeTab(state, entryKey(warrior));
  assert.deepEqual(state, emptyWorkspace());
});

test("closing an inactive tab preserves the active entry", () => {
  const state = openEntry(openEntry(emptyWorkspace(), warrior), archer);
  assert.equal(closeTab(state, entryKey(warrior)).activeTabId, entryKey(archer));
  assert.equal(closeTab(state, "missing"), state);
  assert.equal(activateTab(state, "missing"), state);
});

test("storage restores tab order, labels, active tab, and entry context", () => {
  const storage = memoryStorage();
  const state = openEntry(openEntry(emptyWorkspace(), warrior), archer);
  assert.deepEqual(persistTabs(storage, state), { saved: true });
  assert.deepEqual(restoreTabs(storage), { workspace: state });
});

test("new browser storage starts with an empty workspace", () => {
  assert.deepEqual(restoreTabs(memoryStorage()), { workspace: emptyWorkspace() });
});

test("invalid saved state produces a warning and preserves stored bytes", () => {
  const storage = memoryStorage();
  storage.setItem(TAB_STORAGE_KEY, "{bad json");
  const result = restoreTabs(storage);
  assert.ok(result.warning);
  assert.deepEqual(result.workspace, emptyWorkspace());
  assert.equal(storage.getItem(TAB_STORAGE_KEY), "{bad json");
  assert.throws(() => parseWorkspace('{"schemaVersion":2,"tabs":[],"activeTabId":null}'));
});

test("restoration rejects mismatched identities and repairs a missing active tab", () => {
  const state = openEntry(emptyWorkspace(), warrior);
  const repaired = parseWorkspace(JSON.stringify({ ...state, activeTabId: "missing" }));
  assert.equal(repaired.activeTabId, entryKey(warrior));
  const invalid = { ...state, tabs: [{ ...state.tabs[0], id: "wrong" }] };
  assert.throws(() => parseWorkspace(JSON.stringify(invalid)), /identity mismatch/);
});

test("blocked storage and quota errors are explicit", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("quota"); } };
  assert.ok(restoreTabs(blocked).warning);
  assert.equal(persistTabs(blocked, emptyWorkspace()).saved, false);
});

test("removed catalog entries are flagged without silently closing saved tabs", () => {
  const state = openEntry(openEntry(emptyWorkspace(), warrior), archer);
  const checked = checkTabs(state, [archer]);
  assert.deepEqual(checked.map((row) => row.available), [false, true]);
  assert.equal(state.tabs.length, 2);
});

test("entry URLs use clean paths with escaped segments", () => {
  assert.equal(entryHref(warrior), "/en-US/standard/UNITS/UNIT_WARRIOR/");
  assert.equal(entryHref({ ...warrior, pageId: "entry/name#test" }), "/en-US/standard/UNITS/entry%2Fname%23test/");
});
