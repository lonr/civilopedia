/** V's native text references and positional arguments; build-time text only. */
type Row = { text: string; gender?: string; plurality?: string };
export type Civ5Expression = string | { key: string; args: (string | number)[] };
export function civ5Localizer(rows: Record<string, Row>, english: Record<string, Row>, locale: string, expressions: Record<string, Exclude<Civ5Expression, string>> = {}) {
  const missing = new Set<string>(), fallback = new Set<string>();
  const t = (source: Civ5Expression, depth = 0, form = 1): string => {
    const key = typeof source === 'string' ? source : source.key;
    const args = typeof source === 'string' ? [] : source.args;
    if (depth > 12) { missing.add(key); return ''; }
    if (typeof source === 'string' && expressions[key]) return t(expressions[key], depth + 1, form);
    let value = key;
    if (key.startsWith('TXT_KEY_')) {
      if (rows[key]?.text) value = rows[key].text;
      else if (english[key]?.text) { fallback.add(key); value = english[key].text; }
      else { missing.add(key); return ''; }
    }
    // The Japanese Astronomy ability duplicates a city-founding tutorial prompt.
    if (locale === 'ja-JP' && key === 'TXT_KEY_ABLTY_OCEAN_EMBARK_STRING' &&
        value === '{1_Num}箇所の都市を建設した。(目標達成！)') return '乗船したユニットが外海を渡れるようになる。';
    const variant = value.split('|')[form - 1];
    if (variant === undefined) throw new Error(`Missing Civ V form ${form} for ${locale}/${key}`);
    return variant.replace(/\{(TXT_KEY_[\w]+)(?::([^}]+))?\}/g, (_match, nested: string, modifier?: string) => {
      const resolved = t(nested, depth + 1);
      if (modifier?.trim() === 'upper') return resolved.toLocaleUpperCase(locale);
      if (modifier?.trim() === 'lower') return resolved.toLocaleLowerCase(locale);
      return resolved;
    }).replace(/\{@?(\d+)(?:_\w+)?(?:\[(\d+)\])?(?::[^}]+)?\}/g, (match, index: string, requested?: string) => {
      const arg = args[Number(index) - 1];
      return arg === undefined ? match : t(String(arg), depth + 1, Number(requested ?? 1));
    }).replace(/\[ICON_(?:STRENTH|STRENGHT)\]/g, '[ICON_STRENGTH]')
      .replace(/\[ICON_CULURE\]/g, '[ICON_CULTURE]').replace(/\[ICON_RSEARCH\]/g, '[ICON_RESEARCH]')
      .replace(/\[ICON_MOVEMENT\]/g, '[ICON_MOVES]').replace(/\[ICON_BULLET\]/g, '•')
      .replace(/\[(?:NEWINE|NEWLIEN|\+NEWLINE)\]/g, '[NEWLINE]').replace(/\[ENCOLOR\]/g, '[ENDCOLOR]')
      .replace(/\[TAB\]/g, '\u2003').replace(/\[NEWLINE(?=\s)/g, '[NEWLINE]')
      // XML formatting newlines next to explicit game breaks are redundant.
      .replace(/(?:\r\n|[\r\n])(?=[ \t]*\[NEWLINE\])/gi, '')
      .replace(/\[ICON_PEACE(?![\w\]])/g, '[ICON_PEACE]')
      .replace(/\[(?:LINK(?:[=:][^\]]*)?|[\\/]+LINK|END ?LINK)\]/gi, '');
  };
  return { t, missing, fallback };
}
