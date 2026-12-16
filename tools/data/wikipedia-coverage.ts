import type { Game } from '../../src/app/model.ts';
import { loadDatasets } from './load.ts';

const reports = new Map<Game, {
  all: Map<string, boolean>;
  leaders: Map<string, boolean>;
  wonders: Map<string, boolean>;
}>();
const allEntries = process.argv.includes('--all');

for (const { game, catalogs, articles } of await loadDatasets()) {
  const report = reports.get(game) ?? { all: new Map(), leaders: new Map(), wonders: new Map() };
  reports.set(game, report);
  const english = catalogs.findIndex(catalog => catalog.locale === 'en-US');
  for (const article of articles[english].values()) {
    const articleId = article.path.split('/')[1];
    if (!articleId || articleId === 'intro' || articleId.endsWith('-intro') || article.identity.startsWith('FrontPage/')) continue;
    report.all.set(article.identity, Boolean(article.wikipedia));
    const leader = /^(?:Leader|Leaders)\//.test(article.identity) ||
      (game === '7' && article.path.startsWith('leaders/'));
    const wonder = article.path.startsWith('wonders/') && !(game === '6' && article.identity.startsWith('Project/'));
    const entries = leader ? report.leaders : wonder ? report.wonders : undefined;
    entries?.set(article.identity, Boolean(article.wikipedia));
  }
}

const rows = [...reports.entries()].sort().flatMap(([game, report]) =>
  Object.entries(report).filter(([category]) => allEntries === (category === 'all')).map(([category, entries]) => {
    const linked = [...entries.values()].filter(Boolean).length;
    return { game, category, linked, unlinked: entries.size - linked, total: entries.size };
  }));
console.table(rows);
