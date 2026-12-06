import type { TranslationRow } from "./content-types.ts";

/** Raw forms are preserved in the build-only translation sources. This renderer selects the
 * first grammatical form unless an explicit numeric form suffix is present.
 * It never evaluates game text as HTML or JavaScript.
 */
export function makeLocalizer(rows: Record<string, TranslationRow>, fallback: Record<string, TranslationRow> = {}, locale='en-US') {
  return function localize(source: string | null | undefined, args: Array<string | number> = [], depth = 0): string {
    if (!source) return "";
    if (depth > 12) return source;
    let raw = rows[source]?.Text ?? fallback[source]?.Text ?? source;
    raw = raw.replace(/\{(LOC_\w+)\s*<<\s*\{(LOC_\w+)\}\s*\}/gu,
      (_match, key: string, argument: string) => localize(key, [argument], depth + 1));
    raw = raw.replace(/\{(LOC_[\w]+)(?::([^}]+))?\}/gu, (_match, key: string, modifier: string | undefined) => {
      let text = localize(key, [], depth + 1);
      if (modifier?.trim() === "upper") text = text.toLocaleUpperCase();
      if (modifier?.trim() === "lower") text = text.toLocaleLowerCase();
      return text;
    });
    raw = raw.replace(/\{(\d+)(?:_[\w]+)?\s*(?::\s*)?([^}]*)\}/gu, (match, index: string, modifier: string | undefined) => {
      const value = args[Number(index) - 1];
      if (value === undefined) return match;
      const resolved = localize(String(value), [], depth + 1);
      if (modifier?.trim().startsWith('plural ')) {
        const choices=modifier.trim().slice(7).split(';').map(s=>s.trim().split('?'));
        const category=new Intl.PluralRules(locale).select(Number(value));
        return choices.find(([k])=>k===String(value))?.[1]??choices.find(([k])=>k===category)?.[1]??choices.find(([k])=>k==='other')?.[1]??resolved;
      }
      if (modifier?.trim().startsWith('number') || modifier?.includes('+#')) {
        const number=Number(value);
        if(Number.isFinite(number))return new Intl.NumberFormat(locale,{signDisplay:modifier.includes('+#')?'exceptZero':'auto',maximumFractionDigits:2}).format(number);
      }
      const form = modifier?.match(/^\s*(\d+)\s*$/u);
      return form ? (resolved.split("|")[Number(form[1])] ?? resolved.split("|")[0] ?? resolved) : resolved;
    });
    // Forms occur in names and substitution values, not as searchable synonyms.
    return raw.split("|")[0] ?? raw;
  };
}

export function plainCivText(text: string): string {
  return text.replace(/\[NEWLINE\]/gu, " ").replace(/\[(?:ICON_[^\]]+|COLOR[^\]]*|ENDCOLOR|BULLET)\]/gu, " ").replace(/\s+/gu, " ").trim();
}

export function readableKey(value: string): string {
  return value.replace(/^LOC_/u, "").replace(/_/gu, " ").toLowerCase().replace(/\b\w/gu, (s) => s.toUpperCase());
}

export function entryText(t: (source: string) => string, entry: {textArguments?: Record<string, Record<string, string>>}, key: string, locale = "en-US"): string {
  const args = entry.textArguments?.[key] ?? {};
  return t(key).replace(/\{([\w]+)\s*(?::\s*([^}]+))?\}/gu, (match, name: string, modifier: string | undefined) => {
    const value = args[name] ?? args[name.replace(/^\d+_/u, "")] ?? (name === "1" ? args.Amount : undefined);
    if (value === undefined) return match;
    if (modifier?.startsWith("plural ")) {
      const choices = modifier.slice(7).split(";").map(s => s.trim().split("?"));
      const number = Number(value);
      const category = new Intl.PluralRules(locale).select(number);
      return choices.find(([k]) => k === String(number))?.[1] ?? choices.find(([k]) => k === category)?.[1] ?? choices.find(([k]) => k === "other")?.[1] ?? value;
    }
    if (modifier?.startsWith("number")) return new Intl.NumberFormat(locale).format(Number(value));
    return t(value);
  });
}
