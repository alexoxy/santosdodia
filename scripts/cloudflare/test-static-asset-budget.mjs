import test from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { assertStaticAssetBudget, ASSET_LIMITS } from './static-asset-budget.mjs';

const root=resolve('fixtures-static-assets');
const stat=(type,size=0)=>({size,isDirectory:()=>type==='dir',isFile:()=>type==='file',isSymbolicLink:()=>type==='link'});
function fixture(count,extra={}) {
  const paths=new Map([[root,stat('dir')],[join(root,'nested'),stat('dir')],[join(root,'_headers'),stat('file',20)]]);
  const names=['nested','_headers'];
  const nested=Array.from({length:count},(_,i)=>'file-'+i+'.html');
  for(const n of nested)paths.set(join(root,'nested',n),stat('file',123));
  for(const [name,value] of Object.entries(extra)){paths.set(join(root,name),value);names.push(name)}
  return {lstat:async p=>{if(!paths.has(p))throw new Error('missing');return paths.get(p)},readdir:async p=>p===root?names:p===join(root,'nested')?nested:[]};
}

test('counts every file recursively including headers and planned editorial UTF-8 bytes',async()=>{
 const warnings=[];const report=await assertStaticAssetBudget(root,{fs:fixture(4),additions:['éé',Buffer.alloc(150)],warn:x=>warnings.push(x)});
 assert.deepEqual(report,{existingFiles:5,projectedFiles:7,largestBytes:150,remainingBeforeBlock:15992});assert.equal(warnings.length,0);
});
test('warn exactly at 14000, block exactly at 16000, including pending pages',async()=>{
 const warnings=[];assert.equal((await assertStaticAssetBudget(root,{fs:fixture(13998),warn:x=>warnings.push(x)})).projectedFiles,13999);
 assert.equal(warnings.length,0);
 assert.equal((await assertStaticAssetBudget(root,{fs:fixture(13998),additions:['one'],warn:x=>warnings.push(x)})).projectedFiles,14000);
 assert.equal(warnings.length,1);
 assert.equal((await assertStaticAssetBudget(root,{fs:fixture(15998),warn:()=>{}})).projectedFiles,15999);
 await assert.rejects(assertStaticAssetBudget(root,{fs:fixture(15998),additions:['one']}),/budget exhausted/);
 await assert.rejects(assertStaticAssetBudget(root,{fs:fixture(15999)}),/budget exhausted/);
});
test('25 MiB boundary, oversized, symbolic link, unusual file, unknown size and missing directory',async()=>{
 assert.equal((await assertStaticAssetBudget(root,{fs:fixture(0,{large:stat('file',ASSET_LIMITS.bytes)})})).largestBytes,ASSET_LIMITS.bytes);
 await assert.rejects(assertStaticAssetBudget(root,{fs:fixture(0,{large:stat('file',ASSET_LIMITS.bytes+1)})}),/25 MiB/);
 await assert.rejects(assertStaticAssetBudget(root,{fs:fixture(0,{link:stat('link')})}),/Symlink/);
 await assert.rejects(assertStaticAssetBudget(root,{fs:fixture(0,{socket:stat('other')})}),/Unknown file type/);
 await assert.rejects(assertStaticAssetBudget(root,{fs:fixture(0),additions:[null]}),/unknown/);
 await assert.rejects(assertStaticAssetBudget(root,{fs:fixture(0),additions:['é'.repeat(ASSET_LIMITS.bytes/2+1)]}),/25 MiB/);
 await assert.rejects(assertStaticAssetBudget(root,{fs:{...fixture(0),lstat:async()=>{throw new Error('missing')}}}),/missing/);
});
