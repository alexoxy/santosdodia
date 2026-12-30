import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sha256,compileEdition} from './approved-edition.mjs';
import {readRecoveryPin,inspectRecoveryArchive,readApprovedRecoveryArchive,installRecoveryAssets} from './calendar-recovery-archive.mjs';
import {finalizeRelease,verifyReleaseForDeployment,publicBuildEnvironment} from './release-package.mjs';

const old='stephen-first-martyr-2026-12-26@santosdodia.com',canonical='rc:StStephenProtomartyr-2026-12-26@santosdodia.com';
const iso=d=>d.toISOString().slice(0,10).replaceAll('-','');
function event(date,uid,retired=false){const day=new Date(date);day.setUTCDate(day.getUTCDate()+1);return ['BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20261227T140000Z','DTSTART;VALUE=DATE:'+iso(date),'DTEND;VALUE=DATE:'+iso(day),...(retired?['SEQUENCE:1','STATUS:CANCELLED']:['SUMMARY:Fixture']),'END:VEVENT']}
function edition(year,bridge,tail){const lines=['BEGIN:VCALENDAR','VERSION:2.0','X-SANTOSDIA-FEED-MODE:rolling',`X-SANTOSDIA-YEARS:${year},${year+1}`];
 const start=bridge?Date.UTC(year-1,11,25):Date.UTC(year,0,1);
 for(let date=new Date(start);date.getTime()<Date.UTC(year+2,0,1);date.setUTCDate(date.getUTCDate()+1)){const value=iso(date);lines.push(...event(date,value==='20261226'?canonical:`fixture-${value}@santosdodia.com`));}
 if(tail)lines.push(...event(new Date('2026-12-26T00:00:00Z'),old,true));
 return Buffer.from(lines.concat('END:VCALENDAR','').join('\r\n'));
}
const member=(variant,b)=>({variant,sha256:sha256(b),base64:b.toString('base64')});
function fixture(){const receipt=Buffer.from(JSON.stringify({fixtureOnly:true,notApproved:true}));return {schemaVersion:1,sourceReceiptSha256:sha256(receipt),sourceReceiptBase64:receipt.toString('base64'),members:[member('2026-rolling',edition(2026,false,true)),member('2027-bridge',edition(2027,true,true)),member('2027-tail',edition(2027,false,true)),member('2027-post-tail',edition(2027,false,false))]}}
function pack(archive=fixture()){const bytes=Buffer.from(JSON.stringify(archive));const pin={schemaVersion:1,id:'id:recovery-fixture',revision:'r1',sha256:sha256(bytes),sourceReceiptSha256:archive.sourceReceiptSha256};return {bytes,pin,pinJson:JSON.stringify(pin)}}
test('one pinned download restores four complete windows, including 2028 leap day and bounded cancellations',async()=>{const p=pack();let calls=0;const archive=await readApprovedRecoveryArchive({pinJson:p.pinJson,accessToken:'fixture-token',fetchImpl:async(url,request)=>{calls++;assert.equal(url,'https://content.dropboxapi.com/2/files/download');assert.deepEqual(JSON.parse(request.headers['Dropbox-API-Arg']),{path:'rev:r1'});return new Response(p.bytes,{headers:{'dropbox-api-result':JSON.stringify({id:p.pin.id,rev:p.pin.revision,size:p.bytes.length})}})}});assert.equal(calls,1);assert.equal(archive.files.size,4);assert.deepEqual(Object.values(archive.reports).map(x=>[x.days,x.cancelled]),[[730,1],[738,1],[731,1],[731,0]]);
 const dir=await mkdtemp(join(tmpdir(),'recovery-pack-'));try{const hashes=await installRecoveryAssets(dir,archive);for(const [path,digest] of Object.entries(hashes))assert.equal(sha256(await readFile(join(dir,path))),digest);await assert.rejects(installRecoveryAssets(dir,archive),/EEXIST/);const env=publicBuildEnvironment({SDD_CALENDAR_RECOVERY_PIN_JSON:p.pinJson,DROPBOX_REFRESH_TOKEN:'private'},[],'production',archive.index);assert.equal(env.SDD_CALENDAR_RECOVERY_PIN_JSON,undefined);assert.equal(env.DROPBOX_REFRESH_TOKEN,undefined);assert.deepEqual(JSON.parse(env.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX),archive.index);assert.ok(!env.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX.includes(p.pin.id));}finally{await rm(dir,{recursive:true,force:true})}
});
test('reject correctly pinned partial/tampered/duplicate/out-of-window editions and unapproved source receipt',()=>{for(const modify of [a=>a.sourceReceiptBase64=Buffer.from('different source receipt').toString('base64'),a=>a.members.pop(),a=>a.members[1]=a.members[0],a=>a.members[0].sha256='0'.repeat(64),a=>{const s=Buffer.from(a.members[2].base64,'base64').toString();a.members[2]=member('2027-tail',Buffer.from(s.replace(/BEGIN:VEVENT\r\nUID:fixture-20280229@[^]*?END:VEVENT\r\n/,'')))},a=>{const s=Buffer.from(a.members[3].base64,'base64').toString();a.members[3]=member('2027-post-tail',Buffer.from(s.replace('END:VCALENDAR\r\n',s.match(/BEGIN:VEVENT\r\n[^]*?END:VEVENT\r\n/)[0]+'END:VCALENDAR\r\n')))},a=>{a.members[3]=member('2027-post-tail',edition(2027,false,true))},a=>{a.members[1]=member('2027-bridge',edition(2027,false,true))}]){const a=fixture();modify(a);const p=pack(a);assert.throws(()=>inspectRecoveryArchive(p.bytes,p.pin));}const p=pack();assert.throws(()=>inspectRecoveryArchive(p.bytes,{...p.pin,sourceReceiptSha256:'b'.repeat(64)}),/inventory mismatch/);assert.throws(()=>readRecoveryPin(''),/Missing/);});
test('same protected receipt binds calendar pin and every installed asset; tampering fails before upload',async()=>{const p=pack(),calendar=inspectRecoveryArchive(p.bytes,p.pin),dir=await mkdtemp(join(tmpdir(),'recovery-receipt-'));try{await mkdir(join(dir,'assets'));await writeFile(join(dir,'worker.js'),'export default {}');const prose=Buffer.from('# Fixture\n\nTexto de teste.\n\n## Fontes\n- [Fonte](https://example.test/)\n');const entry={sourceId:'id:source',revision:'r1',sha256:sha256(prose),slug:'fixture',locale:'pt-PT',observanceId:'rc:Fixture',profileId:'fixture',snapshotId:'id:snapshot',snapshotRevision:'s1'};const approvalBytes=Buffer.from(JSON.stringify({schemaVersion:1,edition:'fixture',scope:'approved-for-publication',entries:[entry]})),approvalDigest=sha256(approvalBytes);const edition=await compileEdition({approvalBytes,approvalDigest,fetchRevision:async(id,revision)=>({id,revision,bytes:prose})});await installRecoveryAssets(join(dir,'assets'),calendar);const calendarRecoveryPinDigest=sha256(p.pinJson);await finalizeRelease({buildRoot:dir,edition,calendarRecoveryPinDigest});const args={buildRoot:dir,approvalBytes,approvalDigest,branch:'main',calendarRecoveryPinDigest};await verifyReleaseForDeployment(args);await assert.rejects(verifyReleaseForDeployment({...args,calendarRecoveryPinDigest:'0'.repeat(64)}),/Calendar recovery pin mismatch/);await writeFile(join(dir,'assets',[...calendar.files.keys()][0]),'bad');await assert.rejects(verifyReleaseForDeployment(args),/package changed/);}finally{await rm(dir,{recursive:true,force:true})}});

test('overlapping windows preserve event timestamps even with unordered members', () => {
  function verify(replace) {
    const archive = fixture();
    const row = archive.members[3];
    const body = Buffer.from(row.base64, 'base64').toString();
    archive.members[3] = member(row.variant, Buffer.from(replace(body)));
    archive.members.reverse();
    const {bytes, pin} = pack(archive);
    return inspectRecoveryArchive(bytes, pin);
  }
  const later = body => body.replace('DTSTAMP:20261227', 'DTSTAMP:20261228');
  const changed = body => body.replace('SUMMARY:Fixture', 'SUMMARY:Revised');
  assert.throws(() => verify(later), /Unchanged recovery event/);
  assert.throws(() => verify(changed), /Changed recovery event/);
  assert.throws(() => verify(body => body.replace('DTSTAMP:', 'X-REMOVED:')), /Invalid recovery event timestamp/);
  assert.equal(verify(body => changed(later(body))).files.size, 4);
});

test('a different UID cannot silently replace an active event on a retained date', () => {
  for (const index of [1, 2, 3]) {
    const archive = fixture();
    const row = archive.members[index];
    const date = index === 1 ? '20261225' : '20270103';
    const original = 'UID:fixture-' + date + '@santosdodia.com';
    const body = Buffer.from(row.base64, 'base64').toString();
    assert.ok(body.includes(original));
    archive.members[index] = member(row.variant, Buffer.from(body.replace(original, 'UID:replacement@example.test')));
    const {bytes, pin} = pack(archive);
    assert.throws(() => inspectRecoveryArchive(bytes, pin), /Active recovery UID disappeared/);
  }
});
