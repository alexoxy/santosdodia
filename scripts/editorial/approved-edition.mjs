import { createHash } from 'node:crypto';
import { lstat, mkdir, writeFile, readdir, readFile, rename, rm, mkdtemp } from 'node:fs/promises';
import { resolve, join } from 'node:path';
const utf8=new TextDecoder('utf-8',{fatal:true});
const origin='https://www.santosdodia.com';
const SOURCE_PREFIX='/pt/santo/';
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=message=>{throw new Error(message)};
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const slug=s=>typeof s==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)&&s.length<=100;
const safeId=s=>typeof s==='string'&&/^[A-Za-z0-9:_-]{1,140}$/.test(s);
const strict=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const text=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(s);
const quote=s=>s.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const format=s=>quote(s).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*\n]+)\*/g,'<em>$1</em>');
function href(s){try{const u=new URL(s);if(u.protocol==='https:'&&!u.username&&!u.password&&u.hostname)return u.href}catch{}fail('Invalid source URL')}
export function parseBiography(bytes) {
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>96*1024)fail('Invalid biography bytes');
  const raw=utf8.decode(bytes).replace(/\r\n/g,'\n').trimEnd();
  if(/<\/?[a-z][^>]*>/iu.test(raw)||/^```/m.test(raw))fail('Unsupported Markdown or raw HTML');
  const lines=raw.split('\n');const title=lines.shift()?.match(/^# (.+)$/u)?.[1];
  if(!text(title,200))fail('Missing valid title');
  const marker=lines.findIndex(x=>x==='## Fontes');
  if(marker<1||lines.filter(x=>x==='## Fontes').length!==1)fail('Missing unique sources section');
  const body=lines.slice(0,marker).join('\n').trim();
  if(/^\s*#/m.test(body)||/\]\(/.test(body))fail('Unsupported body structure');
  const paragraphs=body.split(/\n\s*\n/u).flatMap(p=>p.split(/  \n/u)).map(p=>p.replace(/\n/g,' ').trim()).filter(Boolean);
  if(!paragraphs.length||paragraphs.length>30||!paragraphs.every(x=>text(x,4096)))fail('Invalid body paragraphs');
  const sources=lines.slice(marker+1).filter(x=>x.trim()).map(line=>{
    const m=line.match(/^- \[([^\]]+)\]\((https:\/\/[^\s)]+)\)(?::\s*(.*))?$/u);
    if(!m||!text(m[1],240)||(m[3]&&!text(m[3],500)))fail('Invalid Markdown source reference');
    return {label:m[1],url:href(m[2]),note:m[3]??''};
  });
  if(!sources.length||sources.length>20)fail('Invalid sources count');
  return {title,paragraphs,sources};
}
export function readApproval(bytes,expected,purpose='production') {
  if(!hex(expected)||!(bytes instanceof Uint8Array)||bytes.length>128*1024||sha256(bytes)!==expected)fail('Approval digest mismatch');
  const a=JSON.parse(utf8.decode(bytes));
  if(!strict(a,['schemaVersion','edition','scope','entries'])||a.schemaVersion!==1||!slug(a.edition)||
    a.scope!==(purpose==='production'?'approved-for-publication':'private-preview')||!Array.isArray(a.entries)||a.entries.length<1||a.entries.length>100)fail('Invalid edition approval');
  const routes=new Set(),ids=new Set(),people=new Set(),observances=new Set(),snapshots=new Set();
  for(const e of a.entries){
    if(!strict(e,['sourceId','revision','sha256','slug','locale','observanceId','profileId',...(purpose==='production'?['snapshotId','snapshotRevision']:[])])||!/^id:[A-Za-z0-9_-]+$/.test(e.sourceId)||!safeId(e.revision)||!hex(e.sha256)||!slug(e.slug)||e.locale!=='pt-PT'||!safeId(e.observanceId)||!safeId(e.profileId))fail('Invalid approved record');
    if(purpose==='production'){
      // Copy approved bytes once into a separate immutable archive; never
      // request the mutable author/draft file on a production build.
      if(!/^id:[A-Za-z0-9_-]+$/.test(e.snapshotId)||!safeId(e.snapshotRevision)||e.snapshotId===e.sourceId||snapshots.has(e.snapshotId))fail('Invalid immutable editorial snapshot');
      snapshots.add(e.snapshotId);
    }
    if(routes.has(e.slug)||ids.has(e.sourceId)||people.has(e.profileId)||observances.has(e.observanceId))fail('Duplicate approval record');
    routes.add(e.slug);ids.add(e.sourceId);people.add(e.profileId);observances.add(e.observanceId);
  }
  return a;
}
const css='body{margin:0;background:#faf8f3;color:#202b3b;font:17px/1.65 system-ui,sans-serif}main,header{max-width:760px;margin:auto;padding:1.5rem}header{font-weight:700}h1{font-size:clamp(2rem,6vw,3rem);line-height:1.16;font-family:Georgia,serif}h2{font-size:1.2rem}a{color:#193d71}a:focus-visible{outline:3px solid #193d71;outline-offset:3px}.action{display:inline-block;background:#193d71;color:white;padding:.75rem 1rem;border-radius:.35rem;text-decoration:none}.source{overflow-wrap:anywhere}footer{margin-top:2rem;color:#425466}';
const render=(d,e,preview)=>['<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">','<title>'+quote(d.title)+' | Santos do Dia</title>','<link rel="canonical" href="'+origin+SOURCE_PREFIX+e.slug+'">',preview?'<meta name="robots" content="noindex,nofollow">':'','<style>'+css+'</style></head><body>','<header><a href="/">Santos do Dia</a></header><main><article><h1>'+quote(d.title)+'</h1>',...d.paragraphs.map(p=>'<p>'+format(p)+'</p>'),'<h2>Fontes</h2><ul class="source">',...d.sources.map(s=>'<li><a href="'+quote(s.url)+'">'+quote(s.label)+'</a>'+(s.note?': '+quote(s.note):'')+'</li>'),'</ul><p><a class="action" href="/calendar/subscribe?tradition=roman-catholic&amp;country=PT">Subscrever calendário católico português</a></p><p><a href="/calendar">Ver todos os calendários</a></p><footer>Conteúdo editorial do Santos do Dia.</footer></article></main></body></html>\n'].join('\n');
export async function compileEdition({approvalBytes,approvalDigest,purpose='production',fetchRevision}) {
  const a=readApproval(approvalBytes,approvalDigest,purpose);
  if(typeof fetchRevision!=='function')fail('No source reader');
  const files=new Map(),index=[];
  for(const e of [...a.entries].sort((a,b)=>a.slug.localeCompare(b.slug,'en'))){
    const id=purpose==='production'?e.snapshotId:e.sourceId, revision=purpose==='production'?e.snapshotRevision:e.revision;
    const src=await fetchRevision(id,revision);
    if(src?.id!==id||src?.revision!==revision||!(src?.bytes instanceof Uint8Array)||sha256(src.bytes)!==e.sha256)fail('Exact Dropbox source mismatch');
    const d=parseBiography(src.bytes);
    files.set(e.slug+'.html',render(d,e,purpose!=='production'));
    index.push({observanceId:e.observanceId,profileId:e.profileId,locale:e.locale,slug:e.slug});
  }
  files.set('indice.json',JSON.stringify(index)+'\n');
  // Private previews deliberately do not have a sitemap.
  if(purpose==='production')files.set('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+index.map(e=>'<url><loc>'+origin+SOURCE_PREFIX+e.slug+'</loc></url>').join('')+'</urlset>\n');
  return {purpose,edition:a.edition,approvalDigest,index,files};
}
export function createDropboxRevisionReader(accessToken,{fetchImpl=fetch}={}){
  if(typeof accessToken!=='string'||accessToken.length<8)fail('Missing dedicated editorial read token');
  return async(id,revision)=>{
    // Scope files.content.read only; no runtime binding, no revision fallback.
    const response=await fetchImpl('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Dropbox-API-Arg':JSON.stringify({path:'rev:'+revision})},redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!response.ok)fail('Dropbox revision unavailable (HTTP '+response.status+')');
    let metadata;try{metadata=JSON.parse(response.headers.get('dropbox-api-result')??'')}catch{fail('Missing Dropbox revision metadata')}
    if(metadata.id!==id||metadata.rev!==revision||!Number.isInteger(metadata.size)||metadata.size<1||metadata.size>96*1024)fail('Dropbox revision metadata mismatch');
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length!==metadata.size)fail('Dropbox source size mismatch');
    return {id:metadata.id,revision:metadata.rev,bytes};
  };
}
async function ordinaryDir(p){let s=await lstat(p);if(!s.isDirectory()||s.isSymbolicLink())fail('Invalid asset directory')}
export async function installEdition(assetsRoot,edition){
  const root=resolve(assetsRoot);await ordinaryDir(root);
  const parent=join(root,'pt');await mkdir(parent,{recursive:true});await ordinaryDir(parent);
  const target=join(parent,'santo');
  // A clean code build must not contain a competing previously generated edition.
  try{await lstat(target);fail('Editorial route collision or stale build')}catch(e){if(e.code!=='ENOENT')throw e}
  const temporary=await mkdtemp(join(parent,'.edition-'));
  try{
    for(const [name,body] of edition.files){
      if(!/^[a-z0-9-]+\.(?:html|json|xml)$/.test(name))fail('Unexpected editorial file');
      await writeFile(join(temporary,name),body,{flag:'wx'});
    }
    await rename(temporary,target);
  }catch(e){await rm(temporary,{recursive:true,force:true});throw e}
  return Object.fromEntries([...edition.files].map(([n,b])=>[n,sha256(b)]));
}
export async function verifyEditionAssets(assetsRoot,expected){
  const dir=join(resolve(assetsRoot),'pt','santo');await ordinaryDir(dir);
  const names=await readdir(dir);
  if(names.length!==Object.keys(expected).length||names.some(n=>!Object.hasOwn(expected,n)))fail('Unexpected or missing editorial asset');
  for(const n of names){
    if(!/^[a-z0-9-]+\.(?:html|json|xml)$/.test(n))fail('Invalid editorial asset name');
    const p=join(dir,n),s=await lstat(p);
    if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||sha256(await readFile(p))!==expected[n])fail('Editorial asset integrity failed');
  }
}
