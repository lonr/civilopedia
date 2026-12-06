import type { Game } from '../app/model.ts';

export type Inline =
  | { kind: 'text'; text: string; bold: boolean; italic: boolean }
  | { kind: 'icon'; name: string }
  | { kind: 'break' };
export type TextBlock = { kind: 'paragraph'; children: Inline[] } | { kind: 'list'; items: TextBlock[][] };
type ListBlock = Extract<TextBlock, { kind: 'list' }>;
const boundaryWhitespace = (node: Inline) => node.kind === 'break' || node.kind === 'text' && !node.text.trim();

// VI bullets are also used inline. Only a marker at the start of a source line
// is structural; ordinary newlines in V do not imply a list.
function legacyLists(text: string): string {
  let inList = false;
  const result = text.split(/\[NEWLINE\]|\r\n|[\r\n]/i).map(line => {
    const bullet = /^\s*(?:\[ICON_BULLET\]|\[BULLET\]|•)\s*/i.exec(line);
    if (bullet) {
      const prefix = inList ? '' : '[BLIST]';
      inList = true;
      return prefix + '[LI]' + line.slice(bullet[0].length);
    }
    if (!inList) return line;
    inList = false;
    return '[/LIST]' + line;
  }).join('[NEWLINE]');
  return result + (inList ? '[/LIST]' : '');
}

/** A deliberately limited, safe game-markup reader. Unknown brackets are prose,
 * never HTML. Localization and argument substitution happen before this layer.
 */
export function parseRichText(source: string, game?: Game, lists = true): TextBlock[] {
  const root: TextBlock[] = [];
  const stack: { list: ListBlock; parent: TextBlock[] }[] = [];
  let blocks = root;
  let line: Inline[] = [];
  let bold = 0, italic = 0;
  const flush = () => {
    // Source newlines/indentation around structural boundaries are not content.
    while (line.length && boundaryWhitespace(line[0])) line.shift();
    while (line.length && boundaryWhitespace(line.at(-1)!)) line.pop();
    if (line.length) {
      const frame = stack.at(-1);
      // Recover text before the first [LI] instead of silently dropping it.
      if (frame && !frame.list.items.includes(blocks)) frame.list.items.push(blocks);
      blocks.push({ kind: 'paragraph', children: line });
    }
    line = [];
  };
  const startItem = () => {
    flush();
    const frame = stack.at(-1);
    if (frame) { blocks = []; frame.list.items.push(blocks); }
  };
  const text = game === '6' && lists ? legacyLists(source) : source;
  for (const part of text.split(/(\[[^\]\r\n]*\]|\r\n|[\r\n])/g)) {
    if (!part) continue;
    const tag = part.toUpperCase();
    if (lists && (game === '7' || game === '6')) {
      if (tag === '[BLIST]' || tag === '[LIST]') {
        flush();
        // Recover a nested list without an explicit parent item.
        const outer = stack.at(-1);
        if (outer && !outer.list.items.length) { blocks = []; outer.list.items.push(blocks); }
        const list: ListBlock = { kind: 'list', items: [] };
        blocks.push(list); stack.push({ list, parent: blocks });
        blocks = [];
        continue;
      }
      if (tag === '[LI]') {
        // Orphan item markers are recovered as a new list.
        if (!stack.length) {
          flush();
          const list: ListBlock = { kind: 'list', items: [] };
          blocks.push(list); stack.push({ list, parent: blocks });
          blocks = [];
        }
        startItem(); continue;
      }
      if (tag === '[/LIST]' || tag === '[/BLIST]') {
        if (stack.length) { flush(); blocks = stack.pop()!.parent; }
        continue;
      }
      if (tag === '[/LI]') { flush(); continue; }
    }
    if (tag === '[B]') { bold++; continue; }
    if (tag === '[/B]') { bold = Math.max(0, bold - 1); continue; }
    if (tag === '[I]') { italic++; continue; }
    if (tag === '[/I]') { italic = Math.max(0, italic - 1); continue; }
    if (/^(?:\[(?:NEWLINE|N|BR)\]|\r\n|[\r\n])$/.test(tag)) { line.push({ kind: 'break' }); continue; }
    const icon = /^\[(ICON_[\w]+|icon:[\w]+)\]$/i.exec(part)?.[1];
    if (icon) { line.push({ kind: 'icon', name: icon }); continue; }
    if (/^\[(?:\/?(?:color|link|tip|u)(?::[^\]]*)?|COLOR[^\]]*|ENDCOLOR|ENDLINK)\]$/i.test(part)) continue;
    // Inline-only contexts cannot contain blocks; preserve a readable fallback.
    if (!lists && /^\[\/?(?:BLIST|LIST|LI)\]$/.test(tag)) {
      if (tag === '[LI]') { line.push({ kind: 'break' }, { kind: 'text', text: '• ', bold: !!bold, italic: !!italic }); }
      continue;
    }
    line.push({ kind: 'text', text: tag === '[BULLET]' ? '• ' : part, bold: !!bold, italic: !!italic });
  }
  flush();
  return root;
}
