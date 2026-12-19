import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';

const output = resolve('dist');
const entries = await readdir(output, { recursive: true, withFileTypes: true });
const files = entries.filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => relative(output, resolve(entry.parentPath, entry.name))).sort();
const hash = createHash('sha256');
for (const file of files) {
  hash.update(file);
  hash.update(await readFile(resolve(output, file)));
}
const template = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8');
hash.update(template);
const worker = template
  .replace('__VERSION__', hash.digest('hex').slice(0, 16))
  .replace('/* ASSET_MANIFEST */ []', JSON.stringify(files));
await writeFile(resolve(output, 'sw.js'), worker);
