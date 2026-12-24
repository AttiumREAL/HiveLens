// Builds the program. The key that signs updates lies outside the project; without it the build has no update file.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const key = process.env.HIVELENS_KEY ?? join(homedir(), '.tauri/hivelens.key');
const signed = existsSync(key);
if (!signed) console.log('No signing key was found, so this build cannot be offered as an update.');
const run = (cmd, env = {}) => { const r = spawnSync(cmd, { shell: true, stdio: 'inherit', env: { ...process.env, ...env } }); if (r.status) process.exit(r.status ?? 1); };
run('npm run pages');
run(`npx tauri build ${signed ? '' : '--config src-tauri/unsigned.json'}`, signed ? { TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '' } : {});
