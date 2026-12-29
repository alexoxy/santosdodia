import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sha256,compileEdition} from './approved-edition.mjs';
import {assertEditionContinuity} from './edition-continuity.mjs';
import {finalizeRelease,verifyReleaseForDeployment} from './release-package.mjs';
import {materializeCrawlerDiscovery} from '../cloudflare/materialize-crawler-discovery.mjs';

const body=n=>Buffer.from('# '+n+'\n\nConteúdo fictício para ensaio.\n\n## Fontes\n- [Fonte](https://example.test/)\n');
const record=(name,b=body(name))=>({sourceId:'id:source-'+name,revision:'r1',sha256:sha256(b),slug:name,locale:'pt-PT',observanceId:'rc:'+name,profileId:name,snapshotId:'id:snapshot-'+name,snapshotRevision:'s1'});
const approval=(edition,entries)=>Buffer.from(JSON.stringify({schemaVersion:1,edition,scope:'approved-for-publication',entries}));
const p=record('old-saint'), q=record('new-saint');
const previous=approval('old',[p]),next=approval('next',[p,q]);
const args=(b=next)=>({approvalBytes:b,approvalDigest:sha256(b),mode:'retain-published',previousBytes:previous,previousDigest:sha256(previous)});
test('guard requires explicit pinned predecessor and rejects omitted route or context/identity substitution',()=>{
  assert.equal(assertEditionContinuity(args()),sha256('retain-published:'+sha256(previous)));
  assert.throws(()=>assertEditionContinuity({...args(),mode:undefined}),/predecessor required/);
  assert.throws(()=>assertEditionContinuity({...args(),previousDigest:'0'.repeat(64)}),/digest mismatch/);
  assert.throws(()=>assertEditionContinuity(args(approval('next',[q]))),/route omitted/);
  assert.throws(()=>assertEditionContinuity(args(approval('next',[{...p,profileId:'replacement'},q]))),/identity or context changed/);
  assert.throws(()=>assertEditionContinuity({...args(),mode:'first-edition'}),/cannot have a predecessor/);
  assert.equal(assertEditionContinuity({approvalBytes:previous,approvalDigest:sha256(previous),mode:'first-edition'}),sha256('first-edition'));
});
test('code-only production release with the identical approval retains the published route',()=>{
  const same={...args(previous),approvalBytes:previous,approvalDigest:sha256(previous)};
  assert.equal(assertEditionContinuity(same),sha256('retain-published:'+sha256(previous)));
  assert.throws(()=>assertEditionContinuity({...same,previousBytes:undefined}),/predecessor required/);
  assert.throws(()=>assertEditionContinuity({...same,previousDigest:undefined}),/predecessor required/);
});
test('protected production workflow cannot reset to first-edition or omit the predecessor',async()=>{
  const workflow=await readFile(new URL('../../.github/workflows/editorial-release-upload.yml',import.meta.url),'utf8');
  assert.equal([...workflow.matchAll(/SDD_EDITORIAL_CONTINUITY_MODE: retain-published/g)].length,2);
  assert.doesNotMatch(workflow,/secrets\.SDD_EDITORIAL_CONTINUITY_MODE/);
  for(const name of ['SDD_EDITORIAL_PREDECESSOR_JSON','SDD_EDITORIAL_PREDECESSOR_SHA256']){
    assert.equal(workflow.split(name+':?Missing protected published predecessor').length-1,2);
  }
  assert.match(workflow,/environment: dropbox-archive/);
  assert.match(workflow,/github\.sha == inputs\.expected_commit/);
  assert.match(workflow,/npm run cloudflare:release:upload/);
  assert.doesNotMatch(workflow,/npm run cloudflare:release:deploy/);
});
test('full second edition preserves previous exact page and adds a new page in a separate build, receipt binds predecessor',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sdd-continuity-'));
  try{
    const builds=await Promise.all(['v1','v2'].map(async n=>{let d=join(dir,n);await mkdir(join(d,'assets'),{recursive:true});await writeFile(join(d,'worker.js'),'export default {}');return d}));
    const provider=async(id,revision)=>({id,revision,bytes:body(id.slice('id:snapshot-'.length))});
    for(const [i,b] of [previous,next].entries()){
      const approvalDigest=sha256(b);
      const continuityDigest=i===0?assertEditionContinuity({approvalBytes:b,approvalDigest,mode:'first-edition'}):assertEditionContinuity(args());
      const edition=await compileEdition({approvalBytes:b,approvalDigest,fetchRevision:provider});
      await finalizeRelease({buildRoot:builds[i],edition,continuityDigest});
      const params={buildRoot:builds[i],approvalBytes:b,approvalDigest,branch:'main',continuityDigest};
      await verifyReleaseForDeployment(params);
      await assert.rejects(verifyReleaseForDeployment({...params,continuityDigest:'0'.repeat(64)}),/continuity mismatch/);
    }
    const route='assets/pt/santo/old-saint.html';
    assert.deepEqual(await readFile(join(builds[0],route)),await readFile(join(builds[1],route)));
    const newIndex=JSON.parse(await readFile(join(builds[1],'assets/pt/santo/indice.json'),'utf8'));
    assert.equal(newIndex.length,2);
    assert.match(await readFile(join(builds[1],'assets/pt/santo/sitemap.xml'),'utf8'),/new-saint/);
  }finally{await rm(dir,{recursive:true,force:true})}
});

test('crawler asset is derived byte-for-byte from one generated route and conflicting copies fail',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sdd-discovery-'));
  try{
    await mkdir(join(dir,'.next/server/app'),{recursive:true});
    await mkdir(join(dir,'.open-next/assets'),{recursive:true});
    const body=Buffer.from('# Santos do Dia\n## Verified subscription contexts\n/calendar/subscribe\n');
    const input=join(dir,'.next/server/app/llms.txt.body'),output=join(dir,'.open-next/assets/llms.txt');
    await writeFile(input,body);
    await materializeCrawlerDiscovery(dir);
    assert.deepEqual(await readFile(output),body);
    await materializeCrawlerDiscovery(dir);
    await writeFile(output,'obsolete');
    await assert.rejects(materializeCrawlerDiscovery(dir),/Conflicting static crawler discovery asset/);
    await rm(input);
    await assert.rejects(materializeCrawlerDiscovery(dir),/ENOENT/);
  }finally{await rm(dir,{recursive:true,force:true})}
});

test('schema 3 preserves the exact previously published legacy biography and rejects new exemptions',async()=>{
 const legacy={...p,kind:'saint',legacyVersion:1};
 const b=Buffer.from(JSON.stringify({schemaVersion:3,edition:'wiki-next',scope:'approved-for-publication',entries:[legacy]}));
 assert.equal(assertEditionContinuity(args(b)),sha256('retain-published:'+sha256(previous)));
 assert.throws(()=>assertEditionContinuity({...args(b),mode:'first-edition'}),/published predecessor/);
 const changed=Buffer.from(JSON.stringify({schemaVersion:3,edition:'wiki-next',scope:'approved-for-publication',entries:[{...legacy,sha256:'f'.repeat(64)}]}));
 assert.throws(()=>assertEditionContinuity(args(changed)),/legacy biography continuity/);
 const provider=async(id,revision)=>({id,revision,bytes:body('old-saint')});
 const old=await compileEdition({approvalBytes:previous,approvalDigest:sha256(previous),fetchRevision:provider});
 const current=await compileEdition({approvalBytes:b,approvalDigest:sha256(b),fetchRevision:provider});
 assert.equal(old.files.get('old-saint.html'),current.files.get('pt/santo/old-saint.html'));
});
