// Dev helper: node scripts/show.mjs articles "Page A" "Page B" [--max=N]
import { readFileSync } from 'node:fs';
const [ns, ...t] = process.argv.slice(2);
const max = +(t.find((x) => x.startsWith('--max='))?.slice(6) ?? 1e9);
const d = JSON.parse(readFileSync(`wiki-cache/${ns}.json`));
for (const k of t.filter((x) => !x.startsWith('--'))) console.log(`\n@@@@ ${k} [${d[k]?.timestamp}]\n` + (d[k]?.text.slice(0, max) ?? 'MISSING'));
