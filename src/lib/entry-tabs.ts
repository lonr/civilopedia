import { copyRef, entryKey, type EntryRef, type NamedEntry } from "./entries.ts";

export interface EntryTab {
  id: string;
  entry: EntryRef;
  /** Last known localized name, sufficient to draw restored inactive tabs. */
  title: string;
}

export interface EntryWorkspace {
  schemaVersion: 1;
  tabs: EntryTab[];
  activeTabId: string | null;
}

export function emptyWorkspace(): EntryWorkspace {
  return { schemaVersion: 1, tabs: [], activeTabId: null };
}

/** Clicking a result opens a tab; opening the same contextual entry focuses it. */
export function openEntry(
  workspace: EntryWorkspace,
  entry: NamedEntry,
): EntryWorkspace {
  const id = entryKey(entry);
  const tab: EntryTab = { id, entry: copyRef(entry), title: entry.name };
  const existing = workspace.tabs.findIndex((candidate) => candidate.id === id);
  const tabs = [...workspace.tabs];
  if (existing < 0) tabs.push(tab);
  else tabs[existing] = tab;
  return { schemaVersion: 1, tabs, activeTabId: id };
}

export function activateTab(
  workspace: EntryWorkspace,
  id: string,
): EntryWorkspace {
  if (!workspace.tabs.some((tab) => tab.id === id)) return workspace;
  return { ...workspace, activeTabId: id };
}

/** Closing the active tab selects its right neighbor, then its left neighbor. */
export function closeTab(
  workspace: EntryWorkspace,
  id: string,
): EntryWorkspace {
  const index = workspace.tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return workspace;
  const tabs = workspace.tabs.filter((tab) => tab.id !== id);
  const activeTabId =
    workspace.activeTabId === id
      ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? null)
      : workspace.activeTabId;
  return { schemaVersion: 1, tabs, activeTabId };
}

export function activeEntry(workspace: EntryWorkspace): EntryRef | undefined {
  return workspace.tabs.find((tab) => tab.id === workspace.activeTabId)?.entry;
}

export interface CatalogCheck {
  tab: EntryTab;
  available: boolean;
}

/** Check against a freshly loaded catalog without silently discarding saved tabs.
 * An unavailable entry can show an explanation and an explicit Close action.
 */
export function checkTabs(
  workspace: EntryWorkspace,
  entries: readonly NamedEntry[],
): CatalogCheck[] {
  const keys = new Set(entries.map(entryKey));
  return workspace.tabs.map((tab) => ({ tab, available: keys.has(tab.id) }));
}
