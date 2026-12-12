import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { parseSnlIcs, extractSnlObservances, snlSourceRecordHash } from '../calendar/normalize-portugal-snl-agenda.mjs';
import options from '../../data/portugal-proper-options-2026.json' with { type: 'json' };
import collisions from '../../data/portugal-weekday-collisions-2026.json' with { type: 'json' };

const [reviewPath, annualPath, agendaPath, outputPath] = process.argv.slice(2);
if (!outputPath) throw new Error('Expected review.json annual.json agenda.ics output.json');
const read = file => fs.readFileSync(file, 'utf8');
const digest = value => createHash('sha256').update(value).digest('hex');
const review = JSON.parse(read(reviewPath));
const annual = JSON.parse(read(annualPath));
const agenda = read(agendaPath);
if (review.schema !== 'portugal-2026-editorial-review' || review.productionWriteAllowed !== false ||
    review.stagingReady !== false || review.reviewStatus !== 'pending' || review.occurrences.some(row => row.publicationAllowed !== false) ||
    review.year !== 2026 || review.jurisdiction !== 'pt' || annual.build !== 'roman-catholic-product-baseline-v1' ||
    annual.year !== review.year || annual.targetJurisdiction !== review.jurisdiction) throw new Error('Unexpected review context.');
const rules = new Map([...options,...collisions].map(rule => [rule.dateISO, rule]));
const sourceEvents = Map.groupBy(parseSnlIcs(agenda), e => e.dateISO);
const existing = Map.groupBy(review.occurrences, row => row.dateISO);
const additions = [], unresolved = [];
if (existing.size !== 365 || annual.daily.length !== 365 || new Set(annual.daily.map(day => day.dateISO)).size !== 365 ||
    annual.daily.some(day => !existing.has(day.dateISO))) throw new Error('Review and projection cover different days.');
for (const day of annual.daily) {
  const date = day.dateISO;
  const rows = existing.get(date) ?? [];
  const ids = new Set(rows.map(row => row.canonicalEventId));
  for (const alternative of day.alternatives) {
    if (!ids.has(alternative.canonicalEventId)) unresolved.push({ date, id: alternative.canonicalEventId, role: alternative.precedenceAction });
  }
  const id = day.primary?.canonicalEventId;
  if (!id || ids.has(id)) continue;
  const rule = rules.get(date);
  const pt = day.labels.pt;
  const matched = sourceEvents.get(date)?.filter(e => e.uid === pt?.sourceUid) ?? [];
  const event = matched[0];
  const hashes = matched.length === 1 ? extractSnlObservances(event.summary,event.description).map(o => snlSourceRecordHash(event,o)) : [];
  const ruleChoices = rule?.choices ?? (rule ? [{canonicalEventId:rule.sourceEventId,sourceOccurrenceId:rule.sourceOccurrenceId,sourceRecordHash:rule.sourceRecordHash}] : []);
  const supported = rule?.primaryId === id && day.primary.grade === 'weekday' && pt?.source === 'portugal-national-liturgy-secretariat' &&
    day.decisionId === (rule.choices ? 'pt-options-' : 'pt-weekday-') + date &&
    matched.length === 1 && event.summary === pt.label && rule.sourceIds.length === day.precedenceSourceIds?.length &&
    rule.sourceIds.every(s => day.precedenceSourceIds.includes(s)) && rows.length > 0 &&
    rows.length === ruleChoices.length && rows.length === day.alternatives.length && rows.length === hashes.length &&
    rows.every(row => row.publicationAllowed === false && row.rank === 'optional-memorial' && row.sourceUid === event.uid &&
      hashes.includes(row.source.sourceRecordHash) && pt.sourceRecordHashes.includes(row.source.sourceRecordHash) &&
      ruleChoices.some(choice => choice.canonicalEventId === row.canonicalEventId && choice.sourceRecordHash === row.source.sourceRecordHash &&
        choice.sourceOccurrenceId === row.sourceOccurrenceId) &&
      day.alternatives.some(alt => alt.canonicalEventId === row.canonicalEventId && alt.precedenceAction === 'offer-as-option')) &&
    ['en','fr','it'].every(lang => day.labels[lang]?.sourceEventId === day.primary.id) &&
    ['pt','en','fr','it','es'].every(lang => day.labels[lang]?.label && day.labels[lang]?.source);
  if (!supported) { unresolved.push({ date, id, role:'primary', reason:'unverified-weekday-binding' }); continue; }
  additions.push({ dateISO:date, canonicalEventId:id, category:day.primary.category, rank:'weekday',
    sourceOccurrenceId:'santosdia-rule-pt-' + date + '-' + id, sourceUid:null, labels:day.labels,
    decisionId:day.decisionId, source:{type:'derived-rule',precedenceSourceIds:rule.sourceIds,agendaUid:event.uid,agendaRecordHashes:hashes},
    reviewStatus:'pending', publicationAllowed:false });
}
fs.writeFileSync(outputPath, JSON.stringify({year:2026,jurisdiction:'pt',productionWriteAllowed:false,
  baseDigest:digest(JSON.stringify(review)),annualDigest:digest(JSON.stringify(annual)),agendaDigest:digest(agenda),
  additions,unresolved},null,2)+'\n');
console.log(JSON.stringify({added:additions.length,unresolved:unresolved.length}));
