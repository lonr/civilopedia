import type { Catalog } from './model.ts';

type Section = Catalog['sections'][number];

// Store only the article stride. Each locale uses its own catalog order, and
// actual compressed group sizes can vary with the length of each article.
export function chapterGroupSize(count: number, gzipBytes: number): number | undefined {
  if (gzipBytes <= 48 * 1024 || count < 2) return;
  const groups = Math.ceil(gzipBytes / (16 * 1024));
  return Math.ceil(count / groups);
}

function filename(section: Section, group: number): string {
  return section.groupSize ? `${section.id}.${group}.json` : `${section.id}.json`;
}

export function chapterFiles(section: Section): string[] {
  const length = section.groupSize ? Math.ceil(section.count / section.groupSize) : 1;
  return Array.from({ length }, (_, group) => filename(section, group));
}

export function articleFile(section: Section, path: string): string | undefined {
  // The sliced catalog in the HTML does not preserve absolute item indices.
  if (section.items.length !== section.count) return;
  const index = section.items.findIndex(item => item.path === path);
  if (index < 0) return;
  return filename(section, section.groupSize ? Math.floor(index / section.groupSize) : 0);
}
