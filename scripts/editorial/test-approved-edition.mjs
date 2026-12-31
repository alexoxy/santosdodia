import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileEdition,parseBiography,createDropboxRevisionReader,sha256,installEdition,verifyEditionAssets} from './approved-edition.mjs';
import {publicBuildEnvironment,finalizeRelease,verifyReleaseForDeployment} from './release-package.mjs';
const body=Buffer.from('# Santo Fictício\n\n**Ficha de teste**\n\nTexto inteiramente fictício.\n\n## Fontes\n- [Fonte de teste](https://example.test/): evidência fictícia.\n');
const entry={sourceId:'id:fixture',revision:'r1',sha256:sha256(body),locale:'pt-PT',slug:'santo-ficticio',observanceId:'rc:Fixture',profileId:'fixture'};
const manifest=(scope='approved-for-publication',entries=[entry])=>Buffer.from(JSON.stringify({schemaVersion:1,edition:'fixture-dec22',scope,entries:scope==='approved-for-publication'?entries.map((e,i)=>({...e,snapshotId:'id:snapshot-'+i,snapshotRevision:'s1'})):entries}));
const provider=async(id,revision)=>({id,revision,bytes:body});
const compile=(scope='approved-for-publication',fn=provider,entries=[entry])=>{let approvalBytes=manifest(scope,entries);return compileEdition({approvalBytes,approvalDigest:sha256(approvalBytes),purpose:scope==='private-preview'?'private-preview':'production',fetchRevision:fn})};
test('Markdown source references and formatting are escaped',()=>{let parsed=parseBiography(body);assert.equal(parsed.title,'Santo Fictício');assert.equal(parsed.sources.length,1);assert.throws(()=>parseBiography(Buffer.from(body.toString().replace('Texto inteiramente fictício.','<script>alert(1)</script>'))));});
test('Private preview not public: noindex, no sitemap',async()=>{let e=await compile('private-preview');assert.match(e.files.get('santo-ficticio.html'),/noindex,nofollow/);assert.equal(e.files.has('sitemap.xml'),false)});
test('Exact pin, id, revision, file digest and duplicate identities must match',async()=>{let b=manifest(); await assert.rejects(compileEdition({approvalBytes:b,approvalDigest:'0'.repeat(64),fetchRevision:provider}),/digest mismatch/);await assert.rejects(compile(undefined,async()=>({id:'id:other',revision:'r1',bytes:body})),/source mismatch/);await assert.rejects(compile(undefined,async()=>({id:'id:snapshot-0',revision:'r2',bytes:body})),/source mismatch/);await assert.rejects(compile(undefined,async()=>({id:'id:snapshot-0',revision:'s1',bytes:Buffer.from('tampered')})),/source mismatch/);await assert.rejects(compile(undefined,provider,[entry,{...entry,slug:'outro'}]),/Duplicate/);});
test('Dropbox direct reader checks revision metadata, request path and exact length',async()=>{let calls=0;let reader=createDropboxRevisionReader('test-token',{fetchImpl:async(url,req)=>{calls++;assert.equal(url,'https://content.dropboxapi.com/2/files/download');assert.deepEqual(JSON.parse(req.headers['Dropbox-API-Arg']),{path:'rev:r1'});return new Response(body,{headers:{'dropbox-api-result':JSON.stringify({id:entry.sourceId,rev:entry.revision,size:body.length})}})}});let src=await reader(entry.sourceId,entry.revision);assert.equal(sha256(src.bytes),entry.sha256);assert.equal(calls,1);await assert.rejects(createDropboxRevisionReader('test-token',{fetchImpl:async()=>new Response('',{status:403})})(entry.sourceId,entry.revision),/HTTP 403/);});
test('approved output reads only independent archived snapshot, not author source',async()=>{let calls=0;let e=await compile(undefined,async(id,revision)=>{calls++;assert.equal(id,'id:snapshot-0');assert.equal(revision,'s1');return {id,revision,bytes:body}});assert.equal(calls,1);assert.deepEqual([...e.files.keys()],['santo-ficticio.html','indice.json','sitemap.xml']);let h=e.files.get('santo-ficticio.html');assert.match(h,/Subscrever calendário/);assert.match(h,/example.test/);assert.doesNotMatch(h,/noindex|id:fixture|id:snapshot|r1/);});
test('release receipt guards changed worker, extra assets, and wrong manifest/branch',async()=>{const d=await mkdtemp(join(tmpdir(),'editorial-test-'));try{await mkdir(join(d,'assets'));await writeFile(join(d,'worker.js'),'export default {}');let e=await compile();await finalizeRelease({buildRoot:d,edition:e});let b=manifest();let args={buildRoot:d,approvalBytes:b,approvalDigest:sha256(b),branch:'main'};assert.equal((await verifyReleaseForDeployment(args)).edition,e.edition);await assert.rejects(verifyReleaseForDeployment({...args,branch:'preview'}),/trusted main/);await writeFile(join(d,'worker.js'),'modified');await assert.rejects(verifyReleaseForDeployment(args),/package changed/);await writeFile(join(d,'worker.js'),'export default {}');await writeFile(join(d,'assets/pt/santo/draft.html'),'forbidden');await assert.rejects(verifyReleaseForDeployment(args),/Unexpected/);await rm(join(d,'assets/pt/santo/draft.html'));await writeFile(join(d,'assets/pt/santo/santo-ficticio.html'),'bad');await assert.rejects(verifyReleaseForDeployment(args),/integrity failed/);}finally{await rm(d,{recursive:true,force:true})}});
test('private preview bundle cannot be deployed on trusted main',async()=>{const d=await mkdtemp(join(tmpdir(),'editorial-test-'));try{await mkdir(join(d,'assets'));await writeFile(join(d,'worker.js'),'export default {}');let e=await compile('private-preview');await finalizeRelease({buildRoot:d,edition:e});let b=manifest();await assert.rejects(verifyReleaseForDeployment({buildRoot:d,approvalBytes:b,approvalDigest:sha256(b),branch:'main'}),/receipt approval mismatch/)}finally{await rm(d,{recursive:true,force:true})}});
test('source unavailable cannot install another edition or modify last known bundle',async()=>{const d=await mkdtemp(join(tmpdir(),'editorial-test-'));try{let e=await compile();let h=await installEdition(d,e);const original=await readFile(join(d,'pt/santo/santo-ficticio.html'));await assert.rejects(compile(undefined,async()=>{throw new Error('unavailable')}));await assert.rejects(installEdition(d,e),/collision/);assert.deepEqual(await readFile(join(d,'pt/santo/santo-ficticio.html')),original);await verifyEditionAssets(d,h)}finally{await rm(d,{recursive:true,force:true})}});
test('secret values stripped before Next build; only index is public',()=>{const env=publicBuildEnvironment({SDD_EDITORIAL_APPROVAL_JSON:'private',SDD_EDITORIAL_DROPBOX_REFRESH_TOKEN:'private',DROPBOX_REFRESH_TOKEN:'private',KEEP:'yes'},[entry]);assert.equal(env.SDD_EDITORIAL_APPROVAL_JSON,undefined);assert.equal(env.DROPBOX_REFRESH_TOKEN,undefined);assert.equal(env.KEEP,'yes');assert.equal(env.NEXT_PUBLIC_SDD_EDITORIAL_PUBLIC,'0')});

test('approved biography uses the same generated shared header and footer, without changing body bytes',async()=>{
 const {applySharedStaticChrome}=await import('./shared-static-chrome.mjs');
 const d=await mkdtemp(join(tmpdir(),'sdd-shared-chrome-'));
 try{
  const dir=join(d,'.next','server','app','pt');await mkdir(dir,{recursive:true});
  const header='<!--SDD_CHROME_HEADER_START--><header class="site-header">Shared header</header><!--SDD_CHROME_HEADER_END-->';
  const footer='<!--SDD_CHROME_FOOTER_START--><footer class="site-footer">Shared footer</footer><!--SDD_CHROME_FOOTER_END-->';
  await writeFile(join(dir,'faq.body'),'<html lang="pt">'+header+'<main>FAQ</main>'+footer+'</html>');
  const edition=await compile(),key='santo-ficticio.html',before=edition.files.get(key);
  assert.ok(before.includes('SDD_CHROME_HEADER_START'));assert.ok(before.includes('SDD_CHROME_FOOTER_START'));
  await applySharedStaticChrome(edition,d);const after=edition.files.get(key);
  assert.ok(after.includes(header)&&after.includes(footer));
  const strip=html=>html.replace(/<!--SDD_CHROME_HEADER_START-->[\s\S]*?<!--SDD_CHROME_HEADER_END-->/,'').replace(/<!--SDD_CHROME_FOOTER_START-->[\s\S]*?<!--SDD_CHROME_FOOTER_END-->/,'');
  assert.equal(strip(before),strip(after));
 }finally{await rm(d,{recursive:true,force:true})}
});

test('release preflight and pre-upload both reject an over-size non-editorial static asset',async()=>{
 const {truncate}=await import('node:fs/promises');
 const d=await mkdtemp(join(tmpdir(),'editorial-budget-'));
 try{
   await mkdir(join(d,'assets'));await writeFile(join(d,'worker.js'),'export default {}');
   const file=join(d,'assets','large.bin');await writeFile(file,'x');await truncate(file,25*1024*1024+1);
   const edition=await compile();
   await assert.rejects(finalizeRelease({buildRoot:d,edition}),/25 MiB/);
   await assert.rejects(readFile(join(d,'editorial-release-receipt.json')),e=>e.code==='ENOENT');
   await assert.rejects(readFile(join(d,'assets','pt','santo','santo-ficticio.html')),e=>e.code==='ENOENT');
   await truncate(file,1);await finalizeRelease({buildRoot:d,edition});
   await truncate(file,25*1024*1024+1);
   const approvalBytes=manifest();
   await assert.rejects(verifyReleaseForDeployment({buildRoot:d,approvalBytes,approvalDigest:sha256(approvalBytes),branch:'main'}),/25 MiB/);
 }finally{await rm(d,{recursive:true,force:true})}
});
