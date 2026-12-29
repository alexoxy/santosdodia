import { createHash } from 'node:crypto';
import { lstat, mkdir, writeFile, readdir, readFile, rename, rm, mkdtemp } from 'node:fs/promises';
import { resolve, join } from 'node:path';
const utf8=new TextDecoder('utf-8',{fatal:true});
const origin='https://www.santosdodia.com';
const LOCALES=Object.freeze({
  'pt-PT':{route:'pt/santo',ui:'pt',sources:'Fontes',subscribe:'Subscrever calendário',all:'Ver todos os calendários',byline:'Conteúdo editorial do Santos do Dia.'},
  en:{route:'en/saint',ui:'en',sources:'Sources',subscribe:'Subscribe to calendar',all:'View all calendars',byline:'Editorial content by Santos do Dia.'},
  es:{route:'es/santo',ui:'es',sources:'Fuentes',subscribe:'Suscribirse al calendario',all:'Ver todos los calendarios',byline:'Contenido editorial de Santos do Dia.'},
  it:{route:'it/santo',ui:'it',sources:'Fonti',subscribe:'Iscriviti al calendario',all:'Vedi tutti i calendari',byline:'Contenuto editoriale di Santos do Dia.'},
});
const TRADITIONS=new Set(['roman-catholic','greek-orthodox','eastern-orthodox','coptic-orthodox','armenian-apostolic','ethiopian-orthodox','syriac-orthodox','anglican']);
const spec=l=>Object.hasOwn(LOCALES,l)?LOCALES[l]:null;
const wiki=e=>e?.kind==='wiki';
const dirFor=e=>wiki(e)?spec(e.locale).ui+'/wiki':spec(e.locale).route;
const identity=e=>wiki(e)?'wiki:'+e.conceptId:'saint:'+e.profileId;
const legacy=e=>e?.legacyVersion===1;
export const routeFor=e=>'/'+dirFor(e)+'/'+e.slug;
export const sortEntries=entries=>[...entries].sort((a,b)=>a.locale.localeCompare(b.locale,'en')||a.slug.localeCompare(b.slug,'en')||dirFor(a).localeCompare(dirFor(b),'en'));
export function indexFor(a){return sortEntries(a.entries).map(e=>wiki(e)?{kind:'wiki',conceptId:e.conceptId,locale:e.locale,slug:e.slug}:{observanceId:e.observanceId,profileId:e.profileId,locale:e.locale,slug:e.slug});}
const keyFor=(e,name,version)=>version===1?name:dirFor(e)+'/'+name;
export function expectedEditionNames(a){
  const entries=indexFor(a),names=entries.map(e=>keyFor(e,e.slug+'.html',a.schemaVersion));
  for (const e of new Map(entries.map(e=>[dirFor(e),e])).values()) {
    names.push(keyFor(e,'indice.json',a.schemaVersion),keyFor(e,'sitemap.xml',a.schemaVersion));
    if(wiki(e))names.push(keyFor(e,'indice.html',a.schemaVersion));
  }
  return names.sort();
}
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
  if(!strict(a,['schemaVersion','edition','scope','entries'])||![1,2,3].includes(a.schemaVersion)||!slug(a.edition)||
    a.scope!==(purpose==='production'?'approved-for-publication':'private-preview')||!Array.isArray(a.entries)||a.entries.length<1||a.entries.length>100)fail('Invalid edition approval');
  const routes=new Set(),ids=new Set(),people=new Set(),observances=new Set(),snapshots=new Set(),groups=new Map();
  for(const e of a.entries){
    if(legacy(e)&&(a.schemaVersion!==3||e.kind!=='saint'||e.locale!=='pt-PT'))fail('Invalid legacy biography');
    if(wiki(e)&&e.slug==='indice')fail('Reserved Wiki index slug');
    if(a.schemaVersion===3&&!['saint','wiki'].includes(e?.kind))fail('Invalid editorial kind');
    if(!strict(e,['sourceId','revision','sha256','slug','locale',...(wiki(e)?['conceptId']:['observanceId','profileId']),...(a.schemaVersion===3?['kind']:[]),...(purpose==='production'?['snapshotId','snapshotRevision']:[]),...(legacy(e)?['legacyVersion']:a.schemaVersion>=2?['masterSha256','calendarContext']:[])])||!/^id:[A-Za-z0-9_-]+$/.test(e.sourceId)||!safeId(e.revision)||!hex(e.sha256)||!slug(e.slug)||!spec(e.locale)||(a.schemaVersion===1&&e.locale!=='pt-PT')||(wiki(e)?!safeId(e.conceptId):!safeId(e.observanceId)||!safeId(e.profileId)))fail('Invalid approved record');
    if(purpose==='production'){
      // Copy approved bytes once into a separate immutable archive; never
      // request the mutable author/draft file on a production build.
      if(!/^id:[A-Za-z0-9_-]+$/.test(e.snapshotId)||!safeId(e.snapshotRevision)||e.snapshotId===e.sourceId||snapshots.has(e.snapshotId))fail('Invalid immutable editorial snapshot');
      snapshots.add(e.snapshotId);
    }
    const person=identity(e)+'|'+e.locale,obs=(wiki(e)?identity(e):'saint:'+e.observanceId)+'|'+e.locale,path=routeFor(e);
    if(routes.has(path)||ids.has(e.sourceId)||people.has(person)||observances.has(obs))fail('Duplicate approval record');
    routes.add(path);ids.add(e.sourceId);people.add(person);observances.add(obs);
    if(a.schemaVersion>=2&&!legacy(e)){
      const ctx=e.calendarContext;
      if(!hex(e.masterSha256)||!strict(ctx,['tradition','country'])||!TRADITIONS.has(ctx.tradition)||!(ctx.country===null||typeof ctx.country==='string'&&/^[A-Z]{2}$/.test(ctx.country)))fail('Invalid reviewed calendar context');
      const list=groups.get(identity(e))??[];list.push(e);groups.set(identity(e),list);
    }
  }
  for(const list of groups.values()){
    const master=list.find(e=>e.locale==='pt-PT');
    if(!master||master.sha256!==master.masterSha256)fail('Missing exact Portuguese master');
    if(list.some(e=>e.masterSha256!==master.sha256||(!wiki(e)&&e.observanceId!==master.observanceId)||e.calendarContext.tradition!==master.calendarContext.tradition||e.calendarContext.country!==master.calendarContext.country))fail('Translation master or calendar context mismatch');
    if(new Set(list.map(e=>e.sha256)).size!==list.length)fail('Duplicate language body');
  }
  return a;
}
const css='.sdd-static-content{max-width:760px;margin:auto;padding:1.5rem;font:17px/1.65 var(--sans)}.sdd-static-content h1{font-size:clamp(2rem,6vw,3rem);line-height:1.16;font-family:var(--serif)}.sdd-static-content h2{font-size:1.2rem}.sdd-static-content a{color:var(--navy-700);text-decoration:underline}.sdd-static-content .action{display:inline-block;background:var(--navy-800);color:white;padding:.75rem 1rem;border-radius:.35rem;text-decoration:none}.sdd-static-content .source{overflow-wrap:anywhere}.sdd-static-content .byline{margin-top:2rem;color:var(--muted)}';
const htmlLink=(url,label)=>'<a href="'+quote(url)+'">'+quote(label)+'</a>';
function validateEditorialDepth(d,e){
  const words=[...new Intl.Segmenter(e.locale,{granularity:'word'}).segment(d.paragraphs.join(' '))].filter(x=>x.isWordLike).length;
  if(d.paragraphs.length!==5||words<220||words>300||new Set(d.sources.map(s=>new URL(s.url).hostname)).size<2)fail('Editorial quality gate failed');
  return words;
}
const wikiLabel=e=>({'pt-PT':'Wiki Litúrgica',en:'Liturgical Wiki',es:'Wiki Litúrgica',it:'Wiki Liturgica'})[e.locale];
function renderWikiIndex(e,entries,preview){
  const path='/'+dirFor(e)+'/indice',label=wikiLabel(e);
  return '<!doctype html><html lang="'+quote(e.locale)+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+quote(label)+' | Santos do Dia</title><link rel="canonical" href="'+origin+path+'"><meta name="robots" content="'+(preview?'noindex,nofollow':'index,follow')+'"><link rel="stylesheet" href="/sdd-site-chrome.css"><script src="/sdd-static-chrome.js" defer></script><style>'+css+'</style></head><body><div class="site-shell"><!--SDD_CHROME_HEADER_START--><header class="site-header"><a href="/">Santos do Dia</a></header><!--SDD_CHROME_HEADER_END--><main class="site-main" id="main-content" tabindex="-1"><article class="sdd-static-content"><h1>'+quote(label)+'</h1><ul>'+entries.map(x=>'<li>'+htmlLink(routeFor(x),x.title)+'</li>').join('')+'</ul></article></main><!--SDD_CHROME_FOOTER_START--><footer class="site-footer">Santos do Dia</footer><!--SDD_CHROME_FOOTER_END--></div></body></html>\n';
}
function render(d,e,preview,alternates,version){
  const l=spec(e.locale);
  const ctx=version===1?{tradition:'roman-catholic',country:'PT'}:e.calendarContext;
  const query=new URLSearchParams({tradition:ctx.tradition,country:ctx.country??'GLOBAL',...(version>=2?{locale:l.ui}:{})});
  const subscribe='/calendar/subscribe?'+query.toString();
  const links=alternates.map(a=>'<link rel="alternate" hreflang="'+quote(a.locale)+'" href="'+origin+routeFor(a)+'">').join('');
  const nav=alternates.length>1?'<nav aria-label="Languages">'+alternates.map(a=>'<a lang="'+quote(a.locale)+'" hreflang="'+quote(a.locale)+'" href="'+routeFor(a)+'">'+quote(a.locale)+'</a> ').join('')+'</nav>':'';
  const canonical=origin+routeFor(e);
  const summary=d.paragraphs[0].replace(/\*+/g,'');
  const description=summary.length<=158?summary:summary.slice(0,157).replace(/\s+\S*$/u,'')+'…';
  const structured=JSON.stringify({'@context':'https://schema.org','@type':'Article','@id':canonical,url:canonical,headline:d.title,description,inLanguage:e.locale,author:{'@type':'Organization',name:'Santos do Dia',url:origin},publisher:{'@type':'Organization',name:'Santos do Dia',url:origin},citation:d.sources.map(source=>source.url)}).replaceAll('&','\\u0026').replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('\u2028','\\u2028').replaceAll('\u2029','\\u2029');
  return ['<!doctype html><html lang="'+quote(e.locale)+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>'+quote(d.title)+' | Santos do Dia</title>','<link rel="canonical" href="'+origin+routeFor(e)+'">',links,preview?'<meta name="robots" content="noindex,nofollow">':'<meta name="robots" content="index,follow">',
    '<meta name="description" content="'+quote(description)+'">','<meta property="og:type" content="article">','<meta property="og:title" content="'+quote(d.title)+'">','<meta property="og:description" content="'+quote(description)+'">','<meta property="og:url" content="'+canonical+'">','<meta property="og:site_name" content="Santos do Dia">','<meta name="twitter:card" content="summary">','<link rel="icon" href="/favicon.ico">','<script type="application/ld+json">'+structured+'</script>',
    '<link rel="stylesheet" href="/sdd-site-chrome.css"><script src="/sdd-static-chrome.js" defer></script><style>'+css+'</style></head><body><div class="site-shell">','<!--SDD_CHROME_HEADER_START--><header class="site-header"><a href="/">Santos do Dia</a></header><!--SDD_CHROME_HEADER_END--><main class="site-main" id="main-content" tabindex="-1"><div class="site-monetized-grid"><div class="site-content-frame">',nav,'<article class="sdd-static-content"><h1>'+quote(d.title)+'</h1>',...d.paragraphs.map(p=>'<p>'+format(p)+'</p>'),
    (wiki(e)?'<p>'+htmlLink('/'+dirFor(e)+'/indice',wikiLabel(e))+'</p>':''),'<h2>'+quote(l.sources)+'</h2><ul class="source">',...d.sources.map(s=>'<li>'+htmlLink(s.url,s.label)+(s.note?': '+quote(s.note):'')+'</li>'),
    '</ul><p><a class="action" href="'+quote(subscribe)+'">'+quote(version===1?'Subscrever calendário católico português':l.subscribe)+'</a></p><p>'+htmlLink('/calendar',l.all)+'</p><p class="byline">'+quote(l.byline)+'</p></article></div></div></main><!--SDD_CHROME_FOOTER_START--><footer class="site-footer">Santos do Dia</footer><!--SDD_CHROME_FOOTER_END--></div></body></html>\n'].join('\n');
}
export async function compileEdition({approvalBytes,approvalDigest,purpose='production',fetchRevision}) {
  const a=readApproval(approvalBytes,approvalDigest,purpose);
  if(typeof fetchRevision!=='function')fail('No source reader');
  const files=new Map(),index=indexFor(a),docs=new Map(),counts=new Map();
  for(const e of sortEntries(a.entries)){
    const id=purpose==='production'?e.snapshotId:e.sourceId,revision=purpose==='production'?e.snapshotRevision:e.revision;
    const src=await fetchRevision(id,revision);
    if(src?.id!==id||src?.revision!==revision||!(src?.bytes instanceof Uint8Array)||sha256(src.bytes)!==e.sha256)fail('Exact Dropbox source mismatch');
    const d=parseBiography(src.bytes);docs.set(e.sourceId,d);
    if(a.schemaVersion>=2&&!legacy(e))counts.set(e.sourceId,validateEditorialDepth(d,e));
  }
  for(const e of sortEntries(a.entries)){
    const same=a.entries.filter(x=>identity(x)===identity(e)&&(wiki(e)||x.observanceId===e.observanceId));
    if(same.some(legacy)&&same.length!==1)fail('Legacy biography requires independent editorial review before translations');
    if(a.schemaVersion>=2&&!legacy(e)){
      const master=same.find(x=>x.locale==='pt-PT'),ratio=counts.get(e.sourceId)/counts.get(master.sourceId);
      if(ratio<0.8||ratio>1.2)fail('Translation length differs from reviewed master');
      // Identical actual prose with a different source list is not a translation.
      if(new Set(same.map(x=>docs.get(x.sourceId).paragraphs.join(' '))).size!==same.length)fail('Untranslated biography');
      const urls=d=>[...new Set(d.sources.map(x=>x.url))].sort().join('\n');
      if(urls(docs.get(e.sourceId))!==urls(docs.get(master.sourceId)))fail('Translation source evidence differs from master');
    }
    files.set(keyFor(e,e.slug+'.html',a.schemaVersion),render(docs.get(e.sourceId),e,purpose!=='production',sortEntries(same),legacy(e)?1:a.schemaVersion));
  }
  for(const e of new Map(index.map(e=>[dirFor(e),e])).values()){
    const rows=index.filter(x=>dirFor(x)===dirFor(e));
    files.set(keyFor(e,'indice.json',a.schemaVersion),JSON.stringify(rows)+'\n');
    if(wiki(e))files.set(keyFor(e,'indice.html',a.schemaVersion),renderWikiIndex(e,sortEntries(a.entries.filter(x=>dirFor(x)===dirFor(e))).map(x=>({...x,title:docs.get(x.sourceId).title})),purpose!=='production'));
    if(purpose==='production')files.set(keyFor(e,'sitemap.xml',a.schemaVersion),'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+(wiki(e)?'<url><loc>'+origin+'/'+dirFor(e)+'/indice</loc></url>':'')+rows.map(e=>'<url><loc>'+origin+routeFor(e)+'</loc></url>').join('')+'</urlset>\n');
  }
  return {schemaVersion:a.schemaVersion,purpose,edition:a.edition,approvalDigest,index,files};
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
const allowedDirs=Object.values(LOCALES).flatMap(l=>[l.route,l.ui+'/wiki']);
function assetKey(key,version){
  const rel=version===1?'pt/santo/'+key:key;
  const i=rel.lastIndexOf('/'),dir=rel.slice(0,i),name=rel.slice(i+1);
  if(!allowedDirs.includes(dir)||!(/^[a-z0-9-]+\.(?:html|json|xml)$/.test(name)))fail('Unexpected editorial file');
  return {dir,name};
}
async function assertAbsent(target){try{await lstat(target);fail('Editorial route collision or stale build')}catch(e){if(e.code!=='ENOENT')throw e}}
export async function installEdition(assetsRoot,edition){
  const root=resolve(assetsRoot);await ordinaryDir(root);
  const version=edition.schemaVersion??1,groups=new Map();
  for(const [key,body] of edition.files){
    const {dir,name}=assetKey(key,version);const group=groups.get(dir)??[];group.push({key,name,body});groups.set(dir,group);
  }
  for(const dir of allowedDirs)await assertAbsent(join(root,dir));
  const temp=await mkdtemp(join(root,'.edition-')),installed=[];
  try{
    for(const [dir,rows] of groups){
      const from=join(temp,dir);await mkdir(from,{recursive:true});
      for(const row of rows)await writeFile(join(from,row.name),row.body,{flag:'wx'});
    }
    for(const dir of groups.keys()){
      const [parent]=dir.split('/');const p=join(root,parent);await mkdir(p,{recursive:true});await ordinaryDir(p);
      const target=join(root,dir);await assertAbsent(target);await rename(join(temp,dir),target);installed.push(target);
    }
  }catch(e){for(const p of installed)await rm(p,{recursive:true,force:true});throw e}
  finally{await rm(temp,{recursive:true,force:true});}
  return Object.fromEntries([...edition.files].map(([n,b])=>[n,sha256(b)]));
}
export async function verifyEditionAssets(assetsRoot,expected,version=1){
  const root=resolve(assetsRoot),groups=new Map();
  for(const [key,digest] of Object.entries(expected)){
    const {dir,name}=assetKey(key,version);if(!hex(digest))fail('Invalid editorial asset hash');
    const group=groups.get(dir)??new Map();group.set(name,digest);groups.set(dir,group);
  }
  for(const dir of allowedDirs){
    const path=join(root,dir),group=groups.get(dir);
    if(!group){await assertAbsent(path);continue;}
    const [parent]=dir.split('/');await ordinaryDir(join(root,parent));await ordinaryDir(path);
    const names=await readdir(path);
    if(names.length!==group.size||names.some(n=>!group.has(n)))fail('Unexpected or missing editorial asset');
    for(const n of names){const p=join(path,n),s=await lstat(p);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||sha256(await readFile(p))!==group.get(n))fail('Editorial asset integrity failed');}
  }
}
