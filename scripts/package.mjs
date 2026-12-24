// Puts the finished Windows build into release/. Run after "npm run build".
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import JSZip from 'jszip';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
execFileSync(process.execPath, ['scripts/licences.mjs'], { stdio: 'inherit' });
await mkdir('release', { recursive: true });
await copyFile(`target/release/bundle/nsis/HiveLens_${version}_x64-setup.exe`, 'release/HiveLens-Setup.exe');

// The file the program reads to learn about a new version. Its notes come from the top of CHANGELOG.md.
const sig = `target/release/bundle/nsis/HiveLens_${version}_x64-setup.exe.sig`;
const notes = (await readFile('CHANGELOG.md', 'utf8')).split(/^## /m).find((p) => p.startsWith(version))?.split('\n').slice(1).join('\n').trim();
if (!notes) throw new Error(`CHANGELOG.md says nothing about ${version}`);
await writeFile('release/notes.md', `${notes}\n`);
if (existsSync(sig)) await writeFile('release/latest.json', JSON.stringify({ version, notes, pub_date: new Date().toISOString(), platforms: { 'windows-x86_64': { signature: await readFile(sig, 'utf8'), url: `https://github.com/AttiumREAL/HiveLens/releases/download/v${version}/HiveLens-Setup.exe` } } }, null, 2));

const zip = new JSZip();
const at = (name) => `HiveLens/${name}`;
zip.file(at('HiveLens.exe'), await readFile('target/release/HiveLens.exe'));
zip.file(at('portable.txt'), 'This file makes the program portable: it keeps everything in the "data" folder next to it.\r\nDelete this file and it stores its data in your Windows profile instead.\r\n');
zip.file(at('THIRD-PARTY-LICENSES.txt'), await readFile('target/THIRD-PARTY-LICENSES.txt'));
for (const f of ['LICENSE', 'ATTRIBUTION.md', 'docs/INSTALL.md', 'docs/SCANNER.md', 'docs/LIMITATIONS.md']) zip.file(at(f.replace('docs/', '')), await readFile(f));
await writeFile('release/HiveLens-Portable.zip', await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }));

const SOURCE = ['src', 'public', 'scripts', 'tests', 'docs', 'scanner', 'src-tauri', '.github', 'planner.html', 'buddy.html', 'bubble.html', 'overlay.html', 'progress.html', 'Cargo.toml', 'Cargo.lock', '.gitignore', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'README.md', 'LICENSE', 'ATTRIBUTION.md', 'PROJECT_STATUS.md', 'CHANGELOG.md'];
const src = new JSZip();
const add = async (path) => {
  if (/(^|\/)(node_modules|out|gen|target)$/.test(path)) return;
  if ((await stat(path)).isDirectory()) { for (const f of (await readdir(path)).sort()) await add(`${path}/${f}`); } else src.file(path, await readFile(path));
};
for (const p of SOURCE) await add(p);
await writeFile('release/HiveLens-Source.zip', await src.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }));
for (const f of ['HiveLens-Source.zip', 'HiveLens-Setup.exe', 'HiveLens-Portable.zip']) { const d = await readFile(`release/${f}`); console.log(`release/${f}  ${(d.length / 1e6).toFixed(2)} MB  sha256 ${createHash('sha256').update(d).digest('hex')}`); }
