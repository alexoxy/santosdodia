#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = process.cwd();
const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-roman-precedence-'));
const assert = (condition, message) => { if (!condition) throw new Error(message); };

try {
  const sourcePath = path.join(root, 'lib/knowledge/roman-precedence.ts');
  const source = fs.readFileSync(sourcePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: sourcePath,
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, isolatedModules: true },
    reportDiagnostics: true
  });
  assert(!(compiled.diagnostics ?? []).some(item => item.category === ts.DiagnosticCategory.Error), 'Roman precedence core transpilation returned errors.');
  fs.writeFileSync(path.join(temporaryDirectory, 'package.json'), '{"type":"module"}\n', 'utf8');
  fs.writeFileSync(path.join(temporaryDirectory, 'roman-precedence.js'), compiled.outputText, 'utf8');
  const precedence = await import(`${pathToFileURL(path.join(temporaryDirectory, 'roman-precedence.js')).href}?v=${Date.now()}`);

  assert(precedence.ROMAN_PRECEDENCE_TABLE.length === 13, 'Roman precedence table must contain exactly 13 normative levels.');
  assert(precedence.ROMAN_PRECEDENCE_TABLE.map(entry => entry.level).join(',') === '1,2,3,4,5,6,7,8,9,10,11,12,13', 'Roman precedence levels must remain ordered 1 through 13.');
  assert(precedence.romanPrecedenceLevelForClass('paschal-triduum') === 1, 'Paschal Triduum must remain level 1.');
  assert(precedence.romanPrecedenceLevelForClass('ordinary-weekday') === 13, 'Ordinary weekday must remain level 13.');

  const lentSundayVsJoseph = precedence.resolveRomanPrecedence([
    { id: 'lent-sunday', precedenceClass: 'principal-temporale', isSolemnity: false },
    { id: 'saint-joseph', precedenceClass: 'general-calendar-solemnity', isSolemnity: true }
  ]);
  assert(lentSundayVsJoseph.status === 'resolved' && lentSundayVsJoseph.winnerId === 'lent-sunday', 'A Sunday of Lent must outrank a General Calendar solemnity.');
  assert(lentSundayVsJoseph.decisions.find(item => item.id === 'saint-joseph')?.action === 'transfer-required', 'An impeded solemnity must be marked for transfer rather than silently omitted.');

  const ordinarySundayVsProperFeast = precedence.resolveRomanPrecedence([
    { id: 'ordinary-sunday', precedenceClass: 'christmas-or-ordinary-sunday', isSolemnity: false },
    { id: 'proper-feast', precedenceClass: 'proper-feast', isSolemnity: false }
  ]);
  assert(ordinarySundayVsProperFeast.winnerId === 'ordinary-sunday', 'An Ordinary Time Sunday must outrank a proper feast at level 8.');
  assert(ordinarySundayVsProperFeast.decisions.find(item => item.id === 'proper-feast')?.action === 'omit', 'A lower non-solemnity celebration must be omitted for that year.');

  const privilegedWeekdayVsMemorial = precedence.resolveRomanPrecedence([
    { id: 'lent-weekday', precedenceClass: 'privileged-weekday', isSolemnity: false },
    { id: 'general-memorial', precedenceClass: 'general-obligatory-memorial', isSolemnity: false }
  ]);
  assert(privilegedWeekdayVsMemorial.winnerId === 'lent-weekday', 'A privileged Lenten weekday must outrank an obligatory memorial.');
  assert(privilegedWeekdayVsMemorial.decisions.find(item => item.id === 'general-memorial')?.action === 'offer-as-commemoration', 'A memorial on a privileged weekday must remain available as the limited commemoration permitted by GIRM 355(a).');

  const memorialVsWeekday = precedence.resolveRomanPrecedence([
    { id: 'obligatory-memorial', precedenceClass: 'general-obligatory-memorial', isSolemnity: false },
    { id: 'ordinary-weekday', precedenceClass: 'ordinary-weekday', isSolemnity: false }
  ]);
  assert(memorialVsWeekday.winnerId === 'obligatory-memorial', 'An obligatory memorial must outrank an ordinary weekday.');

  const equalFeasts = precedence.resolveRomanPrecedence([
    { id: 'feast-a', precedenceClass: 'general-marian-or-saint-feast', isSolemnity: false },
    { id: 'feast-b', precedenceClass: 'general-marian-or-saint-feast', isSolemnity: false }
  ]);
  assert(equalFeasts.status === 'tie-requires-policy' && equalFeasts.winnerId === null, 'Equal highest precedence must fail closed rather than invent a winner.');
  assert(equalFeasts.decisions.filter(item => item.action === 'unresolved-tie').length === 2, 'All equal top candidates must remain explicitly unresolved.');

  const optionalMemorials = precedence.resolveRomanPrecedence([
    { id: 'optional-a', precedenceClass: 'optional-memorial', isSolemnity: false },
    { id: 'optional-b', precedenceClass: 'optional-memorial', isSolemnity: false },
    { id: 'weekday', precedenceClass: 'ordinary-weekday', isSolemnity: false }
  ]);
  assert(optionalMemorials.status === 'optional-choice' && optionalMemorials.winnerId === null, 'Multiple optional memorials must remain an explicit choice without an invented winner.');
  assert(optionalMemorials.defaultId === 'weekday', 'The ordinary weekday must remain the explicit default when optional memorials are available.');
  assert(optionalMemorials.decisions.find(item => item.id === 'weekday')?.action === 'retain-as-default', 'An optional memorial must not silently suppress the ferial default.');
  assert(optionalMemorials.decisions.filter(item => item.action === 'offer-as-option').length === 2, 'Every equal optional memorial must remain available as a distinct option.');

  const singleOptionalMemorial = precedence.resolveRomanPrecedence([
    { id: 'single-optional', precedenceClass: 'optional-memorial', isSolemnity: false },
    { id: 'weekday', precedenceClass: 'ordinary-weekday', isSolemnity: false }
  ]);
  assert(singleOptionalMemorial.status === 'optional-choice' && singleOptionalMemorial.winnerId === null, 'One optional memorial must remain a choice rather than becoming an automatic winner.');
  assert(singleOptionalMemorial.defaultId === 'weekday', 'A single optional memorial must preserve the ordinary weekday as the default.');

  let duplicateRejected = false;
  try {
    precedence.resolveRomanPrecedence([
      { id: 'same', precedenceClass: 'ordinary-weekday', isSolemnity: false },
      { id: 'same', precedenceClass: 'optional-memorial', isSolemnity: false }
    ]);
  } catch { duplicateRejected = true; }
  assert(duplicateRejected, 'Duplicate precedence candidate IDs must fail closed.');

  let fakeSolemnityRejected = false;
  try {
    precedence.resolveRomanPrecedence([
      { id: 'fake-solemnity', precedenceClass: 'optional-memorial', isSolemnity: true }
    ]);
  } catch { fakeSolemnityRejected = true; }
  assert(fakeSolemnityRejected, 'Lower-rank celebrations must not be allowed to masquerade as solemnities.');

  assert(JSON.stringify(lentSundayVsJoseph.transferRule.destinationMustBeFreeOfLevels) === JSON.stringify([1,2,3,4,5,6,7,8]), 'Transferred solemnities must target a day free from precedence levels 1-8.');
  assert(lentSundayVsJoseph.transferRule.targetDateResolvedByThisFunction === false, 'Collision resolution must not silently invent a transfer date before the annual calendar is available.');
  assert(lentSundayVsJoseph.sourceIds.includes('snl-portugal-precedence-table'), 'Precedence decisions must retain their normative source id.');
  assert(lentSundayVsJoseph.sourceIds.includes('holy-see-girm-choice-of-mass-355'), 'Ferial and memorial dispositions must retain the GIRM 355 source id.');

  const readingSource = fs.readFileSync(path.join(root, 'lib/knowledge/roman-reading-policy.ts'), 'utf8');
  const readingCompiled = ts.transpileModule(readingSource, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
  fs.writeFileSync(path.join(temporaryDirectory, 'roman-reading-policy.js'), readingCompiled.outputText, 'utf8');
  const reading = await import(`${pathToFileURL(path.join(temporaryDirectory, 'roman-reading-policy.js')).href}?v=${Date.now()}`);
  const ctx = (date, overrides = {}) => ({date, sundayCycle: 'B', weekdayCycle: 'I', weekdayCycleAppliesToDate: true, principalDay: null, ...overrides});
  const select = (date, candidates, evidence = {}, overrides = {}, service) => reading.resolveRomanReadingPlan(ctx(date, overrides), precedence.resolveRomanPrecedence(candidates), evidence, service);
  const ferial = {id:'ferial',precedenceClass:'ordinary-weekday',isSolemnity:false};
  const sunday = {id:'sunday',precedenceClass:'christmas-or-ordinary-sunday',isSolemnity:false};
  const memorial = {id:'saint',precedenceClass:'general-obligatory-memorial',isSolemnity:false};
  const feast = {id:'paul',precedenceClass:'general-marian-or-saint-feast',isSolemnity:false};
  assert(select('2027-01-25',[ferial,feast],{paul:'strictly-proper'}).primary?.kind === 'occurrence-proper', 'Conversion of Paul must select proper occurrence readings.');
  assert(select('2027-01-25',[ferial,feast]).status === 'withhold-unresolved', 'Do not invent a proper set where the source has not resolved it.');
  assert(select('2027-01-26',[ferial,memorial],{saint:'no-strictly-proper'}).primary?.kind === 'temporale-ferial', 'Ordinary memorial without strictly proper readings retains ferial readings.');
  assert(select('2027-01-26',[ferial,memorial],{saint:'strictly-proper'}).primary?.kind === 'occurrence-proper', 'Strictly proper memorial readings take precedence when verified.');
  assert(select('2027-01-26',[ferial,memorial]).status === 'withhold-unresolved', 'Unknown memorial policy must not be guessed.');
  assert(select('2027-02-07',[sunday,{id:'chagas',precedenceClass:'proper-feast',isSolemnity:false}],{}, {weekdayCycleAppliesToDate:false}).primary?.cycle === 'B', 'Portugal proper feast does not replace Ordinary Time Sunday lectionary.');
  assert(select('2027-02-11',[{id:'lent',precedenceClass:'privileged-weekday',isSolemnity:false},{id:'lourdes',precedenceClass:'optional-memorial',isSolemnity:false}],{lourdes:'strictly-proper'},{weekdayCycleAppliesToDate:false}).primary?.cycle === 'annual', 'Lent weekday uses annual seasonal readings; optional commemoration does not change it.');
  const optionalPlan = select('2027-01-27',[ferial,{id:'optional',precedenceClass:'optional-memorial',isSolemnity:false}],{optional:'strictly-proper'});
  assert(optionalPlan.primary?.occurrenceId === 'ferial' && optionalPlan.optional[0]?.kind === 'occurrence-proper', 'Optional memorial must remain an alternative.');
  assert(select('2027-03-27',[{id:'holy-saturday',precedenceClass:'paschal-triduum',isSolemnity:false}],{}, {principalDay:'holy-saturday',weekdayCycleAppliesToDate:false}, 'principal').status === 'no-mass', 'No Mass on Holy Saturday before the Easter Vigil.');
  assert(select('2027-03-27',[{id:'holy-saturday',precedenceClass:'paschal-triduum',isSolemnity:false}],{}, {principalDay:'holy-saturday',weekdayCycleAppliesToDate:false}, 'easter-vigil').primary?.kind === 'service-proper', 'Easter Vigil must have its distinct proper readings.');
  assert(select('2027-03-25',[{id:'holy-thursday',precedenceClass:'paschal-triduum',isSolemnity:false},{id:'annunciation',precedenceClass:'general-calendar-solemnity',isSolemnity:true}],{}, {principalDay:'holy-thursday',weekdayCycleAppliesToDate:false}).transfersPending.includes('annunciation'), 'Annunciation collision must remain a pending annual transfer, not overwrite Holy Thursday.');
  const facts = {dateISO:'2027-01-25',canonicalOccurrenceId:'paul',jurisdictionId:'PT',service:'principal',colour:'white',readingRefs:['Acts.22.3-16|Acts.9.1-22','Ps.116.1-2','Mark.16.15-18'],disposition:'celebrate'};
  assert(reading.compareRomanProjection(facts,facts).length === 0, 'Exact independently normalized facts should reconcile.');
  assert(reading.compareRomanProjection({...facts,colour:'red',readingRefs:['Mark.16.15-18']},facts).join(',') === 'colour,readingRefs', 'Color and readings mismatch must both block publication.');
  assert(reading.compareRomanProjection({...facts,dateISO:'2027-01-26'},facts).includes('dateISO'), 'Date mismatch must block publication.');
  assert(reading.compareRomanProjection({...facts,readingRefs:[]},{...facts,readingRefs:[]}).includes('readingRefs'), 'Missing lectionary evidence must not pass merely because both sides are empty.');

  for (const [field, value] of [['canonicalOccurrenceId',''], ['jurisdictionId',' '], ['service',''], ['colour',null], ['disposition',''], ['dateISO',''], ['readingRefs',['Acts.22.3-16| ']]]) {
    const incomplete = {...facts, [field]:value};
    assert(reading.compareRomanProjection(incomplete,incomplete).includes(field), 'Matching missing evidence must withhold ' + field);
  }
  const noMass = {...facts, dateISO:'2027-03-27', canonicalOccurrenceId:'holy-saturday', disposition:'no-mass', colour:null, readingRefs:[]};
  assert(reading.compareRomanProjection(noMass,noMass).length === 0, 'An explicit no-Mass service can have no colour and no readings.');
  const stephenPT = {...facts, dateISO:'2026-12-26', canonicalOccurrenceId:'stephen', colour:'red',
    readingRefs:['Acts.6.8-10;7.54-59','Ps.30.3cd-4.6.8ab.16b-17','Matt.10.17-22']};
  const stephenFR = {...stephenPT, jurisdictionId:'FR',
    readingRefs:['Acts.6.8-10;7.54-60','Ps.30.3bc.4b.6.8a.9b.17.20cd','Matt.10.17-22']};
  assert(reading.compareRomanProjection(stephenPT,stephenFR).join(',') === 'jurisdictionId,readingRefs', 'Matching Gospel cannot establish equality across national lectionaries.');

  console.log('Roman precedence core passed: 13 levels, ferial default/option/commemoration dispositions, celebrate/transfer/omit semantics and fail-closed ties.');
} finally {
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
}
