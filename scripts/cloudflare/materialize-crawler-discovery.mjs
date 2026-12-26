import { lstat, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// One canonical route generates the text. OpenNext places force-static route
// output in its cache, so explicitly install the same bytes as a public asset.
// This avoids both a second maintained source and a Worker invocation per crawl.
export async function materializeCrawlerDiscovery(root = process.cwd()) {
  const input = resolve(root, '.next/server/app/llms.txt.body');
  const output = resolve(root, '.open-next/assets/llms.txt');
  const stat = await lstat(input);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 64 * 1024) throw new Error('Invalid generated crawler discovery');
  const bytes = await readFile(input);
  const text = bytes.toString('utf8');
  if (!text.startsWith('# Santos do Dia\n') || !text.includes('## Verified subscription contexts') || !text.includes('/calendar/subscribe')) throw new Error('Generated crawler discovery contract missing');
  try {
    await writeFile(output, bytes, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const existing = await lstat(output);
    if (!existing.isFile() || existing.isSymbolicLink() || !bytes.equals(await readFile(output))) throw new Error('Conflicting static crawler discovery asset');
  }
  console.log('Canonical crawler discovery materialized:', bytes.length, 'bytes');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await materializeCrawlerDiscovery();
