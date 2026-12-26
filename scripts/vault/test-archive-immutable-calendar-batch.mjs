import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {archiveImmutableBatch,boundedRateLimitFetch,assertArchiveStorageHeadroom} from './archive-immutable-calendar-batch.mjs';
import {dropboxContentHash} from './canonical-dropbox-vault.mjs';
const sha='a'.repeat(40),base='/Santos do Dia/02_Dados_Eclesiasticos/06_Publicacao/roman-catholic/2026/'+sha+'/run-12-1';
const digest=b=>createHash('sha256').update(b).digest('hex');
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json'}});
async function fixture(fn){
 const dir=await mkdtemp(join(tmpdir(),'archive-batch-'));
 try{
  const files=['manifest.json','release.sql','validation.json'],data=['{}','SELECT 1;'];
  for(let i=0;i<2;i++)await writeFile(join(dir,files[i]),data[i]);
  const receipt={productionApproved:false,sourceRevision:sha,stagingWorkflowRunId:12,stagingWorkflowAttempt:1,fileSha256:Object.fromEntries(files.slice(0,-1).map((f,i)=>[f,digest(data[i])]))};
  await writeFile(join(dir,'validation.json'),JSON.stringify(receipt));await fn({dir,files,receipt});
 }finally{await rm(dir,{recursive:true,force:true})}
}
function fake({rateLimit=false,failMember=false,fileConflict=false,folderFile=false}={}){
 const calls=[],writes=[],existing=new Map();let limited=false;
 const fetchImpl=async(url,init)=>{
  const op=url.split('/').at(-1);
  if(op==='get_space_usage'){calls.push([op,null]);return json({used:1000,allocation:{'.tag':'individual',allocated:1000000000}})}
  const arg=op==='upload'?JSON.parse(init.headers['Dropbox-API-Arg']):JSON.parse(init.body);calls.push([op,arg.path]);
  if(op==='create_folder_v2'){
   if(rateLimit&&!limited&&arg.path===base){limited=true;return new Response('',{status:429,headers:{'Retry-After':'2'}})}
   if(folderFile)return json({error_summary:'path/conflict/file/'},409);
   return json({error_summary:'path/conflict/folder/'},409);
  }
  if(op==='get_metadata'){
   const v=existing.get(arg.path);return v?json(v):json({error_summary:'path/not_found/'},409);
  }
  if(op==='upload'){
   assert.equal(arg.mode,'add');assert.equal(arg.autorename,false);assert.equal(arg.strict_conflict,true);
   if(failMember&&arg.path.endsWith('release.sql'))return json({error_summary:'forbidden'},403);
   const v={'.tag':'file',size:init.body.length,content_hash:dropboxContentHash(init.body)};
   existing.set(arg.path,fileConflict?{...v,content_hash:'different'}:v);writes.push(arg.path);return json(v);
  }
  throw Error('unexpected');
 };
 return {fetchImpl,calls,writes,existing};
}
test('single folder walk, exact immutable members, receipt last; repeat is idempotent',()=>fixture(async({dir,files})=>{
 const f=fake({rateLimit:true}),waits=[];
 const args={base,dir,files,token:'fake',fetchImpl:f.fetchImpl,sleep:async n=>waits.push(n)};
 const r=await archiveImmutableBatch(args);
 assert.equal(r.length,3);assert.deepEqual(waits,[2000]);
 const folders=f.calls.filter(([op])=>op==='create_folder_v2');assert.equal(folders.length,base.split('/').filter(Boolean).length+1);
 assert.deepEqual(f.writes.map(x=>x.split('/').at(-1)),files);
 await archiveImmutableBatch(args);assert.equal(f.writes.length,3);
}));
test('permanent member failure never archives validation receipt',()=>fixture(async({dir,files})=>{
 const f=fake({failMember:true});await assert.rejects(archiveImmutableBatch({base,dir,files,token:'fake',fetchImpl:f.fetchImpl}),/HTTP 403/);assert.equal(f.writes.length,1);assert(!f.writes.some(x=>x.endsWith('validation.json')));
}));
test('folder conflict with a file fails rather than treating it as success',()=>fixture(async({dir,files})=>{
 const f=fake({folderFile:true});await assert.rejects(archiveImmutableBatch({base,dir,files,token:'fake',fetchImpl:f.fetchImpl}),/HTTP 409/);assert.equal(f.writes.length,0);
}));
test('bad receipt, hash, path or order abort before provider calls',()=>fixture(async({dir,files,receipt})=>{
 const f=fake(),args={base,dir,files,token:'fake',fetchImpl:f.fetchImpl};
 await assert.rejects(archiveImmutableBatch({...args,files:files.toReversed()}),/receipt order/);
 await assert.rejects(archiveImmutableBatch({...args,base:'/other'}),/destination/);
 await writeFile(join(dir,'validation.json'),JSON.stringify({...receipt,productionApproved:true}));
 await assert.rejects(archiveImmutableBatch(args),/publication gate/);
 await writeFile(join(dir,'validation.json'),JSON.stringify(receipt));
 await writeFile(join(dir,'release.sql'),'changed');
 await assert.rejects(archiveImmutableBatch(args),/digest mismatch/);assert.equal(f.calls.length,0);
}));
test('rate limit budget bounded; large Retry-After or permanent errors never retry',async()=>{
 let calls=0;const delays=[];let f=boundedRateLimitFetch(async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'2'}})},{sleep:async n=>delays.push(n)});
 assert.equal((await f('https://example.test',{})).status,429);assert.equal(calls,3);assert.deepEqual(delays,[2000,2000]);
 assert.equal((await f('https://example.test',{})).status,429);assert.equal(calls,4);
 for(const [status,header] of [[429,'61'],[403,'1'],[500,'1']]){
  calls=0;f=boundedRateLimitFetch(async()=>{calls++;return new Response('',{status,headers:{'Retry-After':header}})},{sleep:async()=>assert.fail('unexpected retry')});
  assert.equal((await f('https://example.test',{})).status,status);assert.equal(calls,1);
 }
});
test('absent retry-after backs off rather than hammering provider',async()=>{
 const waits=[];let calls=0;
 const request=boundedRateLimitFetch(async()=>{calls++;return new Response('',{status:429})},{sleep:async n=>waits.push(n)});
 await request('https://example.test',{});
 assert.equal(calls,3);assert.deepEqual(waits,[15000,30000]);
});


test('quota read is authoritative and fails closed before writes',async()=>{
 const result=await assertArchiveStorageHeadroom(async(url,init)=>{
  assert.equal(url,'https://api.dropboxapi.com/2/users/get_space_usage');assert.equal(init.method,'POST');assert.equal(init.body,'null');
  return json({used:700,allocation:{'.tag':'individual',allocated:1000}});
 },'fake',50);
 assert.deepEqual(result,{allowed:true,warning:true});
 for(const body of [{used:750,allocation:{'.tag':'individual',allocated:1000}}, {used:10,allocation:{'.tag':'team',allocated:1000}},{used:0,allocation:{allocated:1000}}, {used:'5',allocation:{'.tag':'individual',allocated:1000}}]){
  await assert.rejects(assertArchiveStorageHeadroom(async()=>json(body),'fake',50),/80%|unverified/);
 }
 await assert.rejects(assertArchiveStorageHeadroom(async()=>json({},401),'fake',50),/unverified.*401/);
 await fixture(async({dir,files})=>{let calls=0;
  await assert.rejects(archiveImmutableBatch({base,dir,files,token:'fake',fetchImpl:async(url)=>{calls++;assert(url.endsWith('/get_space_usage'));return json({used:800,allocation:{'.tag':'individual',allocated:1000}})}}),/80%/);assert.equal(calls,1);
 });
});


test('429 diagnostics allowlist tag and request id, omit untrusted payload',async()=>{
 const events=[],delays=[];
 const f=boundedRateLimitFetch(async()=>new Response(JSON.stringify({error:{reason:{'.tag':'too_many_write_operations'}},error_summary:'secret private/path'}),{status:429,headers:{'retry-after':'2','x-dropbox-request-id':'abc12345-def'}}),{maxRetries:1,sleep:async n=>delays.push(n),onRateLimit:e=>events.push(e)});
 assert.equal((await f('https://example.test',{})).status,429);
 assert.deepEqual(delays,[2000]);assert.deepEqual(events,[{tag:'too_many_write_operations',requestId:'abc12345-def',retryMs:2000,invalidRetryAfter:false,retry:true},{tag:'too_many_write_operations',requestId:'abc12345-def',retryMs:2000,invalidRetryAfter:false,retry:false}]);
 const unexpected=[];
 const g=boundedRateLimitFetch(async()=>new Response(JSON.stringify({error_summary:'private-path'}),{status:429,headers:{'retry-after':'secret','x-dropbox-request-id':'private/path'}}),{sleep:async()=>assert.fail('malformed retry-after must stop'),onRateLimit:e=>unexpected.push(e)});
 await g('https://example.test',{});assert.deepEqual(unexpected,[{tag:'unknown',requestId:null,retryMs:null,invalidRetryAfter:true,retry:false}]);
});
