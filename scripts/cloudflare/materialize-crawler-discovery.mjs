import { lstat, readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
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

export async function materializeInternationalDiscovery(root=process.cwd()) {
  await materializeInternationalPages(root);
  const sitemapInput=resolve(root,'.next/server/app/sitemap.xml.body');
  const sitemapOutput=resolve(root,'.open-next/assets/sitemap.xml');
  const sitemapStat=await lstat(sitemapInput);
  if(!sitemapStat.isFile()||sitemapStat.isSymbolicLink()||sitemapStat.size>4*1024*1024)throw new Error('Invalid generated sitemap');
  const sitemap=await readFile(sitemapInput);
  if(!sitemap.toString('utf8').includes('<urlset')||!sitemap.toString('utf8').includes('https://www.santosdodia.com/pt/faq'))throw new Error('Missing localized sitemap routes');
  try{await writeFile(sitemapOutput,sitemap,{flag:'wx'})}catch(error){if(error.code!=='EEXIST')throw error;const existing=await lstat(sitemapOutput);if(!existing.isFile()||existing.isSymbolicLink()||!sitemap.equals(await readFile(sitemapOutput)))throw new Error('Conflicting sitemap asset');}
  console.log('Canonical sitemap materialized:',sitemap.length,'bytes');
}

// Reuse the exact Next.js prerendered bytes. Static Assets deliver these public
// HTML pages without invoking the Worker or looking up any source at visit time.
export async function materializeInternationalPages(root=process.cwd()) {
  const manifest=JSON.parse(await readFile(resolve(root,'.next/prerender-manifest.json'),'utf8'));
  const groups=new Map();
  for(const [path,entry] of Object.entries(manifest.routes)) {
    const match=path.match(/^\/(en|es|pt|it)\/(faq|calendar\/subscribe|guides(?:\/[a-z0-9-]+)?)$/);
    if(!match)continue;
    if(entry.routeType!=='route'||entry.initialRevalidateSeconds!==false)throw new Error('Localized SEO route is not static: '+path);
    const [,locale,section]=match;
    const variants=groups.get(section)??new Set();variants.add(locale);groups.set(section,variants);
    const input=resolve(root,'.next/server/app',path.slice(1)+'.body');
    const out=resolve(root,'.open-next/assets',path.slice(1)+'.html');
    const stat=await lstat(input);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024)throw new Error('Invalid localized SEO asset: '+path);
    const bytes=await readFile(input),html=bytes.toString('utf8');
    if(!html.includes(`<html lang="${locale}">`)||!html.includes(`<link rel="canonical" href="https://www.santosdodia.com${path}">`))throw new Error('Localized SEO canonical mismatch: '+path);
    for(const lang of ['en','es','pt','it'])if(!html.includes(`hreflang="${lang}" href="https://www.santosdodia.com/${lang}/${section}"`))throw new Error('Missing language alternate: '+path);
    await mkdir(dirname(out),{recursive:true});
    try{await writeFile(out,bytes,{flag:'wx'})}catch(error){if(error.code!=='EEXIST')throw error;const existing=await lstat(out);if(!existing.isFile()||existing.isSymbolicLink()||!bytes.equals(await readFile(out)))throw new Error('Conflicting localized HTML asset');}
  }
  if(groups.size<9||groups.size>100||[...groups.values()].some(set=>set.size!==4)||!groups.has('faq')||!groups.has('guides')||!groups.has('calendar/subscribe'))throw new Error('Incomplete international SEO route set');
  console.log('Localized SEO materialized:',groups.size*4,'HTML assets');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await materializeCrawlerDiscovery();
  await materializeInternationalDiscovery();
}
