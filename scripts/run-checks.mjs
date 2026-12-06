import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const checks = readdirSync(new URL('../checks/', import.meta.url))
  .filter(name => /\.test\.(?:cjs|mjs)$/.test(name))
  .map(name => 'checks/' + name);
const run = spawnSync(process.execPath, ['--test','--test-concurrency=4',...checks], {cwd:root,stdio:'inherit'});
if(run.error) throw run.error;
process.exitCode = run.status ?? 1;
