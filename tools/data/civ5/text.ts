/** V's native text references and positional arguments; build-time text only. */
type Row = { text: string; gender?: string; plurality?: string };
export type Civ5Expression = string | { key: string; args: (string | number)[] };
export function civ5Localizer(rows: Record<string, Row>, english: Record<string, Row>, locale: string, expressions: Record<string, Exclude<Civ5Expression, string>> = {}) {
  const missing = new Set<string>(), fallback = new Set<string>();
  const t = (source: Civ5Expression, depth = 0): string => {
    const key = typeof source === 'string' ? source : source.key;
    const args = typeof source === 'string' ? [] : source.args;
    if (depth > 12) { missing.add(key); return ''; }
    if (typeof source === 'string' && expressions[key]) return t(expressions[key], depth + 1);
    let value = key;
    if (key.startsWith('TXT_KEY_')) {
      if (rows[key]?.text) value = rows[key].text;
      else if (english[key]?.text) { fallback.add(key); value = english[key].text; }
      else { missing.add(key); return ''; }
    }
    return value.replace(/\{(TXT_KEY_[\w]+)(?::([^}]+))?\}/g, (_match, nested: string, modifier?: string) => {
      const resolved = t(nested, depth + 1);
      if (modifier?.trim() === 'upper') return resolved.toLocaleUpperCase(locale);
      if (modifier?.trim() === 'lower') return resolved.toLocaleLowerCase(locale);
      return resolved;
    }).replace(/\{@?(\d+)(?:_\w+)?(?::[^}]+)?\}/g, (match, index: string) => args[Number(index) - 1] === undefined ? match : t(String(args[Number(index) - 1]), depth + 1))
      .split('|')[0].replace(/\[TAB\]/g, '\u2003').replace(/\[NEWLINE(?=\s)/g, '[NEWLINE]')
      // XML formatting newlines next to explicit game breaks are redundant.
      .replace(/(?:\r\n|[\r\n])(?=[ \t]*\[NEWLINE\])/gi, '')
      .replace(/\[ICON_PEACE(?![\w\]])/g, '[ICON_PEACE]')
      .replace(/\[(?:LINK(?:=|:)[^\]]*|[\\/]+LINK|ENDLINK)\]/gi, '');
  };
  return { t, missing, fallback };
}
