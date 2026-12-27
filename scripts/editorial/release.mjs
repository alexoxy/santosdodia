import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { compileEdition,createDropboxRevisionReader,readApproval,sha256 } from './approved-edition.mjs';
import {assertEditionContinuity} from './edition-continuity.mjs';
import { createApprovedArchiveReader,readArchivePin } from './approved-archive.mjs';
import { finalizeRelease,publicBuildEnvironment,verifyReleaseForDeployment } from './release-package.mjs';
import { refreshDropboxAccessToken } from '../dropbox/oauth.mjs';
import {readRecoveryPin,readApprovedRecoveryArchive,installRecoveryAssets} from './calendar-recovery-archive.mjs';
import { materializeCrawlerDiscovery, materializeInternationalDiscovery } from '../cloudflare/materialize-crawler-discovery.mjs';
import { applySharedStaticChrome } from './shared-static-chrome.mjs';
const command=process.argv[2];
const buildRoot=resolve('.open-next');
const approvalBytes=Buffer.from(process.env.SDD_EDITORIAL_APPROVAL_JSON??'');
const approvalDigest=process.env.SDD_EDITORIAL_APPROVAL_SHA256??'';
const branch=process.env.WORKERS_CI_BRANCH;
if(branch!=='main')throw new Error('Production release requires the trusted main build');
readApproval(approvalBytes,approvalDigest,'production');
const previous=process.env.SDD_EDITORIAL_PREDECESSOR_JSON;
const continuityDigest=assertEditionContinuity({approvalBytes,approvalDigest,mode:process.env.SDD_EDITORIAL_CONTINUITY_MODE,previousBytes:previous===undefined?undefined:Buffer.from(previous),previousDigest:process.env.SDD_EDITORIAL_PREDECESSOR_SHA256});
const archivePin=process.env.SDD_EDITORIAL_ARCHIVE_PIN_JSON;
if(archivePin!==undefined)readArchivePin(archivePin,approvalDigest);
const archivePinDigest=archivePin===undefined?undefined:sha256(archivePin);
const recoveryPin=process.env.SDD_CALENDAR_RECOVERY_PIN_JSON;
readRecoveryPin(recoveryPin);
const calendarRecoveryPinDigest=sha256(recoveryPin);
function openNext(action,env){
  const result=spawnSync(resolve('node_modules/.bin/opennextjs-cloudflare'),[action],{env,stdio:'inherit'});
  if(result.status!==0)throw new Error('OpenNext '+action+' failed');
}
if(command==='build'){
  let token;try{token=await refreshDropboxAccessToken({appKey:process.env.SDD_EDITORIAL_DROPBOX_APP_KEY,appSecret:process.env.SDD_EDITORIAL_DROPBOX_APP_SECRET,refreshToken:process.env.SDD_EDITORIAL_DROPBOX_REFRESH_TOKEN,maxAttempts:1})}catch{throw new Error('Approved Dropbox source unavailable; live release unchanged')}
  const fetchRevision=archivePin===undefined?createDropboxRevisionReader(token):await createApprovedArchiveReader({approvalBytes,approvalDigest,pinJson:archivePin,accessToken:token});
  const edition=await compileEdition({approvalBytes,approvalDigest,fetchRevision});
  const recovery=await readApprovedRecoveryArchive({pinJson:recoveryPin,accessToken:token});
  openNext('build',publicBuildEnvironment(process.env,edition.index,"production",recovery.index));
  await installRecoveryAssets(resolve(buildRoot,'assets'),recovery);
  await materializeCrawlerDiscovery();
  await materializeInternationalDiscovery();
  await applySharedStaticChrome(edition);
  const result=await finalizeRelease({buildRoot,edition,archivePinDigest,continuityDigest,calendarRecoveryPinDigest});
  console.log('Approved static edition ready:',result.edition,'assets',Object.keys(result.assetHashes).length);
}else if(command==='deploy'||command==='upload'){
  await verifyReleaseForDeployment({buildRoot,approvalBytes,approvalDigest,branch,archivePinDigest,continuityDigest,calendarRecoveryPinDigest});
  openNext(command,publicBuildEnvironment(process.env,[]));
}else throw new Error('Use build, upload or deploy');
