import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href);
import { execFileSync, spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
// Seed the isolated Worker from the reviewed national record. Public visibility
// here exercises the production read filter in the disposable test database.
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-browser-'));
const wrangler = path.join(root, 'node_modules/.bin/wrangler');
const config = path.join(state, 'wrangler.json');
fs.writeFileSync(config, JSON.stringify({
  name: 'santosdia-browser', main: path.join(root, '.open-next/worker.js'),
  compatibility_date: '2026-08-02', compatibility_flags: ['nodejs_compat', 'global_fetch_strictly_public'],
  assets: { directory: path.join(root, '.open-next/assets'), binding: 'ASSETS' },
  services: [{ binding: 'WORKER_SELF_REFERENCE', service: 'santosdia-browser' }],
  d1_databases: [{ binding: 'CALENDAR_DB', database_name: 'browser-fixture', database_id: '00000000-0000-0000-0000-000000000001' }]
}));
const local = ['--local', '--config', config, '--persist-to', state];
function importSql(file) {
  execFileSync(wrangler, ['d1', 'execute', 'CALENDAR_DB', ...local, '--file', file, '--yes'], {stdio:'inherit'});
}
let browser, server;
const checks=[];
try {
 for (const migration of ['0001_ecclesiastical_directory.sql', '0002_multichurch_calendar.sql']) {
   importSql(path.join(root, 'db/migrations', migration));
 }
 const review = JSON.parse(fs.readFileSync('data/migrations/roman-catholic-pt-2026-v2.sanctorale-review-batch-4.json', 'utf8'));
 const { person, source } = review.candidates.find(row => row.person.id === 'john-cross');
 assert.equal(source.sourceRecordHash, '6cebe927be476892b26fa01978ab3d05b0ae30f865d39e0fbfe518e573a5b3e7');
 assert.equal(source.dateISO, '2026-12-14');
 const event = source.canonicalEventId, occurrence = source.sourceOccurrenceId, stamp = review.verifiedAt;
 function statement(sql, values) {
   let index = 0;
   const line = sql.replace(/\?/g, () => "'" + values[index++].replaceAll("'", "''") + "'");
   assert.equal(index, values.length);
   return line + ';';
 }
 // National primary occurrences from the archived SNL projection, spanning two civil years.
 const christmasWeek = [
   {"date":"2026-12-26","id":"rc:StStephenProtomartyr","occurrence":"snl-pt-2026-12-26-1fdab414ed1c3a0cf8d7b4d4","title":"S. Estêvão, Primeiro Mártir","rank":"feast","category":"saint","english":"Saint Stephen, the First Martyr"},
   {"date":"2026-12-28","id":"rc:HolyInnocents","occurrence":"snl-pt-2026-12-28-cc8c9c88008713c79ab09557","title":"Santos Inocentes, mártires","rank":"feast","category":"feast","english":"The Holy Innocents, Martyrs"},
   {"date":"2026-12-29","id":"rc:ChristmasWeekdayDec29","occurrence":"snl-pt-2026-12-29-d08216b8411703ef050f6d66","title":"Terça-feira, 5.º dia dentro da Oitava do Natal","rank":"weekday","category":"feast","english":"5th Day of the Octave of Christmas"},
   {"date":"2026-12-30","id":"rc:ChristmasWeekdayDec30","occurrence":"snl-pt-2026-12-30-a8b266eedadf42cb7731e0c6","title":"Quarta-feira, 6.º dia dentro da Oitava do Natal","rank":"weekday","category":"feast","english":"6th Day of the Octave of Christmas"},
   {"date":"2026-12-31","id":"rc:ChristmasWeekdayDec31","occurrence":"snl-pt-2026-12-31-76c38e6dac723f95eb81e3c7","title":"Quinta-feira, 7.º dia dentro da Oitava do Natal","rank":"weekday","category":"feast","english":"7th Day of the Octave of Christmas"},
   {"date":"2027-01-01","id":"rc:MaryMotherOfGod","publicId":"mary-mother-of-god","occurrence":"snl-pt-2027-01-01-7faaf1f2ac6cc26bc248c104","title":"Santa Maria, Mãe de Deus","rank":"solemnity","category":"marian","english":"Mary, Mother of God"},
   {"date":"2027-01-02","id":"rc:StsBasilGreg","occurrence":"snl-pt-2027-01-02-606e3fffc95aa8c5e6f937a9","title":"Santos Basílio Magno e Gregório de Nazianzo, bispos e doutores da Igreja","rank":"memorial","category":"saint","english":"Saints Basil the Great and Gregory Nazianzen, Bishops and Doctors of the Church"},
   {"date":"2027-01-03","id":"rc:Epiphany","occurrence":"snl-pt-2027-01-03-1c2e5751abf71074e0f4ce0f","title":"Domingo EPIFANIA DO SENHOR","rank":"solemnity","category":"feast","english":"Epiphany of the Lord"}
 ];
 const seed = path.join(state, 'fixture.sql');
 fs.writeFileSync(seed, [
   statement("INSERT INTO churches(id,family,canonical_name,first_seen_at,last_verified_at) VALUES ('roman-catholic','catholic','Roman Catholic Church',?,?)", [stamp,stamp]),
   statement("INSERT INTO jurisdictions(id,church_id,level,canonical_name,country_code,first_seen_at,last_verified_at) VALUES ('pt','roman-catholic','national','Portugal','PT',?,?)", [stamp,stamp]),
   statement("INSERT INTO calendar_import_runs(id,created_at,retrieved_at,dropbox_manifest_path,manifest_sha256,status) VALUES ('browser-fixture',?,?,'/Santos do Dia/02_Dados_Eclesiasticos/test/browser-fixture',?,'validated')", [stamp,stamp,review.reviewDigestSha256]),
   ...[{date: source.dateISO, id: event, occurrence, title: source.sourceLabelPt, rank: source.legacyRank, category: person.category, english: person.names.en}, ...christmasWeek].flatMap(row => [
     statement("INSERT INTO calendar_observances(id,church_id,canonical_key,category,created_at,updated_at) VALUES (?,'roman-catholic',?,?,?,?)", [row.id,row.id,row.category,stamp,stamp]),
     statement("INSERT INTO calendar_occurrences(id,import_run_id,church_id,jurisdiction_id,canonical_event_id,date_iso,native_calendar_system,rank_code,validation_status,publication_status,created_at,updated_at) VALUES (?,'browser-fixture','roman-catholic','pt',?,?,'gregorian',?,'verified','published',?,?)", [row.occurrence,row.id,row.date,row.rank,stamp,stamp]),
     statement("INSERT INTO calendar_occurrence_labels(occurrence_id,locale,name,translation_status) VALUES (?,'pt',?,'source')", [row.occurrence,row.title]),
     statement("INSERT INTO calendar_occurrence_labels(occurrence_id,locale,name,translation_status) VALUES (?,'en',?,'reviewed')", [row.occurrence,row.english])
   ]),
 ].join('\n'));
 importSql(seed);
 server = spawn(wrangler, ['dev', ...local, '--ip','127.0.0.1','--port','3108'], {stdio:'inherit'});
 const base = 'http://127.0.0.1:3108';
 let healthy = false;
 for (let attempt=0; attempt<80; attempt++) {
   if (server.exitCode !== null) throw new Error('Local Worker exited before startup');
   try { healthy = (await fetch(base + '/api/v1/system/status')).ok; } catch {}
   if (healthy) break;
   await new Promise(resolve => setTimeout(resolve,250));
 }
 assert.ok(healthy, 'Local Worker did not start');
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({locale:'en-GB',timezoneId:'America/New_York',extraHTTPHeaders:{'cf-ipcountry':'PT'}});
 await context.addCookies([{name:'sdd-timezone',value:'Europe%2FLisbon',url:'http://127.0.0.1:3108'}]);
 const page=await context.newPage();
 page.on('pageerror', err => console.error(err.message));
 page.on('response', response => { if(response.url().startsWith(base) && response.status() >= 400) console.error(response.status(), new URL(response.url()).pathname); });
 assert.equal((await page.goto(base + '/calendar')).status(), 200);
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
 const today = await (await fetch(base + '/api/v1/today?date=2026-12-14&locale=pt&tradition=roman-catholic&country=PT&timezone=Europe%2FLisbon')).json();
 assert.equal(today.editorial?.href, '/saint/john-cross?date=2026-12-14');
 assert.ok(today.data.some(row => row.id === event));
 const feedText = await (await fetch(base + '/api/ical/roman-catholic?locale=pt&country=PT')).text();
 const events = feedText.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1).map(block => block.split('END:VEVENT')[0]);
 const dayEvents = events.filter(block => block.includes('DTSTART;VALUE=DATE:20261214'));
 assert.equal(dayEvents.length, 1);
 assert.ok(dayEvents[0].includes('/saint/john-cross?date=2026-12-14'));
 checks.push('Same local Worker and D1 input: Today API and permanent PT feed link to the dated profile');
 const withdrawn = events.filter(block => block.includes('STATUS:CANCELLED'));
 assert.deepEqual(withdrawn.map(block => block.match(/^UID:(.+)$/m)[1].trim()).sort(), [
   'calculated:roman-portugal:2027-01-02-2027-01-02@santosdodia.com',
   'epiphany-2027-01-06@santosdodia.com',
   'stephen-first-martyr-2026-12-26@santosdodia.com',
 ]);
 assert.ok(withdrawn.every(block => block.includes('SEQUENCE:1')));
 const stephen = events.filter(block => block.includes('DTSTART;VALUE=DATE:20261226'));
 const stored = new Set(['stephen-first-martyr-2026-12-26@santosdodia.com', 'rc:StStephenProtomartyr-2026-12-26@santosdodia.com']);
 for (const block of [...stephen, ...stephen]) {
   const uid = block.match(/^UID:(.+)$/m)[1].trim();
   if (block.includes('STATUS:CANCELLED')) stored.delete(uid);
   else stored.add(uid);
 }
 assert.deepEqual([...stored], ['rc:StStephenProtomartyr-2026-12-26@santosdodia.com']);
 const principal = stephen.find(block => !block.includes('STATUS:CANCELLED'));
 const backlink = principal.match(/^URL:(.+)$/m)[1].trim();
 assert.ok(principal.match(/^DESCRIPTION:(.+)$/m)[1].trim().endsWith(backlink));
 for (const endpoint of ['anglican?country=PT', 'roman-catholic?country=BR', 'roman-catholic?country=PT&year=2026', 'roman-catholic?country=PT&category=saint']) {
   const scoped = await fetch(base + '/api/ical/' + endpoint);
   assert.equal(scoped.status, 200);
   const blocks = (await scoped.text()).replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT');
   assert.ok(!blocks.some(block => block.includes('UID:stephen-first-martyr-2026-12-26@') && block.includes('STATUS:CANCELLED')), endpoint);
 }
 const feedValue = value => value.replace(/\\([,;\\])/g, '$1');
 for (const row of christmasWeek) {
   await page.clock.setFixedTime(new Date(row.date + 'T12:00:00Z'));
   await page.goto(base + '/');
   const title = page.locator('.today-panel .observance-title-link').filter({hasText: row.title}).first();
   await title.waitFor();
   assert.equal((await title.innerText()).trim(), row.title);
   const query = new URLSearchParams({date:row.date, locale:'pt', tradition:'roman-catholic', country:'PT', timezone:'Europe/Lisbon'});
   const response = await fetch(base + '/api/v1/today?' + query);
   assert.equal(response.status, 200);
   const payload = await response.json();
   assert.ok(payload.data.some(item => item.id === (row.publicId ?? row.id) && item.name === row.title), row.date);
   const matching = events.filter(block => !block.includes('STATUS:CANCELLED') && block.includes('DTSTART;VALUE=DATE:' + row.date.replaceAll('-', '')));
   assert.equal(matching.length, 1, row.date);
   const expectedUid = row.date === '2027-01-03'
     ? 'calculated:roman-portugal:2027-01-03-2027-01-03@santosdodia.com'
     : (row.publicId ?? row.id) + '-' + row.date + '@santosdodia.com';
   assert.ok(matching[0].includes('UID:' + expectedUid), row.date);
   const summary = matching[0].split(/\r?\n/).find(line => line.startsWith('SUMMARY:'));
   assert.equal(feedValue(summary.slice(8)), row.title, row.date);
   checks.push(row.date + ' | ' + row.id + ' | ' + row.title);
 }
 const report={commit:process.env.GITHUB_SHA??'local',scope:'Chromium against local production build; not deployed production',passed:true,checks};fs.mkdirSync(root+'/staging/calendar-browser',{recursive:true});fs.writeFileSync(root+'/staging/calendar-browser/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 } finally {
   await browser?.close();
   if (server && server.exitCode === null && server.signalCode === null) {
     const stopped = new Promise(resolve => server.once('exit', resolve));
     server.kill('SIGTERM');
     await stopped;
   }
   fs.rmSync(state, { recursive:true, force:true });
 }
