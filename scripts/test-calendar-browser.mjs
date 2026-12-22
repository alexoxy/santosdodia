import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href);
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const server=spawn('node',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3108'],{cwd:root,stdio:'ignore'});
let browser;const checks=[];
try {
 for(let i=0;i<40;i++){try{await fetch('http://127.0.0.1:3108/api/v1/context');break;}catch{await new Promise(r=>setTimeout(r,250));}}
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
 const report={commit:process.env.GITHUB_SHA??'local',scope:'Chromium against local production build; not deployed production',passed:true,checks};fs.mkdirSync(root+'/staging/calendar-browser',{recursive:true});fs.writeFileSync(root+'/staging/calendar-browser/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
} finally {await browser?.close();server.kill('SIGTERM');}
