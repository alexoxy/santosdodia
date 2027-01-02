/* eslint-disable @typescript-eslint/no-require-imports -- CJS host is required to reproduce the Worker bundle accurately. */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();
const openNextDirectory = path.join(root, '.open-next');
const outputDirectory = fs.mkdtempSync(path.join(openNextDirectory, 'runtime-test-'));
const wrangler = path.join(root, 'node_modules', '.bin', 'wrangler');

async function main() {
  assert.ok(fs.existsSync(path.join(openNextDirectory, 'worker.js')), 'Run cloudflare:build before cloudflare:runtime-test.');

  execFileSync(wrangler, ['deploy', '--dry-run', '--outdir', outputDirectory], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const { Miniflare, convertV4MiniflareOptions, kCurrentWorker } = await import('miniflare');
  const scriptPath = path.relative(root, path.join(outputDirectory, 'worker.js')).split(path.sep).join('/');
  const options = convertV4MiniflareOptions({
    rootPath: root,
    modules: true,
    modulesRoot: root,
    scriptPath,
    compatibilityDate: '2026-08-02',
    compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    d1Databases: { CALENDAR_DB: 'santosdodia-runtime-test' },
    serviceBindings: { WORKER_SELF_REFERENCE: kCurrentWorker },
    assets: { directory: '.open-next/assets', binding: 'ASSETS' },
  });

  const miniflare = new Miniflare(options);
  try {
    const worker = await miniflare.getWorker();
    for (const pathname of ['/', '/api/v1/system/status', '/openapi.json']) {
      const response = await worker.fetch(`http://localhost${pathname}`);
      assert.equal(response.status, 200, `${pathname} returned HTTP ${response.status}`);
      if (pathname === '/api/v1/system/status') {
        const body = await response.json();
        assert.equal(body.status, 'ok', 'Worker status contract is not healthy.');
      }
    }
    // The public front door can serve ASSETS before invoking the Worker. Test
    // both surfaces so an obsolete public file cannot shadow generated discovery.
    const discovery = await miniflare.dispatchFetch('http://localhost/llms.txt');
    assert.equal(discovery.status, 200, 'Public crawler discovery route is unavailable');
    const discoveryText = await discovery.text();
    assert.match(discoveryText, /## Verified subscription contexts/);
    assert.match(discoveryText, /https:\/\/www\.santosdodia\.com\/api\/ical\/roman-catholic\?locale=pt&country=PT/);
    assert.match(discoveryText, /https:\/\/www\.santosdodia\.com\/calendar\/subscribe/);
    const directAsset = path.join(openNextDirectory, 'assets', 'llms.txt');
    if (fs.existsSync(directAsset)) assert.equal(fs.readFileSync(directAsset, 'utf8'), discoveryText, 'Direct static asset shadows crawler discovery');
    // Metadata assets must preserve exact compiled bytes, cache semantics and
    // security headers through the public asset router (GET and HEAD).
    const metadataHeaders = {
      'cache-control': 'public, max-age=0, must-revalidate',
      'strict-transport-security': 'max-age=31536000',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()'
    };
    for (const [filename, contentType] of [['robots.txt', 'text/plain; charset=utf-8'], ['manifest.webmanifest', 'application/manifest+json']]) {
      const pathname = '/' + filename;
      const compiled = fs.readFileSync(path.join(root, '.next/server/app', filename + '.body'));
      assert.deepEqual(fs.readFileSync(path.join(openNextDirectory, 'assets', filename)), compiled);
      for (const headers of [{ 'user-agent': 'Googlebot' }, { 'user-agent': 'OAI-SearchBot', 'accept-language': 'pt-PT', cookie: 'sdd-locale=pt' }]) {
        const response = await miniflare.dispatchFetch('http://localhost' + pathname, { headers });
        assert.equal(response.status, 200);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), compiled);
        assert.equal(response.headers.get('content-type'), contentType);
        for (const [key, value] of Object.entries(metadataHeaders)) assert.equal(response.headers.get(key), value, pathname + ' ' + key);
        const head = await miniflare.dispatchFetch('http://localhost' + pathname, { method: 'HEAD', headers });
        assert.equal(head.status, 200);
        assert.equal((await head.arrayBuffer()).byteLength, 0);
        assert.equal(head.headers.get('content-type'), contentType);
      }
    }
    // Machine-readable public API documentation has no request-specific
    // values. Compare built bytes to the deployed entry point, including CORS.
    const openApi = fs.readFileSync(path.join(root, '.next/server/app/openapi.json.body'));
    assert.deepEqual(fs.readFileSync(path.join(openNextDirectory, 'assets/openapi.json')), openApi);
    const openApiDocument = JSON.parse(openApi.toString('utf8'));
    assert.equal(openApiDocument.openapi, '3.1.0');
    assert.ok(openApiDocument.paths['/api/ical/{feed}'].get);
    for (const headers of [{ 'user-agent': 'OAI-SearchBot' }, { origin: 'https://example.test', 'accept-language': 'pt-PT', cookie: 'sdd-locale=pt' }]) {
      const response = await miniflare.dispatchFetch('http://localhost/openapi.json', { headers });
      assert.equal(response.status, 200);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), openApi);
      assert.equal(response.headers.get('content-type'), 'application/json');
      assert.equal(response.headers.get('access-control-allow-origin'), '*');
      assert.equal(response.headers.get('cache-control'), 'public, s-maxage=86400, stale-while-revalidate=604800');
      for (const [key, value] of Object.entries(metadataHeaders).filter(([key]) => key !== 'cache-control')) assert.equal(response.headers.get(key), value, '/openapi.json ' + key);
      const head = await miniflare.dispatchFetch('http://localhost/openapi.json', { method: 'HEAD', headers });
      assert.equal(head.status, 200);
      assert.equal((await head.arrayBuffer()).byteLength, 0);
      assert.equal(head.headers.get('access-control-allow-origin'), '*');
      assert.equal(head.headers.get('content-type'), 'application/json');
    }
    const manifest=JSON.parse(fs.readFileSync(path.join(root,'.next','prerender-manifest.json'),'utf8'));
    const localized=Object.keys(manifest.routes).filter(p=>/^\/(en|es|pt|it)\/(faq|calendar\/subscribe|guides(?:\/[a-z0-9-]+)?)$/.test(p));
    assert.ok(localized.length>=36,'Missing localized SEO assets');
    const sitemap=await miniflare.dispatchFetch('http://localhost/sitemap.xml');
    assert.equal(sitemap.status,200);const xml=await sitemap.text();
    const chromePart=(html,name)=>{const a=html.indexOf(`<!--SDD_CHROME_${name}_START-->`),b=html.indexOf(`<!--SDD_CHROME_${name}_END-->`);assert.ok(a>=0&&b>a,`Missing shared chrome ${name}`);return html.slice(a,b);};
    const sharedCss=await miniflare.dispatchFetch('http://localhost/sdd-site-chrome.css');
    assert.equal(sharedCss.status,200);assert.match(await sharedCss.text(),/\.site-header\{/);
    const staticScript=await miniflare.dispatchFetch('http://localhost/sdd-static-chrome.js');assert.equal(staticScript.status,200);
    const chromeByLocale=new Map();
    for(const p of localized){
      const locale=p.split('/')[1];
      const response=await miniflare.dispatchFetch(`http://localhost${p}`,{headers:{'accept-language':'fr','cookie':'sdd-locale=fr'}});
      assert.equal(response.status,200,`${p}: public localized route`);
      assert.match(response.headers.get('content-type')||'',/text\/html/);
      const html=await response.text();
      assert.ok(html.includes(`<html lang="${locale}">`));
      assert.ok(html.includes(`<link rel="canonical" href="https://www.santosdodia.com${p}">`));
      assert.ok(html.includes('application/ld+json'));
      assert.ok(html.includes('href="/sdd-site-chrome.css"'));
      const chrome={header:chromePart(html,'HEADER'),footer:chromePart(html,'FOOTER')};
      if(chromeByLocale.has(locale)) assert.deepEqual(chrome,chromeByLocale.get(locale),'Localized pages must have identical header/footer for a language');
      else chromeByLocale.set(locale,chrome);
      assert.ok(xml.includes(`<loc>https://www.santosdodia.com${p}</loc>`),`${p}: sitemap`);
      assert.ok(discoveryText.includes(`https://www.santosdodia.com${p}`),`${p}: llms`);
      const asset=path.join(openNextDirectory,'assets',p.slice(1)+'.html');
      assert.equal(fs.readFileSync(asset,'utf8'),html,'Localized asset must match served HTML');
    }
    const hrefs=(html,selector)=>{const a=html.indexOf(`class="${selector}"`);assert.ok(a>=0,`Missing ${selector}`);const tag=selector==='footer-links'||selector==='footer-legal-links'?'div':'nav';const b=html.indexOf(`</${tag}>`,a);return [...html.slice(a,b).matchAll(/href="([^"]+)"/g)].map(m=>m[1]).filter(x=>!x.includes('privacy#advertising-privacy-title'));};
    const dynamicPage=await worker.fetch('http://localhost/',{headers:{'accept-language':'pt-PT','cookie':'sdd-locale=pt'}});
    assert.equal(dynamicPage.status,200);const dynamicHtml=await dynamicPage.text(), staticPt=chromeByLocale.get('pt');
    for(const cls of ['main-nav','mobile-product-nav','footer-links','footer-legal-links']){
      const staticPart=cls==='main-nav'?staticPt.header:staticPt.footer;
      assert.deepEqual(hrefs(dynamicHtml,cls),hrefs(staticPart,cls),`${cls}: dynamic and static navigation differ`);
    }
    // Withheld patronage topics must not enter dynamic generation or expose
    // unreviewed claims. Preserve the existing localized not-found surface.
    const patronagePage = fs.readFileSync(path.join(root, 'app/patronage/[slug]/page.tsx'), 'utf8');
    const patronageView = fs.readFileSync(path.join(root, 'app/components/PatronageTopicView.tsx'), 'utf8');
    assert.match(patronagePage, /export const dynamicParams = false;/);
    assert.equal((patronagePage.match(/getObservancesForTopic\(/g) || []).length, 1);
    assert.match(patronagePage, /<PatronageTopicView[^>]*items=\{items\}/);
    assert.doesNotMatch(patronageView, /getObservancesForTopic|new Date\(\)\.getFullYear\(\)/);
    for (const locale of ['pt', 'en']) {
      const withheld = await miniflare.dispatchFetch('http://localhost/patronage/militares', {
        headers: { 'accept-language': locale === 'pt' ? 'pt-PT' : 'en', cookie: 'sdd-locale=' + locale }
      });
      assert.equal(withheld.status, 404, 'Withheld patronage must be a true 404: ' + locale);
      const html = await withheld.text();
      assert.doesNotMatch(html, /"termCode":"militares"|class="saint-preview"/);
    }
    // The pinned editorial release may contain one or more exact approved static biographies.
    for(const dir of ['pt/santo','en/saint','es/santo','it/santo']){
      const directory=path.join(openNextDirectory,'assets',dir);if(!fs.existsSync(directory))continue;
      for(const name of fs.readdirSync(directory).filter(n=>n.endsWith('.html'))){
        const body=fs.readFileSync(path.join(directory,name),'utf8'),locale=dir.split('/')[0];
        assert.deepEqual({header:chromePart(body,'HEADER'),footer:chromePart(body,'FOOTER')},chromeByLocale.get(locale),'Approved biography shell must match localized pages');
      }
    }
    const invalid=await miniflare.dispatchFetch('http://localhost/fr/faq');
    assert.equal(invalid.status,404,'Unlaunched locale must not be indexable');
    console.log('International SEO routes:',localized.length,'all HTTP 200, canonical, locale, sitemap, llms, static asset.');

  } finally {
    await miniflare.dispose();
  }

  console.log('Bundled Cloudflare Worker runtime passed: homepage, status, OpenAPI and canonical crawler discovery returned HTTP 200.');
}

main()
  .finally(() => fs.rmSync(outputDirectory, { recursive: true, force: true }))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
