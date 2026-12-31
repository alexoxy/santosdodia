import { mkdir, lstat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sha256 } from './approved-edition.mjs';
import { downloadPinnedDropboxArchive } from './approved-archive.mjs';
import { inspectPortugueseRecovery } from '../../lib/calendar-recovery-validation.mjs';

const MAX_MEMBER=2*1024*1024,MAX_ARCHIVE=12*1024*1024;
const variants={
 '2026-rolling':{year:2026,bridge:[],stephen:'active-cancelled'},
 '2027-bridge':{year:2027,bridge:Array.from({length:7},(_,i)=>'2026-12-'+(25+i)),stephen:'active-cancelled'},
 '2027-tail':{year:2027,bridge:[],stephen:'cancelled-only'},
 '2027-post-tail':{year:2027,bridge:[],stephen:'absent'},
};
const fail=message=>{throw new Error(message)};
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
export function readRecoveryPin(raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>2048)fail('Missing approved calendar recovery pin');
 const value=JSON.parse(raw);
 if(!exact(value,['schemaVersion','id','revision','sha256','sourceReceiptSha256'])||value.schemaVersion!==1||typeof value.id!=='string'||!/^id:[A-Za-z0-9_-]{1,140}$/.test(value.id)||typeof value.revision!=='string'||!/^[A-Za-z0-9:_-]{1,140}$/.test(value.revision)||!hex(value.sha256)||!hex(value.sourceReceiptSha256))fail('Invalid calendar recovery pin');
 return value;
}
export function inspectRecoveryArchive(bytes,pin){
 if(bytes.byteLength>MAX_ARCHIVE||sha256(bytes)!==pin.sha256)fail('Calendar recovery archive digest mismatch');
 const archive=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(!exact(archive,['schemaVersion','sourceReceiptSha256','sourceReceiptBase64','members'])||archive.schemaVersion!==1||archive.sourceReceiptSha256!==pin.sourceReceiptSha256||!Array.isArray(archive.members)||archive.members.length!==Object.keys(variants).length)fail('Calendar recovery inventory mismatch');
 const receipt=typeof archive.sourceReceiptBase64==='string'&&archive.sourceReceiptBase64.length<=Math.ceil(256*1024/3)*4?Buffer.from(archive.sourceReceiptBase64,'base64'):null;
 if(!receipt?.length||receipt.length>256*1024||receipt.toString('base64')!==archive.sourceReceiptBase64||sha256(receipt)!==pin.sourceReceiptSha256)fail('Source receipt digest mismatch');
 const index={},files=new Map(),reports={};
 const revisions = new Map();
 for(const row of archive.members){
  if(!exact(row,['variant','sha256','base64'])||!Object.hasOwn(variants,row.variant)||Object.hasOwn(index,row.variant)||!hex(row.sha256)||typeof row.base64!=='string'||row.base64.length>Math.ceil(MAX_MEMBER/3)*4)fail('Invalid or duplicate recovery member');
  const body=Buffer.from(row.base64,'base64');
  if(!body.length||body.length>MAX_MEMBER||body.toString('base64')!==row.base64||sha256(body)!==row.sha256)fail('Recovery member digest mismatch');
  const context = variants[row.variant];
  const events = new Map();
  const result = inspectPortugueseRecovery(new TextDecoder('utf-8',{fatal:true}).decode(body), context, (uid, lines) => {
    const stamps = lines.filter(line => line.startsWith('DTSTAMP:'));
    if (stamps.length !== 1 || !/^DTSTAMP:\d{8}T\d{6}Z$/.test(stamps[0])) fail('Invalid recovery event timestamp');
    const content = sha256(lines.filter(line => !line.startsWith('DTSTAMP:')).join('\r\n'));
    const start = lines.find(line => line.startsWith('DTSTART;VALUE=DATE:')).slice(-8);
    events.set(uid, {stamp: stamps[0], content, start, cancelled: lines.includes('STATUS:CANCELLED')});
  });
  revisions.set(row.variant, events);
  if(!result.valid)fail('Incomplete recovery edition: '+row.variant+' ('+result.reason+')');
  const path=`calendar/releases/roman-pt/pt/${context.year}-${context.year+1}/${row.sha256}.ics`;
  index[row.variant]=row.sha256;files.set(path,body);reports[row.variant]=result;
 }
 // Inventory order is arbitrary. Compare consecutive effective windows.
 let previous = new Map();
 for (const variant of Object.keys(variants)) {
   const current = revisions.get(variant);
   const {year, bridge} = variants[variant];
   const bridgeDates = new Set(bridge.map(date => date.replaceAll('-', '')));
   for (const [uid, event] of previous) {
     const eventYear = Number(event.start.slice(0, 4));
     const inWindow = eventYear === year || eventYear === year + 1 || bridgeDates.has(event.start);
     if (inWindow && !event.cancelled && !current.has(uid)) fail('Active recovery UID disappeared inside the retained window');
   }
   for (const [uid, event] of current) {
     const old = previous.get(uid);
     if (!old) continue;
     if (old.content === event.content && old.stamp !== event.stamp) fail('Unchanged recovery event acquired a new timestamp');
     if (old.content !== event.content && old.stamp >= event.stamp) fail('Changed recovery event needs a later timestamp');
   }
   previous = current;
 }
 return {index,files,reports};
}
export async function readApprovedRecoveryArchive({pinJson,accessToken,fetchImpl=fetch}){
 const pin=readRecoveryPin(pinJson),bytes=await downloadPinnedDropboxArchive({pin,accessToken,fetchImpl,maximumBytes:MAX_ARCHIVE});
 return inspectRecoveryArchive(bytes,pin);
}
export async function installRecoveryAssets(root,archive){
 const hashes={};
 for(const [relative,body] of archive.files){
  const path=join(resolve(root),relative),parts=relative.split('/').slice(0,-1);let cursor=resolve(root);
  for(const name of parts){cursor=join(cursor,name);await mkdir(cursor).catch(error=>{if(error.code!=='EEXIST')throw error});const st=await lstat(cursor);if(!st.isDirectory()||st.isSymbolicLink())fail('Unsafe recovery asset directory');}
  await writeFile(path,body,{flag:'wx'});hashes[relative]=sha256(body);
 }
 return hashes;
}
