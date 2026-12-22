import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href);
import workerRuntime from './cloudflare/test-bundled-worker-runtime.cjs';
import { portableD1Statements } from './sql-statement-list.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
// Seed the isolated Worker from the reviewed national record. Public visibility
// here exercises the production read filter in the disposable test database.
await workerRuntime.withLocalWorker(async (miniflare) => {
 const db = await miniflare.getD1Database('CALENDAR_DB');
 for (const migration of ['0001_ecclesiastical_directory.sql', '0002_multichurch_calendar.sql']) {
   const sql = fs.readFileSync('db/migrations/' + migration, 'utf8').replace(/^\s*--.*$/gm, '');
   await db.batch(portableD1Statements(sql).map(statement => db.prepare(statement)));
 }
 const review = JSON.parse(fs.readFileSync('data/migrations/roman-catholic-pt-2026-v2.sanctorale-review-batch-4.json', 'utf8'));
 const { person, source } = review.candidates.find(row => row.person.id === 'john-cross');
 assert.equal(source.sourceRecordHash, '6cebe927be476892b26fa01978ab3d05b0ae30f865d39e0fbfe518e573a5b3e7');
 assert.equal(source.dateISO, '2026-12-14');
 const event = source.canonicalEventId, occurrence = source.sourceOccurrenceId, stamp = review.verifiedAt;
 await db.batch([
   db.prepare("INSERT INTO churches(id,family,canonical_name,first_seen_at,last_verified_at) VALUES ('roman-catholic','catholic','Roman Catholic Church',?,?)").bind(stamp,stamp),
   db.prepare("INSERT INTO jurisdictions(id,church_id,level,canonical_name,country_code,first_seen_at,last_verified_at) VALUES ('pt','roman-catholic','national','Portugal','PT',?,?)").bind(stamp,stamp),
   db.prepare("INSERT INTO calendar_import_runs(id,created_at,retrieved_at,dropbox_manifest_path,manifest_sha256,status) VALUES ('browser-fixture',?,?,'/Santos do Dia/02_Dados_Eclesiasticos/test/browser-fixture',?,'validated')").bind(stamp,stamp,review.reviewDigestSha256),
   db.prepare("INSERT INTO calendar_observances(id,church_id,canonical_key,category,created_at,updated_at) VALUES (?,'roman-catholic',?,?,?,?)").bind(event,event,person.category,stamp,stamp),
   db.prepare("INSERT INTO calendar_occurrences(id,import_run_id,church_id,jurisdiction_id,canonical_event_id,date_iso,native_calendar_system,rank_code,validation_status,publication_status,created_at,updated_at) VALUES (?,'browser-fixture','roman-catholic','pt',?,?,'gregorian',?,'verified','published',?,?)").bind(occurrence,event,source.dateISO,source.legacyRank,stamp,stamp),
   db.prepare("INSERT INTO calendar_occurrence_labels(occurrence_id,locale,name,translation_status) VALUES (?,'pt',?,'source')").bind(occurrence,source.sourceLabelPt),
   db.prepare("INSERT INTO calendar_occurrence_labels(occurrence_id,locale,name,translation_status) VALUES (?,'en',?,'reviewed')").bind(occurrence,person.names.en)
 ]);
 let browser;
 const checks=[];
 try {
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({locale:'en-GB',timezoneId:'America/New_York',extraHTTPHeaders:{'cf-ipcountry':'PT'}});
 await context.addCookies([{name:'sdd-timezone',value:'Europe%2FLisbon',url:'http://127.0.0.1:3108'}]);
 const page=await context.newPage();await page.goto('http://127.0.0.1:3108/calendar');
 const region=page.locator('.filter-panel select').nth(2);
 await region.waitFor();await page.waitForFunction(()=>document.querySelectorAll('.filter-panel select')[2]?.value==='PT');assert.equal(await region.inputValue(),'PT');checks.push('location PT overrides browser en-GB');
 await region.selectOption('GLOBAL');await page.locator('.language-picker select').selectOption('pt');assert.equal(await region.inputValue(),'GLOBAL');checks.push('language change preserves GLOBAL');
 await page.reload();await region.waitFor();assert.equal(await region.inputValue(),'GLOBAL');checks.push('reload preserves GLOBAL');
 await region.selectOption('BR');assert.equal(await page.locator('.church-picker select').inputValue(),'roman-catholic');checks.push('country selection does not change Church');
 await page.locator('.church-picker select').selectOption('all');assert.equal(await region.inputValue(),'BR');checks.push('Church change preserves country BR');
 await page.goto('http://127.0.0.1:3108/');
 await page.locator('.today-actions').waitFor();
 assert.equal(await page.locator('.today-actions a[href*="/api/ical/"], .today-actions a[href*="/calendar/subscribe"]').count(), 0);
 checks.push('Today does not offer a subscription for the unapproved BR context');
 const cookies=await context.cookies();assert.equal(decodeURIComponent(cookies.find(c=>c.name==='sdd-timezone').value),'Europe/Lisbon');checks.push('browser timezone does not overwrite saved Lisbon');
 await page.goto('http://127.0.0.1:3108/calendar');await region.waitFor();assert.equal(await region.inputValue(),'BR');checks.push('return to calendar preserves BR');
 await region.selectOption('PT');
 await page.locator('.church-picker select').selectOption('roman-catholic');
 await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
 for (const width of [390, 1280]) {
   await page.setViewportSize({width, height: 844});
   await page.goto('http://127.0.0.1:3108/');
   const profile = page.locator('.today-panel a[href="/saint/john-cross?date=2026-12-14"]').first();
   await profile.click();
   assert.match(await page.locator('main').innerText(), /João da Cruz/);
   assert.match(await page.locator('main').innerText(), /Portugal/);
   const authority = page.locator('main a[href*="liturgia.pt"][href*="2026-12-14"]').first();
   await authority.waitFor({state: 'visible'});
   await page.locator('main a[href*="vatican.va"][href*="20110216"]').first().waitFor({state: 'visible'});
   checks.push(`Today opens the sourced John of the Cross profile for 14 December in Portugal at ${width}px`);
   const subscribe = page.locator('main a[href*="/calendar/subscribe"][href*="country=PT"]').first();
   await subscribe.click();
   const address = page.locator('.machine-url code').first();
   await page.waitForFunction(() => document.querySelector('.machine-url code')?.textContent?.includes('country=PT'));
   const url = new URL(await address.innerText());
   assert.equal(url.protocol, 'https:');
   assert.equal(url.pathname, '/api/ical/roman-catholic');
   assert.equal(url.searchParams.get('locale'), 'pt');
   assert.equal(url.searchParams.get('country'), 'PT');
   assert.equal(url.searchParams.has('year'), false);
   const layout = await page.evaluate(() => ({
     viewport: window.innerWidth,
     content: document.documentElement.scrollWidth,
     overflow: [...document.querySelectorAll('main *')].filter(el => el.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 8).map(el => el.tagName + '.' + el.className)
   }));
   assert.ok(layout.content <= layout.viewport, JSON.stringify(layout));
   checks.push(`Today opens the permanent Portuguese subscription at ${width}px`);
 }
 const base = 'http://127.0.0.1:3108';
 const today = await (await fetch(base + '/api/v1/today?date=2026-12-14&locale=pt&tradition=roman-catholic&country=PT&timezone=Europe%2FLisbon')).json();
 assert.equal(today.editorial?.href, '/saint/john-cross?date=2026-12-14');
 assert.ok(today.data.some(row => row.id === event));
 const feedText = await (await fetch(base + '/api/ical/roman-catholic?locale=pt&country=PT')).text();
 const events = feedText.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).map(block => block.split('END:VEVENT')[0]);
 const dayEvents = events.filter(block => block.includes('DTSTART;VALUE=DATE:20261214'));
 assert.equal(dayEvents.length, 1);
 assert.ok(dayEvents[0].includes('/saint/john-cross?date=2026-12-14'));
 checks.push('Same local Worker and D1 input: Today API and permanent PT feed link to the dated profile');
 const report={commit:process.env.GITHUB_SHA??'local',scope:'Chromium against local production build; not deployed production',passed:true,checks};fs.mkdirSync(root+'/staging/calendar-browser',{recursive:true});fs.writeFileSync(root+'/staging/calendar-browser/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
} finally {await browser?.close();}
}, {host: '127.0.0.1', port: 3108});
