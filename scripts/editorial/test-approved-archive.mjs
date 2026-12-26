import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileEdition,sha256} from './approved-edition.mjs';
import {createApprovedArchiveReader} from './approved-archive.mjs';
import {finalizeRelease,verifyReleaseForDeployment,publicBuildEnvironment} from './release-package.mjs';
const encode=value=>Buffer.from(JSON.stringify(value));
function fixture(n=100){
  const files=Array.from({length:n},(_,i)=>Buffer.from('# Pessoa fictícia '+i+'\n\nTexto de ensaio.\n\n## Fontes\n- [Fonte](https://example.test/)\n'));
  const entries=files.map((b,i)=>({sourceId:'id:source-'+i,revision:'r1',sha256:sha256(b),slug:'pessoa-'+i,locale:'pt-PT',observanceId:'rc:Fixture'+i,profileId:'fixture-'+i,snapshotId:'id:snapshot-'+i,snapshotRevision:'s1'}));
  const approvalBytes=encode({schemaVersion:1,edition:'batch-fixture',scope:'approved-for-publication',entries}),approvalDigest=sha256(approvalBytes);
  const archive={schemaVersion:1,edition:'batch-fixture',approvalDigest,members:entries.map((e,i)=>({id:e.snapshotId,revision:e.snapshotRevision,base64:files[i].toString('base64')}))};
  return {approvalBytes,approvalDigest,archive,files};
}
function transport(f,{archive=f.archive,pinOverride={},metadata={},bodyOverride,status=200}={}){
  const bytes=encode(archive);
  const pin={schemaVersion:1,id:'id:batch-archive',revision:'batch-r1',sha256:sha256(bytes),approvalDigest:f.approvalDigest,...pinOverride};
  let calls=0;
  const args={approvalBytes:f.approvalBytes,approvalDigest:f.approvalDigest,pinJson:JSON.stringify(pin),accessToken:'fictional-token',fetchImpl:async(url,request)=>{
    calls++;assert.equal(url,'https://content.dropboxapi.com/2/files/download');assert.deepEqual(JSON.parse(request.headers['Dropbox-API-Arg']),{path:'rev:'+pin.revision});assert.equal(request.redirect,'error');
    return new Response(bodyOverride??bytes,{status,headers:{'dropbox-api-result':JSON.stringify({id:pin.id,rev:pin.revision,size:bytes.length,...metadata})}});
  }};
  return {args,calls:()=>calls};
}
test('100 approved profiles use one exact archive request and compile identical output to per-file reads',async()=>{
  const f=fixture(),t=transport(f),fetchRevision=await createApprovedArchiveReader(t.args);
  const actual=await compileEdition({...t.args,fetchRevision});
  let legacyCalls=0;
  const legacy=await compileEdition({...t.args,fetchRevision:async(id,revision)=>{legacyCalls++;return {id,revision,bytes:f.files[Number(id.split('-').at(-1))]}}});
  assert.equal(legacyCalls,100);assert.equal(t.calls(),1);
  assert.deepEqual(actual,legacy);assert.equal(actual.files.size,102);
  await assert.rejects(fetchRevision('id:source-0','r1'),/Unapproved/);
  const a=await fetchRevision('id:snapshot-0','s1');a.bytes[0]=0;
  assert.equal(sha256((await fetchRevision('id:snapshot-0','s1')).bytes),sha256(f.files[0]));
});
test('bad pin, metadata, size, whole digest or network response fail closed',async()=>{
  const f=fixture(2);
  for(const [changes,pattern] of [
    [{pinOverride:{approvalDigest:'0'.repeat(64)}},/Invalid archive pin/],
    [{pinOverride:{id:'id:snapshot-0'}},/independently pinned/],
    [{pinOverride:{sha256:'0'.repeat(64)}},/Archive digest/],
    [{metadata:{id:'id:other'}},/metadata mismatch/],
    [{metadata:{rev:'other'}},/metadata mismatch/],
    [{metadata:{size:15*1024*1024}},/metadata mismatch/],
    [{metadata:{size:10}},/size mismatch/],
    [{bodyOverride:Buffer.from('x')},/size mismatch/],
    [{status:403},/HTTP 403/]
  ])await assert.rejects(createApprovedArchiveReader(transport(f,changes).args),pattern);
});
test('even a correctly pinned archive cannot add draft, duplicate, wrong revision or changed content',async()=>{
  const f=fixture(2);
  for(const mutate of [
    a=>a.members.pop(),
    a=>a.members.push({...a.members[0],id:'id:draft'}),
    a=>a.members[1]=a.members[0],
    a=>a.members[0].revision='wrong',
    a=>a.members[0].base64=Buffer.from('changed').toString('base64'),
    a=>a.members[0].base64+='!',
    a=>a.edition='other',
    a=>a.approvalDigest='0'.repeat(64)
  ]){
    const archive=structuredClone(f.archive);mutate(archive);
    await assert.rejects(createApprovedArchiveReader(transport(f,{archive}).args),/inventory mismatch|archive member|Archive member/);
  }
});
test('archive pin is build-only and bound to deployment receipt; failure leaves installed approved assets unchanged',async()=>{
  const f=fixture(2),t=transport(f),fetchRevision=await createApprovedArchiveReader(t.args);
  const edition=await compileEdition({...t.args,fetchRevision});
  const d=await mkdtemp(join(tmpdir(),'archive-edition-'));
  try{
    await mkdir(join(d,'assets'));await writeFile(join(d,'worker.js'),'export default {}');
    const archivePinDigest=sha256(t.args.pinJson);
    await finalizeRelease({buildRoot:d,edition,archivePinDigest});
    const verify={buildRoot:d,approvalBytes:f.approvalBytes,approvalDigest:f.approvalDigest,branch:'main',archivePinDigest};
    await verifyReleaseForDeployment(verify);
    await assert.rejects(verifyReleaseForDeployment({...verify,archivePinDigest:undefined}),/archive pin mismatch/);
    await assert.rejects(verifyReleaseForDeployment({...verify,archivePinDigest:'0'.repeat(64)}),/archive pin mismatch/);
    const prior=await readFile(join(d,'assets/pt/santo/pessoa-0.html'));
    await assert.rejects(createApprovedArchiveReader(transport(f,{status:403}).args),/HTTP 403/);
    assert.deepEqual(await readFile(join(d,'assets/pt/santo/pessoa-0.html')),prior);
    const env=publicBuildEnvironment({SDD_EDITORIAL_ARCHIVE_PIN_JSON:t.args.pinJson,KEEP:'yes'},edition.index,'production');
    assert.equal(env.SDD_EDITORIAL_ARCHIVE_PIN_JSON,undefined);assert.equal(env.KEEP,'yes');
  }finally{await rm(d,{recursive:true,force:true})}
});
test('one archive serves all four reviewed languages with identical static pages and scope',async()=>{
  const locales=['pt-PT','en','es','it'];
  const files=locales.map((l,i)=>Buffer.from('# '+l+' fixture\n\n'+Array.from({length:5},(_,p)=>Array.from({length:49},(_,w)=>['palavra','word','texto','parola'][i]+(p*49+w)).join(' ')).join('\n\n')+'\n\n## Fontes\n- [A](https://one.example.test/)\n- [B](https://two.example.test/)\n'));
  const entries=locales.map((l,i)=>({sourceId:'id:source-'+i,revision:'r1',sha256:sha256(files[i]),slug:'pessoa',locale:l,observanceId:'rc:Fixture',profileId:'fixture',snapshotId:'id:snapshot-'+i,snapshotRevision:'s1',masterSha256:sha256(files[0]),calendarContext:{tradition:'coptic-orthodox',country:null}}));
  const approvalBytes=encode({schemaVersion:2,edition:'batch-fixture',scope:'approved-for-publication',entries}),approvalDigest=sha256(approvalBytes);
  const archive={schemaVersion:1,edition:'batch-fixture',approvalDigest,members:entries.map((e,i)=>({id:e.snapshotId,revision:e.snapshotRevision,base64:files[i].toString('base64')}))};
  const t=transport({approvalBytes,approvalDigest,archive}),fetchRevision=await createApprovedArchiveReader(t.args);
  const result=await compileEdition({...t.args,fetchRevision});
  assert.equal(t.calls(),1);assert.equal(result.files.size,12);
  assert.match(result.files.get('en/saint/pessoa.html'),/tradition=coptic-orthodox&amp;country=GLOBAL/);
  assert.match(result.files.get('it/santo/pessoa.html'),/hreflang="pt-PT"/);
  assert.equal(result.files.has('ru/santo/pessoa.html'),false);
  assert.deepEqual(result,await compileEdition({...t.args,fetchRevision:async(id,revision)=>({id,revision,bytes:files[Number(id.split('-').at(-1))]})}));
});
