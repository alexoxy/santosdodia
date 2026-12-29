import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileEdition,sha256} from './approved-edition.mjs';
import {applySharedStaticChrome} from './shared-static-chrome.mjs';
import {finalizeRelease,verifyReleaseForDeployment} from './release-package.mjs';

const locales=['pt-PT','en','es','it'];
// Fictional repeated vocabulary exercises the word-count gate only; not editorial approval.
const draft=(locale)=>Buffer.from('# '+locale+' fixture\n\n'+Array.from({length:5},(_,i)=>Array.from({length:49},(_,j)=>locale=== 'pt-PT'?'palavra'+(i*49+j):locale==='en'?'word'+(i*49+j):locale==='es'?'texto'+(i*49+j):'parola'+(i*49+j)).join(' ')).join('\n\n')+'\n\n## Fontes\n- [A](https://one.example.test/)\n- [B](https://two.example.test/)\n');
const bodies=new Map(locales.map(l=>[l,draft(l)]));
const master=sha256(bodies.get('pt-PT'));
const entry=l=>({sourceId:'id:source-'+l,revision:'r1',snapshotId:'id:snapshot-'+l,snapshotRevision:'s1',sha256:sha256(bodies.get(l)),slug:'fictional-person',locale:l,observanceId:'rc:Fixture',profileId:'fixture',masterSha256:master,calendarContext:{tradition:'coptic-orthodox',country:'EG'}});
const make=(entries,scope='approved-for-publication')=>Buffer.from(JSON.stringify({schemaVersion:2,edition:'fixture-multi',scope,entries:scope==='private-preview'?entries.map(e=>{const x={...e};delete x.snapshotId;delete x.snapshotRevision;return x}):entries}));
const fetchRevision=async(id,revision)=>({id,revision,bytes:bodies.get(id.replace(/^id:(snapshot|source)-/,''))});
async function compile(entries=locales.map(entry),scope='approved-for-publication'){
 const approvalBytes=make(entries,scope);
 return compileEdition({approvalBytes,approvalDigest:sha256(approvalBytes),purpose:scope==='private-preview'?'private-preview':'production',fetchRevision});
}
test('four localized approved routes, reciprocal alternates and same independent calendar context',async()=>{
 const e=await compile();
 assert.equal(e.index.length,4);assert.equal(e.files.size,12);
 const h=e.files.get('en/saint/fictional-person.html');
 assert.match(h,/<html lang="en">/);assert.match(h,/hreflang="pt-PT" href="https:\/\/www.santosdodia.com\/pt\/santo\/fictional-person"/);
 assert.match(h,/tradition=coptic-orthodox&amp;country=EG/);assert.match(h,/Subscribe to calendar/);
 assert.doesNotMatch(h,/católico português|id:snapshot/);
 assert.match(e.files.get('es/santo/fictional-person.html'),/Fuentes/);
 assert.match(e.files.get('it/santo/fictional-person.html'),/Fonti/);
});
test('unapproved locales stay absent, including sitemap and alternate tags',async()=>{
 const e=await compile([entry('pt-PT'),entry('en')]);
 assert.equal(e.files.size,6);assert.doesNotMatch(e.files.get('en/saint/fictional-person.html'),/hreflang="(es|it)"/);
 assert.equal(e.files.has('es/santo/fictional-person.html'),false);
});
test('translation without master, wrong master hash, changed identity or jurisdiction is rejected',async()=>{
 for(const bad of [[entry('en')],[entry('pt-PT'),{...entry('en'),masterSha256:'0'.repeat(64)}],[entry('pt-PT'),{...entry('en'),calendarContext:{tradition:'roman-catholic',country:'PT'}}],[entry('pt-PT'),{...entry('en'),observanceId:'other'}]]){
  await assert.rejects(compile(bad),/master|context/);
 }
});
test('thin content fails new editorial quality gate without weakening version-one input',async()=>{
 const old=bodies.get('en');bodies.set('en',Buffer.from('# Fixture\n\nShort fiction.\n\n## Fontes\n- [A](https://one.example.test/)\n- [B](https://two.example.test/)'));
 try{await assert.rejects(compile([entry('pt-PT'),entry('en')]),/quality gate/)}finally{bodies.set('en',old)}
});
test('multilingual receipt and exact files verify; unexpected language directory fails',async()=>{
 const root=await mkdtemp(join(tmpdir(),'sdd-multi-'));try{
  await mkdir(join(root,'assets'));await writeFile(join(root,'worker.js'),'export default {}');
  const e=await compile([entry('pt-PT'),entry('en')]);await finalizeRelease({buildRoot:root,edition:e});
  const approvalBytes=make([entry('pt-PT'),entry('en')]);const args={buildRoot:root,approvalBytes,approvalDigest:sha256(approvalBytes),branch:'main'};
  await verifyReleaseForDeployment(args);
  await mkdir(join(root,'assets','es','santo'),{recursive:true});await writeFile(join(root,'assets','es','santo','hidden.html'),'unapproved');
  await assert.rejects(verifyReleaseForDeployment(args),/collision/);
 }finally{await rm(root,{recursive:true,force:true})}
});
test('private multilingual preview creates no sitemap, noindex, cannot deploy',async()=>{
 const e=await compile([entry('pt-PT'),entry('en')],'private-preview');
 assert.equal(e.files.size,4);assert.match(e.files.get('en/saint/fictional-person.html'),/noindex,nofollow/);
 const root=await mkdtemp(join(tmpdir(),'sdd-multi-'));try{await mkdir(join(root,'assets'));await writeFile(join(root,'worker.js'),'export default {}');await finalizeRelease({buildRoot:root,edition:e});
 const approvalBytes=make([entry('pt-PT'),entry('en')]);await assert.rejects(verifyReleaseForDeployment({buildRoot:root,approvalBytes,approvalDigest:sha256(approvalBytes),branch:'main'}),/receipt approval mismatch/);
 }finally{await rm(root,{recursive:true,force:true})}
});

test('schema 3 mixed Wiki + saint editions share immutable release pipeline',async()=>{
 const saint={...entry('pt-PT'),kind:'saint'};
 const wiki={...entry('pt-PT'),kind:'wiki',conceptId:'concept-fixture',slug:'fictional-term',sourceId:'id:wiki-source',snapshotId:'id:wiki-snapshot'};
 delete wiki.profileId;delete wiki.observanceId;
 const manifest3=Buffer.from(JSON.stringify({schemaVersion:3,edition:'fixture-wiki',scope:'approved-for-publication',entries:[saint,wiki]}));
 const e=await compileEdition({approvalBytes:manifest3,approvalDigest:sha256(manifest3),fetchRevision:async(id,revision)=>({id,revision,bytes:bodies.get('pt-PT')})});
 assert.equal(e.index.length,2);
 assert.match(e.files.get('pt/wiki/fictional-term.html'),/\/pt\/wiki\/indice/);
 assert.match(e.files.get('pt/wiki/indice.html'),/\/pt\/wiki\/fictional-term/);
 assert.match(e.files.get('pt/wiki/sitemap.xml'),/\/pt\/wiki\/indice/);
 assert.ok(e.files.has('pt/santo/fictional-person.html'));
 assert.equal(e.index.find(x=>x.kind==='wiki').profileId,undefined);
 const root=await mkdtemp(join(tmpdir(),'sdd-wiki-'));try{
  await mkdir(join(root,'assets'));await writeFile(join(root,'worker.js'),'export default {}');
  await mkdir(join(root,'.next','server','app','pt'),{recursive:true});
  await writeFile(join(root,'.next','server','app','pt','faq.body'),'<html lang="pt"><!--SDD_CHROME_HEADER_START--><header class="site-header">Shared fixture</header><!--SDD_CHROME_HEADER_END--><!--SDD_CHROME_FOOTER_START--><footer class="site-footer">Shared fixture</footer><!--SDD_CHROME_FOOTER_END-->');
  await applySharedStaticChrome(e,root);
  for(const name of ['pt/wiki/fictional-term.html','pt/wiki/indice.html','pt/santo/fictional-person.html'])assert.match(e.files.get(name),/Shared fixture/);
  await finalizeRelease({buildRoot:root,edition:e});
  await verifyReleaseForDeployment({buildRoot:root,approvalBytes:manifest3,approvalDigest:sha256(manifest3),branch:'main'});
  await writeFile(join(root,'assets','pt','wiki','draft.html'),'unapproved');
  await assert.rejects(verifyReleaseForDeployment({buildRoot:root,approvalBytes:manifest3,approvalDigest:sha256(manifest3),branch:'main'}),/unexpected|Unexpected/);
 }finally{await rm(root,{recursive:true,force:true})}
});
test('schema 3 refuses draft scope in production and missing master, keeps draft Wiki noindex',async()=>{
 const w={...entry('pt-PT'),kind:'wiki',conceptId:'concept-fixture',slug:'ficcao'};
 delete w.profileId;delete w.observanceId;delete w.snapshotId;delete w.snapshotRevision;
 const b=Buffer.from(JSON.stringify({schemaVersion:3,edition:'fixture-draft',scope:'private-preview',entries:[w]}));
 const reader=async(id,revision)=>({id,revision,bytes:bodies.get('pt-PT')});
 await assert.rejects(compileEdition({approvalBytes:b,approvalDigest:sha256(b),fetchRevision:reader}),/approval/);
 const e=await compileEdition({approvalBytes:b,approvalDigest:sha256(b),purpose:'private-preview',fetchRevision:reader});
 assert.match(e.files.get('pt/wiki/indice.html'),/noindex,nofollow/);
 assert.equal(e.files.has('pt/wiki/sitemap.xml'),false);
});
