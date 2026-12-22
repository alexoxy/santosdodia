import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { compileEdition,createDropboxRevisionReader,readApproval } from './approved-edition.mjs';
import { finalizeRelease,publicBuildEnvironment,verifyReleaseForDeployment } from './release-package.mjs';
import { refreshDropboxAccessToken } from '../dropbox/oauth.mjs';
const command=process.argv[2];
const buildRoot=resolve('.open-next');
const approvalBytes=Buffer.from(process.env.SDD_EDITORIAL_APPROVAL_JSON??'');
const approvalDigest=process.env.SDD_EDITORIAL_APPROVAL_SHA256??'';
const branch=process.env.WORKERS_CI_BRANCH;
if(branch!=='main')throw new Error('Production release requires the trusted main build');
readApproval(approvalBytes,approvalDigest,'production');
function openNext(action,env){
  const result=spawnSync(resolve('node_modules/.bin/opennextjs-cloudflare'),[action],{env,stdio:'inherit'});
  if(result.status!==0)throw new Error('OpenNext '+action+' failed');
}
if(command==='build'){
  let token;try{token=await refreshDropboxAccessToken({appKey:process.env.SDD_EDITORIAL_DROPBOX_APP_KEY,appSecret:process.env.SDD_EDITORIAL_DROPBOX_APP_SECRET,refreshToken:process.env.SDD_EDITORIAL_DROPBOX_REFRESH_TOKEN,maxAttempts:1})}catch{throw new Error('Approved Dropbox source unavailable; live release unchanged')}
  const edition=await compileEdition({approvalBytes,approvalDigest,fetchRevision:createDropboxRevisionReader(token)});
  openNext('build',publicBuildEnvironment(process.env,edition.index,"production"));
  const result=await finalizeRelease({buildRoot,edition});
  console.log('Approved static edition ready:',result.edition,'assets',Object.keys(result.assetHashes).length);
}else if(command==='deploy'||command==='upload'){
  await verifyReleaseForDeployment({buildRoot,approvalBytes,approvalDigest,branch});
  openNext(command,publicBuildEnvironment(process.env,[]));
}else throw new Error('Use build, upload or deploy');
