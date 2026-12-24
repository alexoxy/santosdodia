import {readFile,lstat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ensureImmutableFile} from './canonical-dropbox-vault.mjs';
const ROOT='/Santos do Dia/02_Dados_Eclesiasticos/06_Publicacao/roman-catholic/2026/';
const maxBytes=140*1024*1024;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const fail=m=>{throw new Error(m)};

// Bound retries across the entire package; do not retry permanent failures,
// ambiguous timeouts or 5xx writes. Honor Retry-After or fail closed.
const allowedLimitTags=new Set(['too_many_requests','too_many_write_operations']);
async function safe429(response){
  let tag='unknown';
  try {
    const value=await response.clone().json();
    const candidate=value?.error?.reason?.['.tag']??value?.error?.['.tag']??value?.error_summary?.split('/')[0];
    if(allowedLimitTags.has(candidate))tag=candidate;
  }catch{}
  const rawId=response.headers.get('x-dropbox-request-id');
  const requestId=rawId&&/^[A-Za-z0-9_-]{8,128}$/.test(rawId)?rawId:null;
  const raw=response.headers.get('retry-after');
  const numeric=raw!==null&&/^\d+$/.test(raw);
  const date=raw===null?NaN:Date.parse(raw);
  const retryMs=raw===null?null:numeric?Number(raw)*1000:Number.isFinite(date)?Math.max(0,date-Date.now()):NaN;
  return {tag,requestId,retryMs:Number.isSafeInteger(retryMs)&&retryMs>=0?retryMs:null,invalidRetryAfter:raw!==null&&(!Number.isSafeInteger(retryMs)||retryMs<0)};
}
export function boundedRateLimitFetch(fetchImpl,{sleep=pause,maxRetries=2,maxWaitMs=60000,onRateLimit=()=>{}}={}){
  let remaining=maxRetries,waited=0;
  return async(url,init)=>{
    let response=await fetchImpl(url,init);
    while(response.status===429){
      const diagnostic=await safe429(response);
      const wait=Math.max(1000,diagnostic.retryMs??15000*2**(maxRetries-remaining));
      const retry=remaining>0&&!diagnostic.invalidRetryAfter&&wait<=maxWaitMs-waited;
      onRateLimit({...diagnostic,retry});
      if(!retry)return response;
      await response.body?.cancel();
      remaining--;waited+=wait;
      await sleep(wait);
      response=await fetchImpl(url,init);
    }
    return response;
  };
}
export async function assertArchiveStorageHeadroom(fetchImpl,token,additionalBytes){
  if(!Number.isSafeInteger(additionalBytes)||additionalBytes<1)fail('Invalid archive size for quota check');
  const response=await fetchImpl('https://api.dropboxapi.com/2/users/get_space_usage',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'null'
  });
  if(!response.ok)fail('Dropbox storage headroom unverified (HTTP '+response.status+')');
  const value=await response.json();
  // Only an explicitly verified individual allocation is supported.
  // Team or unknown allocation needs its own authoritative scope and quota.
  const used=value?.used,allocation=value?.allocation;
  if(allocation?.['.tag']!=='individual'||!Number.isSafeInteger(used)||used<0||
     !Number.isSafeInteger(allocation.allocated)||allocation.allocated<=0)fail('Dropbox storage headroom unverified');
  if((BigInt(used)+BigInt(additionalBytes))*5n>=BigInt(allocation.allocated)*4n)fail('Dropbox projected storage at or above 80%; staging archive withheld');
  // Do not surface the account's private storage metrics in public CI logs.
  return Object.freeze({allowed:true,warning:BigInt(used)*10n>=BigInt(allocation.allocated)*7n});
}
async function ensureFolder(fetchImpl,token,path){
  const response=await fetchImpl('https://api.dropboxapi.com/2/files/create_folder_v2',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({path,autorename:false})});
  if(response.ok)return;
  const body=await response.text();
  let parsed;try{parsed=JSON.parse(body)}catch{}
  const summary=parsed?.error_summary??'';
  if(response.status===409&&(/path\/conflict\/folder(?:\/|$)/.test(summary)||parsed?.error?.path?.conflict?.['.tag']==='folder'))return;
  fail('Dropbox create folder failed (HTTP '+response.status+')');
}
export async function archiveImmutableBatch({base,dir,files,token,fetchImpl=fetch,sleep,onRateLimit}){
  if(typeof base!=='string'||!base.startsWith(ROOT)||!/^(?:v2\/)?[a-f0-9]{40}\/run-\d+-\d+$/.test(base.slice(ROOT.length)))fail('Invalid immutable release destination');
  if(!Array.isArray(files)||files.length<2||files.length>16||files.at(-1)!=='validation.json'||new Set(files).size!==files.length||files.some(f=>!/^[-a-z0-9]+\.(?:json|sql)$/.test(f)))fail('Invalid package file list or receipt order');
  if(typeof token!=='string'||!token)fail('Missing archive token');
  const records=[];let total=0;
  // Preflight every local file before initiating a remote write.
  for(const name of files){
    const path=join(resolve(dir),name),stat=await lstat(path);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size<1||stat.size>maxBytes)fail('Invalid package file');
    total+=stat.size;if(total>maxBytes)fail('Package exceeds bounded total size');
    const bytes=await readFile(path);if(bytes.length!==stat.size)fail('File changed during preflight');
    records.push({name,bytes});
  }
  const receipt=JSON.parse(records.at(-1).bytes.toString('utf8'));
  if(receipt.productionApproved!==false)fail('Missing private staging publication gate');
  // The trusted workflow hashes the package into its validation receipt.
  const sourceRevision=base.split('/').at(-2);
  const [,runId,attempt]=base.split('/').at(-1).match(/^run-(\d+)-(\d+)$/);
  if(receipt.sourceRevision!==sourceRevision||receipt.stagingWorkflowRunId!==Number(runId)||receipt.stagingWorkflowAttempt!==Number(attempt))fail('Receipt does not bind exact source revision and run');
  if(Object.keys(receipt.fileSha256??{}).sort().join('|')!==files.slice(0,-1).sort().join('|'))fail('Receipt file inventory mismatch');
  const {createHash}=await import('node:crypto');
  for(const {name,bytes} of records.slice(0,-1)){
    if(receipt.fileSha256?.[name]!==createHash('sha256').update(bytes).digest('hex'))fail('Receipt file digest mismatch');
  }
  const request=boundedRateLimitFetch(fetchImpl,{sleep,onRateLimit});
  await assertArchiveStorageHeadroom(request,token,total);
  // One folder walk and one OAuth token per whole release, not per member.
  let current='';
  for(const segment of base.split('/').filter(Boolean)){current+='/'+segment;await ensureFolder(request,token,current)}
  const out=[];
  for(const {name,bytes} of records)out.push(await ensureImmutableFile(request,token,base+'/'+name,bytes));
  return out;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [base,dir,...files]=process.argv.slice(2);
  const {refreshDropboxAccessToken}=await import('../dropbox/oauth.mjs');
  try {
    const token=await refreshDropboxAccessToken({maxAttempts:1});
    const results=await archiveImmutableBatch({base,dir,files,token,onRateLimit:diagnostic=>console.warn(JSON.stringify({event:'dropbox-rate-limit',...diagnostic}))});
    console.log(JSON.stringify({archived:results.length,receiptLast:true}));
  } catch(error) {
    // The underlying provider helper may include a private path or response body.
    // Log only a controlled status; no untrusted provider text.
    const status=String(error?.message??'').match(/HTTP ([1-5][0-9]{2})\b/)?.[1];
    console.error(status?'Private Dropbox archive withheld (HTTP '+status+')':'Private Dropbox archive withheld; local or integrity guard failed');
    process.exitCode=1;
  }
}

