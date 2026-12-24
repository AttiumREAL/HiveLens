// Collects the licence texts of every Rust crate in the Windows program into target/THIRD-PARTY-LICENSES.txt.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'x86_64-pc-windows-msvc'], { maxBuffer: 1 << 28 }));
const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
const own = new Set(meta.workspace_members);
const used = new Set();
const walk = (id) => { if (used.has(id)) return; used.add(id); for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) walk(d.pkg); };
own.forEach(walk);
const texts = new Map(); const list = []; const missing = [];
for (const p of meta.packages.filter((x) => used.has(x.id) && !own.has(x.id))) {
  list.push(`${p.name} ${p.version}: ${p.license ?? 'see its files'}`);
  const dir = dirname(p.manifest_path);
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice|unlicense)/i.test(f) && /(\.(md|txt)|^[^.]*)$/i.test(f));
  let n = 0;
  for (const f of files) { let t; try { t = readFileSync(join(dir, f), 'utf8').replace(/\r/g, '').trim(); } catch { continue; } n++; texts.set(t, [...(texts.get(t) ?? []), `${p.name} ${p.version}`]); }
  if (!n) missing.push(p.name);
}
mkdirSync('target', { recursive: true });
writeFileSync('target/THIRD-PARTY-LICENSES.txt', `Rust crates in HiveLens\n\n${list.sort().join('\n')}\n\n${missing.length ? `These packages ship no licence file of their own; the licence named above applies: ${missing.join(', ')}\n\n` : ''}${[...texts].map(([t, n]) => `${'='.repeat(78)}\n${n.join(', ')}\n${'-'.repeat(78)}\n${t}\n`).join('\n')}`);
console.log(`${list.length} crates, ${texts.size} licence texts, ${missing.length} without a file`);
