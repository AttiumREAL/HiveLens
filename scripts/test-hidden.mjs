// Runs the window tests on a separate desktop that is never shown, so they can run while the computer is in use.
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';

const OUT = 'tests/desktop/results-hidden.json';
rmSync(OUT, { force: true });
spawnSync('target/debug/examples/hidden.exe', [process.execPath, 'tests/desktop/run.mjs', ...process.argv.slice(2)], { env: { ...process.env, HIDDEN: '1' }, stdio: 'inherit', timeout: 170000 });
const { results } = JSON.parse(readFileSync(OUT, 'utf8'));
for (const r of results) console.log(r.skipped ? 'skip' : r.ok ? 'ok  ' : 'FAIL', r.name, r.note ?? r.error ?? '');
process.exit(results.some((r) => !r.ok) ? 1 : 0);
