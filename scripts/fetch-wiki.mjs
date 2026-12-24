// Step 1 of the database workflow: downloads the wikitext of every article,
// category and template on the Bee Swarm Simulator Wiki into wiki-cache/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { api } from './fetch-wiki-api.mjs';

async function namespace(ns) {
  const pages = {};
  let cont = {};
  do {
    const j = await api({
      action: 'query', generator: 'allpages', gapnamespace: ns, gaplimit: '50',
      prop: 'revisions', rvprop: 'content|timestamp|ids', rvslots: 'main', ...cont,
    });
    for (const p of j.query?.pages ?? []) {
      const rev = p.revisions?.[0];
      if (rev) pages[p.title] = { revid: rev.revid, timestamp: rev.timestamp, text: rev.slots.main.content };
    }
    cont = j.continue ?? null;
    process.stdout.write(`\rns${ns}: ${Object.keys(pages).length}`);
    await new Promise((s) => setTimeout(s, 150));
  } while (cont);
  console.log();
  return pages;
}
mkdirSync('wiki-cache', { recursive: true });
for (const [ns, name] of [[0, 'articles'], [10, 'templates'], [14, 'categories'], [828, 'modules']]) {
  writeFileSync(`wiki-cache/${name}.json`, JSON.stringify(await namespace(ns), null, 1));
}
const info = await api({ action: 'query', meta: 'siteinfo', siprop: 'general|rightsinfo|statistics' });
writeFileSync('wiki-cache/meta.json', JSON.stringify({ fetchedAt: new Date().toISOString(), rights: info.query.rightsinfo, statistics: info.query.statistics }, null, 1));
