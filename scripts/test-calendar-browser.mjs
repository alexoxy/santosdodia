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
 const unexpectedRequests=[];
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1'){
   // The existing AdSense ownership bootstrap is intentionally retained but
   // never contacted by this isolated test. No other external loads allowed.
   if(!(url.origin==='https://pagead2.googlesyndication.com'&&url.pathname==='/pagead/js/adsbygoogle.js'))unexpectedRequests.push(url.origin);
   return route.abort();
 }return route.continue();});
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
   const address = page.locator('#sync-address');
   await page.waitForFunction(() => document.querySelector('#sync-address')?.value?.includes('country=PT'));
   const url = new URL(await address.inputValue());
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
 const copticSnapshot = await fetch(base + '/api/ical/coptic-orthodox?locale=pt&year=2027');
 assert.equal(copticSnapshot.status, 200);
 const snapshot = await copticSnapshot.text();
 assert.ok(!snapshot.includes('STATUS:CANCELLED'));
 const nayrouz = snapshot.split('BEGIN:VEVENT').find(block => block.includes('UID:nayrouz-2027-09-11@santosdodia.com'));
 assert.ok(nayrouz?.includes('DTSTART;VALUE=DATE:20270912') && nayrouz.includes('SEQUENCE:1'));
 checks.push('Coptic 2027 snapshot retains the published Nayrouz UID on its corrected date and excludes rolling cancellations');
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
 await page.goto('http://127.0.0.1:3108/calendar/subscribe?tradition=roman-catholic&country=PT&locale=es');
 await page.waitForFunction(()=>document.querySelector('.language-picker select')?.value==='es');
 await page.waitForFunction(()=>document.querySelector('#sync-address')?.value==='https://www.santosdodia.com/api/ical/roman-catholic?locale=es&country=PT');
 checks.push('explicit locale deep link yields stable Spanish Portugal feed');
 await page.setViewportSize({width:360,height:800});
 await page.locator('#sync-language').selectOption('pt');
 await page.locator('#sync-category').selectOption('marian');
 const expected='https://www.santosdodia.com/api/ical/roman-catholic?locale=pt&country=PT&category=marian';
 assert.equal(await page.locator('#sync-address').inputValue(),expected);
 assert.equal(await page.locator('#sync-country').inputValue(),'PT');
 assert.equal(await page.locator('.language-picker select').inputValue(),'es');
 assert.equal(await page.locator('.personal-calendar-subscription a[download],.personal-calendar-subscription a[href^="/api/ical/"]').count(),0);
 const clientLinks=await page.locator('.personal-calendar-subscription a').evaluateAll(links=>links.map(a=>a.href));
 assert.ok(clientLinks.includes(expected.replace('https:','webcal:')));
 assert.ok(clientLinks.includes('https://calendar.google.com/calendar/u/0/r/settings/addbyurl'));
 assert.ok(clientLinks.some(href=>href.includes('url='+encodeURIComponent(expected))));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 checks.push('mobile: independent feed language and Marian filter, copyable permanent URL and three subscription clients; no download');
 const summary=page.locator('.calendar-selection-context');
 assert.ok((await summary.innerText()).includes('Celebraciones marianas'));
 assert.ok((await summary.innerText()).includes('português'));
 assert.ok((await summary.innerText()).includes('suscripción diferente'));
 const primary=await page.locator('.personal-calendar-subscription a').first().boundingBox();
 const address=await page.locator('#sync-address').boundingBox();
 assert.ok(primary.y<address.y,'Calendar clients should precede technical URL');
 await page.locator('#sync-category').selectOption('fast');
 assert.equal(await page.locator('#sync-address,.personal-calendar-subscription a').count(),0);
 assert.ok((await summary.innerText()).includes('ayuno'));
 await page.locator('#sync-category').selectOption('marian');
 checks.push('selection summary tracks category and event language; empty fast category withheld; client actions precede technical URL');
 const nextYear=new Date().getUTCFullYear()+1;
 await page.locator('#preview-year').selectOption(String(nextYear));
 await page.locator('#preview-month').selectOption('5');
 const previewRequest=page.waitForResponse(response=>response.url().includes('/api/v1/observances?')&&response.url().includes('month=5'));
 await page.locator('.personal-calendar-preview button').click();
 const previewResponse=await previewRequest;
 assert.equal(previewResponse.status(),200);
 const previewData=await previewResponse.json();
 assert.equal(previewData.meta.locale,'pt');
 assert.equal(previewData.meta.filters.country,'PT');
 assert.equal(previewData.meta.filters.category,'marian');
 assert.equal(previewData.meta.year,nextYear);
 await page.waitForFunction(()=>document.querySelector('.personal-calendar-preview [aria-live]')?.textContent?.trim().length>0);
 const displayed=await page.locator('.personal-calendar-preview li').allTextContents();
 assert.ok(previewData.data.length>0,'Expected at least one May Marian observance');
 assert.equal(displayed.length,Math.min(6,previewData.data.length));
 for(let index=0;index<displayed.length;index++)assert.ok(displayed[index].includes(previewData.data[index].name));
 assert.equal(await page.locator('#sync-address').inputValue(),expected);
 const ics=await (await fetch(expected.replace('https://www.santosdodia.com','http://127.0.0.1:3108'))).text();
 assert.ok(ics.includes('X-SANTOSDIA-FEED-MODE:rolling'));
 for(const item of previewData.data.slice(0,6)) assert.ok(ics.includes(`UID:${item.id}-${item.dateISO}@santosdodia.com`),'Preview event missing from permanent feed');
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await page.locator('.personal-calendar-subscription button').first().click();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),expected);
 await page.locator('#sync-country').selectOption('GLOBAL');
 assert.equal(await page.locator('#sync-address,.personal-calendar-preview').count(),0);
 checks.push(`real monthly API preview: ${displayed.length} displayed / ${previewData.data.length} matching events; same country/category/locale and UIDs; copied exact rolling URL; unready context hides actions`);

 await page.goto('http://127.0.0.1:3108/calendar/subscribe?tradition=coptic-orthodox&country=GLOBAL&locale=it');
 await page.waitForFunction(()=>{const s=document.querySelectorAll('.filter-group select');return document.querySelector('.language-picker select')?.value==='it'&&s[0]?.value==='coptic-orthodox'&&s[1]?.value==='GLOBAL'});
 assert.equal(await page.locator('#sync-address,.personal-calendar-subscription a').count(),0);
 checks.push('explicit GLOBAL and Church survive hydration; unready feed withheld');
 await page.goto('http://127.0.0.1:3108/calendar');
 await region.waitFor();
 await page.locator('.filter-panel select').nth(0).selectOption('roman-catholic');
 await region.selectOption('PT');
 await page.locator('.filter-panel select').nth(1).selectOption('marian');
 const contextualLink=page.locator('.calendar-selection-context a');
 const contextualTarget=new URL(await contextualLink.getAttribute('href'),'http://127.0.0.1:3108');
 assert.equal(contextualTarget.searchParams.get('category'),'marian');
 assert.equal(contextualTarget.searchParams.get('country'),'PT');
 assert.equal(contextualTarget.searchParams.get('tradition'),'roman-catholic');
 await contextualLink.click();
 await page.waitForFunction(()=>document.querySelector('#sync-category')?.value==='marian');
 assert.equal(await page.locator('#sync-country').inputValue(),'PT');
 checks.push('calendar explorer contextual action preserves Church, region and category in guide');
 const territories=await (await fetch('http://127.0.0.1:3108/api/v1/religious-holidays?mode=countries')).json();
 assert.equal(territories.meta.source,'local-iso-3166-1');
 assert.equal(territories.data.length,249);
 assert.equal(new Set(territories.data.map(item=>item.countryCode)).size,249);
 checks.push('249 local territories; country selector independent of public-holiday service');
 // The native browser help is present on every shared public shell, without
 // promising to create a bookmark or confusing it with the calendar feed.
 const labels={pt:'Favoritos do navegador',en:'Browser bookmarks',es:'Favoritos del navegador',it:'Preferiti del browser'};
 for(const locale of Object.keys(labels)){
  const path='/'+locale+'/guides/marian-calendar';
  await page.goto('http://127.0.0.1:3108'+path+'?token=synthetic-secret#test');
  const help=page.locator('.browser-favorites');
  assert.equal(await help.locator('summary').innerText(),labels[locale]);
  assert.equal(await help.locator('button').isVisible(),false);
  await help.locator('summary').focus();
  await page.keyboard.press('Enter');
  await help.locator('button').waitFor();
  await help.locator('button').click();
  assert.equal(await help.locator('input').inputValue(),'https://www.santosdodia.com'+path);
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'https://www.santosdodia.com'+path);
  assert.ok(await help.locator('[role=status]').innerText());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://www.santosdodia.com'+path);
  // A URL saved by the user preserves the exact locale on re-opening.
  await page.goto('http://127.0.0.1:3108'+path);
  assert.equal(await page.locator('html').getAttribute('lang'),locale);
 }
 await page.goto('http://127.0.0.1:3108/guardados?token=synthetic-secret');
 await page.locator('.browser-favorites summary').click();
 await page.locator('.browser-favorites button').click();
 assert.equal(await page.locator('.browser-favorites input').inputValue(),'https://www.santosdodia.com/');
 await page.goto('http://127.0.0.1:3108/calendar/subscribe?tradition=roman-catholic&country=PT&locale=pt');
 await page.locator('#sync-address').waitFor();
 const subscription=await page.locator('#sync-address').inputValue();
 await page.locator('.browser-favorites summary').click();
 await page.locator('.browser-favorites button').click();
 assert.equal(await page.locator('.browser-favorites input').inputValue(),'https://www.santosdodia.com/calendar/subscribe');
 assert.equal(await page.locator('#sync-address').inputValue(),subscription);
 checks.push('browser bookmark help: 4 languages, keyboard/mobile clean public URL, private URL fallback, unchanged subscription; no browser-chrome or home-screen test');
 assert.deepEqual(unexpectedRequests,[],'No external calendar dependency (existing ownership script blocked)');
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
