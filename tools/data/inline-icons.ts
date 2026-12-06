import type { Article } from '../../src/app/model.ts';

/** Reject incomplete extraction instead of shipping guessed icon substitutes. */
export function assertInlineIcons(article: Article, context: string): void {
  for (const match of JSON.stringify({ ...article, icons: {} }).matchAll(/\[(ICON_[\w]+|icon:[\w]+)\]/gi)) {
    if (!article.icons[match[1].toUpperCase()]) throw new Error(`Missing inline artwork: ${context}: ${match[1]}`);
  }
}
