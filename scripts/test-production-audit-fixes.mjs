import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sdd-public-audit-'));
function compile(file,name,replacements=[]){
 const source=fs.readFileSync(file,'utf8');
 let output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [from,to] of replacements) output=output.replaceAll(from,to);
 fs.writeFileSync(path.join(temp,name),output);
}
try{
 compile('lib/calendar-region-options.ts','regions.mjs');
 compile('lib/adsense.ts','adsense.mjs');
 compile('lib/i18n.ts','i18n.mjs');
 compile('lib/knowledge/calendar-engine.ts','calendar-engine.mjs');
 const policy=fs.readFileSync('data/calendar-engine-policy.json','utf8');
 compile('lib/religious-holidays.ts','holidays.mjs',[
  ["import enginePolicyJson from '../data/calendar-engine-policy.json';",`const enginePolicyJson = ${policy};`],
  ["'./i18n'","'./i18n.mjs'"],["'./knowledge/calendar-engine'","'./calendar-engine.mjs'"]
 ]);
 const load=name=>import(pathToFileURL(path.join(temp,name)).href);
 const {calendarRegionOptions}=await load('regions.mjs');
 const pt=calendarRegionOptions('pt');
 assert.equal(pt.length,249);
 for(const code of ['AM','PL','CZ'])assert.equal(pt.find(x=>x.countryCode===code).name,new Intl.DisplayNames(['pt-PT'],{type:'region'}).of(code));
 assert.deepEqual(pt.map(x=>x.countryCode).sort(),calendarRegionOptions('es').map(x=>x.countryCode).sort());
 const {usesSharedAdFrame}=await load('adsense.mjs');
 assert.equal(usesSharedAdFrame('/calendar/api'),false);
 assert.equal(usesSharedAdFrame('/calendar/api/example?x=1'),false);
 assert.equal(usesSharedAdFrame('/calendar/subscribe'),true);
 const {localizePublicHoliday,calculatedChurchDates}=await load('holidays.mjs');
 const regional={date:'2026-12-26',countryCode:'PT',name:"St. Stephen's Day",localName:'Primeira Oitava',fixed:false,global:false,counties:['PT-30'],types:['Public']};
 const regionalResult=localizePublicHoliday(regional,'es');
 assert.equal(regionalResult.scope,'regional');
 assert.equal(regionalResult.name,'Primeira Oitava');
 assert.deepEqual(regionalResult.regionCodes,['PT-30']);
 assert.equal(regionalResult.kind,'unspecified');
 const christmas={date:'2026-12-25',countryCode:'PT',name:'Christmas Day',localName:'Natal',fixed:false,global:true,counties:null,types:['Public']};
 for(const locale of ['pt','en','es','it']){
  const result=localizePublicHoliday(christmas,locale);
  assert.equal(result.scope,'national');
  assert.equal(result.kind,'unspecified'); // false is not reliable in upstream response
  assert.deepEqual(result.regionCodes,[]);
 }
 assert.equal(localizePublicHoliday({...christmas,global:undefined},'pt').scope,'unspecified');
 assert.equal(localizePublicHoliday({...christmas,global:true,counties:['PT-30']},'pt').scope,'regional');
 assert.equal(localizePublicHoliday({...christmas,types:['Observance']},'pt'),undefined);
 assert.equal(localizePublicHoliday({...christmas,types:undefined},'pt'),undefined);
 assert.equal(localizePublicHoliday({...christmas,fixed:true},'pt').kind,'fixed');
 assert.equal(localizePublicHoliday({...christmas,name:'Boxing Day',localName:'Boxing Day',date:'2026-12-26'},'en').name,'Boxing Day');
 assert.equal(calculatedChurchDates(2026,'pt','roman-catholic').find(x=>x.id.includes('christmas-')).kind,'fixed');
 assert.equal(calculatedChurchDates(2026,'pt','roman-catholic').find(x=>x.id.includes('goodFriday-')).kind,'movable');
 const chrome=fs.readFileSync('app/components/SiteChrome.tsx','utf8');
 const model=fs.readFileSync('lib/site-navigation.ts','utf8');
 assert.match(model,/href:'\/calendar\/api',label:'API'/);
 assert.match(chrome,/model\.footer\.map\(plainLink\)/);
 const home=fs.readFileSync('app/components/HomeExperience.tsx','utf8');
 assert.match(home,/showRomanContent = church === "roman-catholic" \|\| church === "all"/);
 assert.match(home,/showRomanContent \? <ProgressiveVaticanLive/);
 assert.match(home,/showRomanContent && editorialProfiles.length/);
 console.log('Production audit regressions passed: PT-PT territory labels, legal holiday scope and unknown date kind, API navigation and ad exclusion, Roman-only homepage content.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
