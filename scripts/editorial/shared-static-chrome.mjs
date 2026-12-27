import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const locales={'pt-PT':'pt',en:'en',es:'es',it:'it'};
function part(html,name){const start=`<!--SDD_CHROME_${name}_START-->`,end=`<!--SDD_CHROME_${name}_END-->`;const a=html.indexOf(start),b=html.indexOf(end);if(a<0||b<a||html.indexOf(start,a+start.length)>=0||html.indexOf(end,b+end.length)>=0)throw new Error('Missing or ambiguous static chrome '+name);return html.slice(a,b+end.length)}
export async function applySharedStaticChrome(edition,root=process.cwd()){
 const shell=new Map();
 for(const [name,value] of edition.files){
  if(!name.endsWith('.html'))continue;
  const html=String(value),lang=html.match(/<html lang="([a-zA-Z-]+)">/)?.[1],locale=locales[lang];
  if(!locale)throw new Error('Unsupported approved biography language');
  if(!shell.has(locale)){const source=await readFile(resolve(root,'.next/server/app',locale,'faq.body'),'utf8');if(!source.includes(`<html lang="${locale}">`)||!source.includes('class="site-header"')||!source.includes('class="site-footer"'))throw new Error('Invalid shared static shell');shell.set(locale,{header:part(source,'HEADER'),footer:part(source,'FOOTER')})}
  const frame=shell.get(locale);
  edition.files.set(name,html.replace(part(html,'HEADER'),()=>frame.header).replace(part(html,'FOOTER'),()=>frame.footer));
 }
 return edition;
}
