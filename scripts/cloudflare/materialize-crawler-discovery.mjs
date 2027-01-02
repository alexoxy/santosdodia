import { lstat, readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertStaticAssetBudget } from './static-asset-budget.mjs';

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


/** Install only canonical Next build bytes for invariant metadata
 * routes. Never render a second robots policy, nor bake Cloudflare's managed
 * robots additions into the repository (they belong to the zone). */
export async function materializeMetadataAssets(root = process.cwd()) {
  const manifest = JSON.parse(await readFile(resolve(root, '.next/prerender-manifest.json'), 'utf8'));
  const specs = [
    ['robots.txt', 16 * 1024, body => {
      const text = body.toString('utf8');
      return /^User-Agent: \*$/mi.test(text) &&
        /^Disallow: \/api\/v1\/context$/m.test(text) &&
        /^Disallow: \/api\/v1\/system\/$/m.test(text) &&
        /^Sitemap: https:\/\/www\.santosdodia\.com\/sitemap\.xml$/m.test(text);
    }],
    ['manifest.webmanifest', 16 * 1024, body => {
      const value = JSON.parse(body.toString('utf8'));
      return value.name === 'Santos do Dia' && value.start_url === '/';
    }],
    ['openapi.json', 128 * 1024, body => {
      const value = JSON.parse(body.toString('utf8'));
      return value.openapi === '3.1.0' &&
        value.info?.title === 'Santos do Dia machine interface' &&
        value.servers?.some(server => server.url === 'https://www.santosdodia.com') &&
        Boolean(value.paths?.['/api/v1/today']?.get && value.paths?.['/api/ical/{feed}']?.get);
    }]
  ];
  for (const [filename, maxBytes, validate] of specs) {
    const route = manifest.routes['/' + filename];
    if (!route || route.initialRevalidateSeconds !== false) throw new Error('Metadata is not static: ' + filename);
    const input = resolve(root, '.next/server/app', filename + '.body');
    const output = resolve(root, '.open-next/assets', filename);
    const stat = await lstat(input);
    if (!stat.isFile() || stat.isSymbolicLink() || !stat.size || stat.size > maxBytes) throw new Error('Invalid metadata asset: ' + filename);
    const bytes = await readFile(input);
    if (!validate(bytes)) throw new Error('Metadata contract missing: ' + filename);
    try {
      await writeFile(output, bytes, { flag: 'wx' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const existing = await lstat(output);
      if (!existing.isFile() || existing.isSymbolicLink() || !bytes.equals(await readFile(output))) throw new Error('Conflicting static metadata asset: ' + filename);
    }
    console.log('Canonical metadata materialized:', filename, bytes.length, 'bytes');
  }
}

export async function materializeInternationalDiscovery(root=process.cwd()) {
  await materializeMetadataAssets(root);
  await materializeInternationalPages(root);
  await materializeSiteChromeStyles(root);
  const sitemapInput=resolve(root,'.next/server/app/sitemap.xml.body');
  const sitemapOutput=resolve(root,'.open-next/assets/sitemap.xml');
  const sitemapStat=await lstat(sitemapInput);
  if(!sitemapStat.isFile()||sitemapStat.isSymbolicLink()||sitemapStat.size>4*1024*1024)throw new Error('Invalid generated sitemap');
  const sitemap=await readFile(sitemapInput);
  if(!sitemap.toString('utf8').includes('<urlset')||!sitemap.toString('utf8').includes('https://www.santosdodia.com/pt/faq'))throw new Error('Missing localized sitemap routes');
  try{await writeFile(sitemapOutput,sitemap,{flag:'wx'})}catch(error){if(error.code!=='EEXIST')throw error;const existing=await lstat(sitemapOutput);if(!existing.isFile()||existing.isSymbolicLink()||!sitemap.equals(await readFile(sitemapOutput)))throw new Error('Conflicting sitemap asset');}
  console.log('Canonical sitemap materialized:',sitemap.length,'bytes');
}


export async function materializeSiteChromeStyles(root=process.cwd()) {
  const layout=await readFile(resolve(root,'app/layout.tsx'),'utf8');
  const files=[...layout.matchAll(/import ['"]\.\/([a-z0-9-]+\.css)['"];?/g)].map(match=>match[1]);
  if(!files.includes('globals.css')||!files.includes('product-v1.css')||files.length<5)throw new Error('Shared chrome CSS import contract missing');
  const css=(await Promise.all(files.map(file=>readFile(resolve(root,'app',file),'utf8')))).join('\n');
  if(css.length>1024*1024)throw new Error('Shared chrome CSS exceeds build budget');
  const out=resolve(root,'.open-next/assets/sdd-site-chrome.css');
  try{await writeFile(out,css,{flag:'wx'})}catch(error){if(error.code!=='EEXIST')throw error;if((await readFile(out,'utf8'))!==css)throw new Error('Conflicting chrome CSS asset');}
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
  console.log('Static asset budget:', await assertStaticAssetBudget(resolve('.open-next/assets')));
}
