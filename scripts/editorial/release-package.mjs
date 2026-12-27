import { lstat, readFile, readdir, writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { sha256,installEdition,verifyEditionAssets,readApproval,indexFor,expectedEditionNames } from './approved-edition.mjs';
const fail=m=>{throw new Error(m)};
const RECEIPT='editorial-release-receipt.json';
export async function bundleDigest(root){
  const digests=[];
  async function walk(dir,prefix=''){
    const s=await lstat(dir);if(!s.isDirectory()||s.isSymbolicLink())fail('Invalid bundle directory');
    for(const n of (await readdir(dir)).sort()){
      const rel=prefix+n,p=join(dir,n);
      if(rel===RECEIPT)continue;
      const s=await lstat(p);
      if(s.isSymbolicLink())fail('Symlink in release package');
      if(s.isDirectory())await walk(p,rel+'/');
      else if(s.isFile()){digests.push([rel,sha256(await readFile(p))]);}
      else fail('Unexpected release file');
    }
  }
  await walk(resolve(root));return sha256(JSON.stringify(digests));
}
export function publicBuildEnvironment(env,index,purpose="private-preview",recoveryIndex){
  const clean={...env};
  for(const key of Object.keys(clean))if(key.startsWith('SDD_EDITORIAL_')||key.startsWith('SDD_CALENDAR_')||key.startsWith('DROPBOX_'))delete clean[key];
  delete clean.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX;
  if(recoveryIndex!==undefined)clean.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX=JSON.stringify(recoveryIndex);
  clean.NEXT_PUBLIC_SDD_EDITORIAL_INDEX=JSON.stringify(index);
  clean.NEXT_PUBLIC_SDD_EDITORIAL_PUBLIC=purpose==="production"?"1":"0";
  return clean;
}
export async function finalizeRelease({buildRoot,edition,archivePinDigest,continuityDigest,calendarRecoveryPinDigest}){
  const root=resolve(buildRoot),worker=await lstat(join(root,'worker.js'));
  if(!worker.isFile()||worker.isSymbolicLink())fail('Build Worker first');
  if(archivePinDigest!==undefined&&!/^[a-f0-9]{64}$/.test(archivePinDigest))fail('Invalid archive pin digest');
  if(continuityDigest!==undefined&&!/^[a-f0-9]{64}$/.test(continuityDigest))fail('Invalid release continuity digest');
  if(calendarRecoveryPinDigest!==undefined&&!/^[a-f0-9]{64}$/.test(calendarRecoveryPinDigest))fail('Invalid calendar recovery pin digest');
  const hashes=await installEdition(join(root,'assets'),edition);
  await verifyEditionAssets(join(root,'assets'),hashes,edition.schemaVersion??1);
  const receipt={schemaVersion:edition.schemaVersion??1,purpose:edition.purpose,edition:edition.edition,approvalDigest:edition.approvalDigest,assetHashes:hashes,index:edition.index,...(archivePinDigest===undefined?{}:{archivePinDigest}),...(continuityDigest===undefined?{}:{continuityDigest}),...(calendarRecoveryPinDigest===undefined?{}:{calendarRecoveryPinDigest}),bundleSha256:await bundleDigest(root)};
  await writeFile(join(root,RECEIPT),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
  return receipt;
}
export async function verifyReleaseForDeployment({buildRoot,approvalBytes,approvalDigest,branch,archivePinDigest,continuityDigest,calendarRecoveryPinDigest}){
  if(branch!=='main')fail('Production release requires the trusted main build');
  const approval=readApproval(approvalBytes,approvalDigest,'production');
  const root=resolve(buildRoot),receiptPath=join(root,RECEIPT),receiptStat=await lstat(receiptPath);
  if(!receiptStat.isFile()||receiptStat.isSymbolicLink())fail('Missing valid release receipt');
  const r=JSON.parse(await readFile(receiptPath,'utf8'));
  if(r.schemaVersion!==approval.schemaVersion||r.purpose!=='production'||r.edition!==approval.edition||r.approvalDigest!==approvalDigest)fail('Release receipt approval mismatch');
  if(r.archivePinDigest!==archivePinDigest)fail('Release archive pin mismatch');
  if(r.calendarRecoveryPinDigest!==calendarRecoveryPinDigest)fail('Calendar recovery pin mismatch');
  if(r.continuityDigest!==continuityDigest)fail('Release continuity mismatch');
  const expectedIndex=indexFor(approval);
  if(JSON.stringify(r.index)!==JSON.stringify(expectedIndex))fail('Release index approval mismatch');
  const expectedNames=expectedEditionNames(approval);
  if(JSON.stringify(Object.keys(r.assetHashes).sort())!==JSON.stringify(expectedNames))fail('Missing or unexpected approved assets');
  await verifyEditionAssets(join(root,'assets'),r.assetHashes,r.schemaVersion);
  if(r.bundleSha256!==await bundleDigest(root))fail('Release package changed after validation');
  return r;
}
