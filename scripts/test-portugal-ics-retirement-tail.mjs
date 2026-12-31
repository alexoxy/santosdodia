import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-ics-retirement-'));
function compile(file, name, rewrites = []) {
  let code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [from,to] of rewrites) {
    assert.ok(code.includes(from), `Expected import or source in ${file}: ${from}`);
    code = code.replaceAll(from,to);
  }
  fs.writeFileSync(path.join(temp,name),code);
}
const realDate = globalThis.Date;
try {
  compile('lib/portugal-ics-retirement.ts','retirement.mjs', [["from './ical-serialization'", "from './ical.mjs'"]]);
  compile('lib/coptic-ics-retirement.ts','coptic.mjs');
  compile('lib/ical-serialization.ts','ical.mjs');
  compile('lib/knowledge/rolling-materialization.ts','rolling.mjs');
  fs.copyFileSync('lib/calendar-recovery-validation.mjs',path.join(temp,'calendar-recovery-validation.mjs'));
  compile('lib/calendar-feed-recovery.ts','recovery.mjs', [
    ["from './knowledge/rolling-materialization'", "from './rolling.mjs'"],
    ["from './portugal-ics-retirement'", "from './retirement.mjs'"],
    ["from '@opennextjs/cloudflare'", "from './fixtures.mjs'"],
  ]);
  const route=fs.readFileSync('app/api/ical/[feed]/route.ts','utf8');
  fs.writeFileSync(path.join(temp,'bindings.mjs'), 'export default ' + fs.readFileSync('data/portugal-shared-observance-bindings.json','utf8'));
  const imports = [
    ['data/portugal-shared-observance-bindings.json','bindings.mjs'],
    ['lib/coptic-ics-retirement','coptic.mjs'],
    ['lib/calendar-feed-recovery','recovery.mjs'],
    ['lib/ical-serialization','ical.mjs'],
    ['lib/knowledge/rolling-materialization','rolling.mjs'],
    ['lib/portugal-ics-retirement','retirement.mjs']
  ];
  let output=ts.transpileModule(route,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
  output=output.replace(/from "\.\.\/\.\.\/\.\.\/\.\.\/([^"]+)"/g,(_,name)=>`from "./${imports.find(([p])=>p===name)?.[1]??'fixtures.mjs'}"`);
  fs.writeFileSync(path.join(temp,'route.mjs'), output);
  fs.writeFileSync(path.join(temp,'fixtures.mjs'), `
    export const state={rows:[],historic:[],failed:false,historicalFailed:false,historyCalls:0,pin:null,asset:null};
    export const availableFeeds={'roman-catholic':'roman-catholic','anglican':'anglican'};
    export const parseTradition=v=>v||undefined, parseCategory=v=>v||undefined, traditionLabel=(_copy,v)=>v;
    export const romanRankLabel=v=>v, getCanonicalPeopleForObservance=()=>[], localizedSummary=()=>undefined;
    export const normalizeLocale=v=>v||'pt', ui={pt:{calendarTitle:'Calendar',calendarIntro:'Calendar',saint:'Saint'},en:{calendarTitle:'Calendar',calendarIntro:'Calendar',saint:'Saint'}};
    export const displayObservanceName=(names,locale,name)=>names?.[locale]??name, displayPatronages=()=>[];
    export const getPublicAllObservances=()=>[], getPublicObservancesForDate=()=>[];
    export const calendarEventUid=item=>item.uid, SITE_ORIGIN='https://www.santosdodia.com';
    export async function mergePublishedCalendarRange(_curated,{fromDate,toDate}){
      const historic=fromDate===toDate || fromDate==='2026-12-25';if(historic)state.historyCalls++;
      if(state.stalled === (historic ? 'historical' : fromDate)) return new Promise(()=>{});
      const failed=historic?state.historicalFailed:state.failed;
      return {items:failed?[]:historic?[...state.historic,...state.bridge].filter(o=>o.dateISO>=fromDate&&o.dateISO<=toDate):state.rows.filter(o=>o.dateISO>=fromDate&&o.dateISO<=toDate),meta:{d1:{status:failed?'fallback-error':state.bounded?'bounded':'ok',withheldByAdapter:0},calculatedTemporale:0,sourceMode:'published-d1+approved-repository'}};
    }
    export async function getCloudflareContext(){return {env:{SDD_ICS_ROMAN_PT_PT_2027_SHA256:state.pin,SDD_ICS_ROMAN_PT_PT_2027_POST_TAIL_SHA256:state.postTailPin,ASSETS:{fetch:async request=>{const bytes=state.packaged?.get(new URL(request.url).pathname)??state.asset;return bytes?new Response(bytes):new Response('not found',{status:404})}}}}}
  `);
  const load=name=>import(pathToFileURL(path.join(temp,name)).href);
  const {GET}=await load('route.mjs');
  const {state}=await load('fixtures.mjs');
  const {STEPHEN_RETIRED_UID:old,STEPHEN_CANONICAL_UID:canonical,hasStephenCancellation,needsStephenRetirementTail}=await load('retirement.mjs');
  function clock(iso){const fixed=realDate.parse(iso);globalThis.Date=class extends realDate {constructor(...args){super(...(args.length?args:[fixed]))}static now(){return fixed}}}
  const make=(uid,dateISO,extras={})=>({uid,id:uid.split('@')[0],dateISO,name:uid,names:{pt:uid,en:uid},traditions:['roman-catholic'],category:'saint',calendarSystem:'gregorian',rankCode:'feast',sourceIds:[],...extras});
  const st=make(canonical,'2026-12-26',{sourceIds:['d1:snl-pt-2026-12-26-1fdab414ed1c3a0cf8d7b4d4']});
  const fullYear=(year)=>{const items=[];for(let date=new realDate(Date.UTC(year,0,1));date.getUTCFullYear()===year;date.setUTCDate(date.getUTCDate()+1)){const iso=date.toISOString().slice(0,10);items.push(make('future-'+iso+'@santosdodia.com',iso))}return items};
  const future=[...fullYear(2027),...fullYear(2028)];
  state.bridge=[25,27,28,29,30,31].map(day=>make('dec-'+day+'@santosdodia.com','2026-12-'+day));
  state.rows=[...fullYear(2026).filter(item=>item.dateISO<'2026-12-25'),st,...state.bridge,...future];state.historic=[st];
  const base='https://www.santosdodia.com/api/ical/';
  async function get(feed='roman-catholic?locale=pt&country=PT'){const nextUrl=new URL(base+feed);return GET({nextUrl,headers:new Headers()},{params:Promise.resolve({feed:nextUrl.pathname.split('/').at(-1)})})}
  const events=text=>text.replace(/\r?\n[ \t]/g,'').split('BEGIN:VEVENT').slice(1).map(block=>block.split('END:VEVENT')[0]);
  const uids=text=>events(text).map(event=>event.match(/^UID:(.+)$/m)[1].trim());
  clock('2026-12-31T23:59:59Z');
  const beforeTransfer = state.rows;
  const marchUid = 'calculated:roman-portugal:2027-03-25-2027-03-25@santosdodia.com';
  const original = 'annunciation-2027-03-25@santosdodia.com';
  const ferial = 'calculated:roman-portugal:2027-04-05-2027-04-05@santosdodia.com';
  const replacement = make('rc:Annunciation-2027-04-05@santosdodia.com','2027-04-05',{
    id:'rc:Annunciation',rankCode:'solemnity',countries:['PT'],sourceIds:['d1:snl-pt-2027-04-05-d3632e378b9ef2af4e9b2d94']
  });
  state.rows = beforeTransfer.filter(o=>!['2027-03-25','2027-04-05'].includes(o.dateISO))
    .concat(make(marchUid,'2027-03-25'),replacement);
  const transferEvents = events(await (await get()).text());
  const byUid = (uid) => transferEvents.filter(e=>e.includes('\r\nUID:'+uid+'\r\n'));
  assert.equal(byUid(original).length,1);
  assert.match(byUid(original)[0],/DTSTART;VALUE=DATE:20270405/);
  assert.match(byUid(original)[0],/SEQUENCE:1/);
  assert.equal(byUid(ferial).length,1);
  assert.match(byUid(ferial)[0],/STATUS:CANCELLED/);
  assert.equal(byUid(marchUid).length,1);
  replacement.sourceIds=[];
  assert.ok(!uids(await (await get()).text()).includes(original));
  state.rows = beforeTransfer;
  const dec=await (await get()).text();assert.ok(hasStephenCancellation(dec));assert.ok(uids(dec).includes(canonical));assert.equal(state.historyCalls,0);
  // Subscriber did not refresh in December. Their first corrected feed is January.
  clock('2027-01-01T00:00:00Z');
  const janResponse=await get();assert.equal(janResponse.status,200);const jan=await janResponse.text();
  assert.ok(jan.includes('X-SANTOSDIA-YEARS:2027,2028'));assert.ok(hasStephenCancellation(jan));
  assert.deepEqual(uids(jan).sort(),[old,canonical,...state.bridge.map(o=>o.uid),...future.map(o=>o.uid)].sort());assert.equal(state.historyCalls,1);
  const stored=new Set([old,canonical]);for(const event of events(jan)){const uid=event.match(/^UID:(.+)$/m)[1].trim();if(event.includes('STATUS:CANCELLED'))stored.delete(uid);else stored.add(uid)}
  assert.ok(!stored.has(old));assert.ok(future.every(o=>stored.has(o.uid)));
  for(const feed of ['anglican?locale=pt&country=PT','roman-catholic?locale=pt&country=BR','roman-catholic?locale=pt&country=PT&year=2027','roman-catholic?locale=pt&country=PT&category=saint']){
    const response=await get(feed);assert.equal(response.status,200);assert.ok(!hasStephenCancellation(await response.text()));
  }
  assert.equal(state.historyCalls,1,'Unapproved scopes must not read historical day');
  const sha=async text=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))).toString('hex');
  state.failed=true;state.asset=jan;state.pin=await sha(jan);const fallback=await get();assert.equal(fallback.status,200);assert.equal(await fallback.text(),jan);
  const incompleteBridge=jan.replace(/BEGIN:VEVENT\r\nUID:dec-25@[^]*?END:VEVENT\r\n/,'');
  state.asset=incompleteBridge;state.pin=await sha(incompleteBridge);
  assert.equal((await get()).status,503,'Even a pinned edition must cover every bridge date');
  state.asset=jan;state.pin=await sha(jan);state.failed=false;
  for (const stalled of ['2028-01-01','historical']) {
    state.stalled=stalled;
    const recovery=await get();
    assert.equal(recovery.status,200);
    assert.equal(await recovery.text(),jan,'One stalled read must recover the full pinned edition');
  }
  state.stalled=null;state.bounded=true;
  assert.equal(await (await get()).text(),jan,'A capped year cannot replace the last complete edition');
  const filtered=await get('roman-catholic?country=PT&locale=pt&category=saint');
  assert.equal(filtered.status,503);assert.equal(filtered.headers.get('Cache-Control'),'no-store');
  assert.equal(filtered.headers.get('Retry-After'),'300');
  state.bounded=false;state.failed=true;
  const missing=jan.replace(/BEGIN:VEVENT\r\nUID:stephen-first-martyr-2026-12-26@santosdodia\.com[\s\S]*?END:VEVENT\r\n/,'');
  assert.ok(!hasStephenCancellation(missing));state.asset=missing;state.pin=await sha(missing);assert.equal((await get()).status,503);
  state.failed=false;state.historicalFailed=true;state.asset=jan;state.pin=await sha(jan);assert.equal(await (await get()).text(),jan);
  state.asset=null;state.pin=null;assert.equal((await get()).status,503);
  state.historicalFailed=false;state.historic=[make(old,'2026-12-26'),st];assert.equal((await get()).status,503);
  state.historic=[{...st,sourceIds:['unverified']}];assert.equal((await get()).status,503);
  state.historic=[st];
  clock('2027-01-07T23:59:59Z');
  assert.match((await get()).headers.get('cache-control'), /s-maxage=1, stale-while-revalidate=0/);
  clock('2027-01-08T00:00:00Z');
  const q1=await (await get()).text();
  assert.ok(hasStephenCancellation(q1,true));assert.ok(!uids(q1).includes(canonical));
  state.failed=true;assert.equal((await get()).status,503,'January bridge must expire');
  state.failed=false;clock('2027-03-31T23:59:59Z');const terminal=await get();assert.equal(terminal.status,200);assert.equal(terminal.headers.get('cache-control'),'public, max-age=0, s-maxage=1, stale-while-revalidate=0');
  const before=state.historyCalls;clock('2027-04-01T00:00:00Z');
  const april=await (await get()).text();assert.equal(hasStephenCancellation(april),false);assert.equal(state.historyCalls,before);
  state.failed=true;state.asset=jan;state.pin=await sha(jan);
  assert.equal((await get()).status,503,'An April outage must not replay the expired January cancellation');
  const empty=april.replace(/BEGIN:VEVENT[\s\S]*?END:VEVENT\r\n/g,'');
  const oneYear=april.replace(/BEGIN:VEVENT\r\nUID:future-2028[\s\S]*?END:VEVENT\r\n/,'');
  const duplicate=april.replace('END:VCALENDAR\r\n',april.match(/BEGIN:VEVENT\r\n[\s\S]*?END:VEVENT\r\n/)[0]+'END:VCALENDAR\r\n');
  const brokenDate=april.replace('DTEND;VALUE=DATE:20270102','DTEND;VALUE=DATE:20270103');
  for(const invalid of [empty, oneYear, duplicate, brokenDate, april.replace('END:VCALENDAR',''), april.replace('END:VEVENT','')]){
    state.asset=invalid;state.pin=await sha(invalid);assert.equal((await get()).status,503);
  }
  state.asset=april;state.pin=await sha(april);
  assert.equal(await (await get()).text(),april,'A current legacy pin stays usable after expiry');
  state.pin=await sha(q1);state.postTailPin=await sha(april);
  const releasePath='/calendar/releases/roman-pt/pt/2027-2028/';
  state.asset=null;
  state.packaged=new Map([[releasePath+state.pin+'.ics',q1],[releasePath+state.postTailPin+'.ics',april]]);
  clock('2027-03-31T23:59:59Z');
  assert.equal(await (await get()).text(),q1,'Use the pinned Q1 bytes until expiry');
  clock('2027-04-01T00:00:00Z');
  assert.equal(await (await get()).text(),april,'Use the prepackaged April edition on the same subscription');
  const priorIndex=process.env.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX;
  try {
    process.env.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX=JSON.stringify({'2027-tail':state.pin,'2027-post-tail':state.postTailPin});
    state.pin='0'.repeat(64);state.postTailPin='0'.repeat(64);
    assert.equal(await (await get()).text(),april,'Protected build index selects exact approved bytes rather than mutable binding');
    clock('2027-03-31T23:59:59Z');assert.equal(await (await get()).text(),q1);
    clock('2027-01-01T00:00:00Z');assert.equal((await get()).status,503,'Missing bridge cannot fall back to another packaged edition');
  } finally { if(priorIndex===undefined)delete process.env.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX;else process.env.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX=priorIndex; }
  assert.equal(needsStephenRetirementTail(2027,realDate.parse('2027-03-31T23:59:59Z')),true);
  assert.equal(needsStephenRetirementTail(2027,realDate.parse('2027-04-01T00:00:00Z')),false);
  console.log('Exact route and recovery code with isolated fixture data: missed January refresh, bounded history, source proof, scope exclusions, pinned fallback rejection, preserved 2027/28 UIDs and expiry passed. Client model is simulated; no real client retirement claim.');
} finally {
  globalThis.Date=realDate;
  fs.rmSync(temp,{recursive:true,force:true});
}
