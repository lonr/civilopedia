import { entryKey, type EntryRef } from "./entries.ts";
import { emptyWorkspace, type EntryTab, type EntryWorkspace } from "./entry-tabs.ts";

export const TAB_STORAGE_KEY = "civilopedia.entry-tabs.v1";

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RestoreResult {
  workspace: EntryWorkspace;
  warning?: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 4096;
}

export function parseWorkspace(raw: string): EntryWorkspace {
  const value: unknown = JSON.parse(raw);
  if (
    !isObject(value) ||
    value.schemaVersion !== 1 ||
    !Array.isArray(value.tabs) ||
    !(value.activeTabId === null || typeof value.activeTabId === "string")
  ) {
    throw new Error("Unsupported or invalid saved tabs");
  }
  const tabs: EntryTab[] = [];
  const seen = new Set<string>();
  for (const item of value.tabs) {
    if (
      !isObject(item) ||
      !isString(item.id) ||
      !isString(item.title) ||
      !isObject(item.entry)
    ) {
      throw new Error("Invalid saved entry tab");
    }
    const { ruleset, locale, sectionId, pageId } = item.entry;
    if (![ruleset, locale, sectionId, pageId].every(isString)) {
      throw new Error("Invalid saved entry reference");
    }
    const entry: EntryRef = {
      ruleset: ruleset as string,
      locale: locale as string,
      sectionId: sectionId as string,
      pageId: pageId as string,
    };
    if (item.id !== entryKey(entry)) throw new Error("Saved tab identity mismatch");
    if (!seen.has(item.id)) {
      seen.add(item.id);
      tabs.push({ id: item.id, title: item.title, entry });
    }
  }
  const activeTabId =
    typeof value.activeTabId === "string" && seen.has(value.activeTabId)
      ? value.activeTabId
      : (tabs[0]?.id ?? null);
  return { schemaVersion: 1, tabs, activeTabId };
}

/** Call after browser hydration; server rendering must not access localStorage. */
export function restoreTabs(storage: StoragePort): RestoreResult {
  try {
    const raw = storage.getItem(TAB_STORAGE_KEY);
    return { workspace: raw === null ? emptyWorkspace() : parseWorkspace(raw) };
  } catch {
    // Preserve the original stored bytes for recovery; do not clear the key.
    return {
      workspace: emptyWorkspace(),
      warning: "Saved tabs could not be restored. Browser storage may be unavailable or contain incompatible data.",
    };
  }
}

/** The UI must surface save failures rather than claim that tabs were persisted. */
export function persistTabs(
  storage: StoragePort,
  workspace: EntryWorkspace,
): { saved: true } | { saved: false; warning: string } {
  try {
    storage.setItem(TAB_STORAGE_KEY, JSON.stringify(workspace));
    return { saved: true };
  } catch {
    return {
      saved: false,
      warning: "Tabs are available for this session, but could not be saved in this browser.",
    };
  }
}
