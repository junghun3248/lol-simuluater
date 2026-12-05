import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import patch from '../config/kr-patch.json' with { type: 'json' };

const run = promisify(execFile);
const directory = new URL('../.patch-cache/' + patch.version + '/', import.meta.url);
await mkdir(directory, { recursive: true });
for (const name of patch.catalogs) {
  const url = 'https://ddragon.leagueoflegends.com/cdn/' + patch.version + '/data/' + patch.locale + '/' + name + '.json';
  const { stdout } = await run('curl', ['-fsSL', '--max-time', '20', url], { maxBuffer: 12 * 1024 * 1024 });
  const body = JSON.parse(stdout);
  if (body.version && body.version !== patch.version) throw new Error(name + ': unexpected version');
  await writeFile(new URL(name + '.json', directory), JSON.stringify(body));
  console.log(name + ' ' + patch.version);
}
