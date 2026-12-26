import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fetchCalendar } from './fetch-portugal-snl-agenda.mjs';
import { verifyReviewedSnlSnapshot } from './replay-approved-portugal-snl.mjs';
const body='BEGIN:VCALENDAR\nBEGIN:VEVENT\nEND:VEVENT\nEND:VCALENDAR\n';
for(const status of [401,403,404,429]) {
  let attempts=0;
  await assert.rejects(fetchCalendar(undefined,{fetchImpl:async()=>{attempts++;return new Response('',{status})},sleepImpl:async()=>assert.fail('Permanent error must not retry')}),new RegExp('HTTP '+status));
  assert.equal(attempts,1);
}
let attempts=0;
const result=await fetchCalendar(undefined,{fetchImpl:async()=>++attempts===1?new Response('',{status:503}):new Response(body),sleepImpl:async()=>{}});
assert.equal(attempts,2); assert.equal(result.body,body);
attempts=0;
await assert.rejects(fetchCalendar(undefined,{fetchImpl:async()=>{attempts++;return new Response('<html>denied</html>')},sleepImpl:async()=>assert.fail('Invalid content must not retry')}),/not a usable/);
assert.equal(attempts,1);
// Synthetic source only; never publish or generate real approval from a test.
const bytes=Buffer.from('BEGIN:VCALENDAR\n'+Array.from({length:365},(_,i)=>'BEGIN:VEVENT\nUID:fixture-'+i+'\nEND:VEVENT\n').join('')+'END:VCALENDAR\n');
const sha=createHash('sha256').update(bytes).digest('hex');
const source='https://www.liturgia.pt/agenda/agenda.ics';
const approval={releaseScope:'roman-catholic-pt-2026-overlay-v2',year:2026,approved:true,approvalMode:'explicit-project-owner-instruction',approvalScope:'liturgical-decisions-only',productionWriteAllowed:false,safety:{newOrChangedBlockingDeltaRequiresNewApproval:true,automaticFutureProductionWrites:false,d1ProductionReleaseRequiresSeparateReleaseGate:true},preparedPlan:{snlIcsSha256:sha}};
const manifest={schemaVersion:1,sourceId:'portugal-national-liturgy-secretariat',jurisdictionId:'PT',churchId:'roman-catholic',canonicalSubscriptionUrl:source,sourceUrl:source,sha256:sha,byteSize:bytes.length,publicationAllowed:false,productionMutation:false,eventCount:365,retrievedAt:'2026-08-15T12:00:00Z'};
assert.equal(verifyReviewedSnlSnapshot({bytes,manifest,approval}).freshAcquisition,false);
assert.throws(()=>verifyReviewedSnlSnapshot({bytes:Buffer.concat([bytes,Buffer.from('x')]),manifest,approval}),/Unapproved/);
assert.throws(()=>verifyReviewedSnlSnapshot({bytes,manifest,approval:{...approval,approved:false}}),/Unapproved/);
assert.throws(()=>verifyReviewedSnlSnapshot({bytes,manifest:{...manifest,productionMutation:true},approval}),/manifest mismatch/);
console.log('SNL source recovery: four permanent HTTP statuses, transient retry, malformed content and exact historical approval checks passed.');

const { verifyPackage } = await import('./restore-archived-portugal-snl.mjs');
const archiveFixture = Buffer.from('synthetic archive bytes');
const pinFixture = { bytes: archiveFixture.length, sha256: createHash('sha256').update(archiveFixture).digest('hex') };
assert.doesNotThrow(() => verifyPackage(archiveFixture, pinFixture));
const changed = Buffer.from(archiveFixture); changed[0] ^= 1;
assert.throws(() => verifyPackage(changed, pinFixture), /do not match/);
assert.throws(() => verifyPackage(archiveFixture.subarray(0, -1), pinFixture), /do not match/);
console.log('Pinned archive integrity checks passed.');
