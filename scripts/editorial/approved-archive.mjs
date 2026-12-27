import {readApproval,sha256} from './approved-edition.mjs';

const MAX_MEMBER=96*1024;
const MAX_ARCHIVE=14*1024*1024; // 100 × 96 KiB, base64 and bounded metadata
const utf8=new TextDecoder('utf-8',{fatal:true});
const fail=m=>{throw new Error(m)};
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==='string'&&/^id:[A-Za-z0-9_-]{1,140}$/.test(s);
const revision=s=>typeof s==='string'&&/^[A-Za-z0-9:_-]{1,140}$/.test(s);
const key=(id,rev)=>id+'|'+rev;

export function readArchivePin(raw,approvalDigest){
  if(typeof raw!=='string'||raw.length>2048)fail('Invalid archive pin');
  const pin=JSON.parse(raw);
  if(!exact(pin,['schemaVersion','id','revision','sha256','approvalDigest'])||pin.schemaVersion!==1||!id(pin.id)||!revision(pin.revision)||!hex(pin.sha256)||!hex(approvalDigest)||pin.approvalDigest!==approvalDigest)fail('Invalid archive pin');
  return pin;
}

async function boundedBody(response,size){
  const reader=response.body?.getReader();
  if(!reader)fail('Missing archive response body');
  const bytes=new Uint8Array(size);
  let offset=0;
  try {
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if(!(value instanceof Uint8Array)||offset+value.length>size)fail('Archive size mismatch');
      bytes.set(value,offset);offset+=value.length;
    }
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  if(offset!==size)fail('Archive size mismatch');
  return bytes;
}

// Shared bounded, revision-exact private archive transport. Callers must
// validate their specific pin schema and scope before invoking it.
export async function downloadPinnedDropboxArchive({pin,accessToken,fetchImpl=fetch,maximumBytes=MAX_ARCHIVE}){
  if(typeof accessToken!=='string'||accessToken.length<8)fail('Missing dedicated archive read token');
  if(!id(pin?.id)||!revision(pin?.revision)||!hex(pin?.sha256))fail('Invalid archive pin');
  const response=await fetchImpl('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Dropbox-API-Arg':JSON.stringify({path:'rev:'+pin.revision})},redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!response.ok)fail('Approved archive unavailable (HTTP '+response.status+')');
  let meta;try{meta=JSON.parse(response.headers.get('dropbox-api-result')??'')}catch{fail('Missing archive metadata')}
  if(meta.id!==pin.id||meta.rev!==pin.revision||!Number.isInteger(meta.size)||meta.size<1||meta.size>maximumBytes)fail('Archive metadata mismatch');
  const bytes=await boundedBody(response,meta.size);
  if(sha256(bytes)!==pin.sha256)fail('Archive digest mismatch');
  return bytes;
}

// One revision-exact download, then an in-memory reader with the same strict
// per-biography contract as the legacy Dropbox reader. No destination writes.
export async function createApprovedArchiveReader({approvalBytes,approvalDigest,pinJson,accessToken,fetchImpl=fetch}){
  const approval=readApproval(approvalBytes,approvalDigest,'production');
  const pin=readArchivePin(pinJson,approvalDigest);
  const expected=new Map(approval.entries.map(e=>[key(e.snapshotId,e.snapshotRevision),e]));
  if(approval.entries.some(e=>e.sourceId===pin.id||e.snapshotId===pin.id))fail('Archive must be independently pinned');
  const bytes=await downloadPinnedDropboxArchive({pin,accessToken,fetchImpl,maximumBytes:MAX_ARCHIVE});
  const archive=JSON.parse(utf8.decode(bytes));
  if(!exact(archive,['schemaVersion','edition','approvalDigest','members'])||archive.schemaVersion!==1||archive.edition!==approval.edition||archive.approvalDigest!==approvalDigest||!Array.isArray(archive.members)||archive.members.length!==expected.size)fail('Archive member inventory mismatch');
  const records=new Map();
  for(const member of archive.members){
    if(!exact(member,['id','revision','base64'])||!id(member.id)||!revision(member.revision)||typeof member.base64!=='string'||member.base64.length<4||member.base64.length>Math.ceil(MAX_MEMBER/3)*4)fail('Invalid archive member');
    const k=key(member.id,member.revision),entry=expected.get(k);
    if(!entry||records.has(k))fail('Unexpected or duplicate archive member');
    const b=Buffer.from(member.base64,'base64');
    if(!b.length||b.length>MAX_MEMBER||b.toString('base64')!==member.base64||sha256(b)!==entry.sha256)fail('Archive member integrity mismatch');
    records.set(k,b);
  }
  return async(id,revision)=>{
    const bytes=records.get(key(id,revision));
    if(!bytes)fail('Unapproved archive member');
    return {id,revision,bytes:Uint8Array.from(bytes)};
  };
}
