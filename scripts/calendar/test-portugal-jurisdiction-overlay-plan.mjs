#!/usr/bin/env node

import assert from 'node:assert/strict';
import { buildPortugalJurisdictionOverlayPlan } from './build-portugal-jurisdiction-overlay-plan.mjs';

function normalizedEvent(id, dateISO, label, ordinal = 0, group = null) {
  return {
    id,
    dateISO,
    names: { pt: { value: label } },
    sourceFacts: {
      sourceDayKey: `${dateISO}|uid`,
      sourceOrdinal: ordinal,
      alternativeGroupId: group,
      groupedAlternative: Boolean(group),
    },
  };
}
function candidate(id, dateISO, rank = 'memorial') {
  return {
    canonicalEventId: `rc:${id}`,
    generalRomanId: id,
    generalRomanDateISO: dateISO,
    generalRomanRank: rank,
    lexicalScore: .92,
    score: .96,
    sameDate: true,
    dateDistanceDays: 0,
    ranksAgree: true,
  };
}

const normalized = {
  run: { publicationAllowed: false, promotionAllowed: false },
  coverage: { sourceDayCount: 5, civilDays: 5, eventCount: 6 },
  events: [
    normalizedEvent('structural', '2026-01-02', 'Sexta-feira do Tempo do Natal'),
    normalizedEvent('same', '2026-06-29', 'Santos Pedro e Paulo'),
    normalizedEvent('precedence', '2026-01-06', 'Terça-feira depois da Epifania'),
    normalizedEvent('ambiguous', '2026-07-01', 'S. Exemplo'),
    normalizedEvent('proper-a', '2026-10-16', 'S. Um', 0, 'g1'),
    normalizedEvent('proper-b', '2026-10-16', 'S. Dois', 1, 'g1'),
  ],
};
const reconciliation = {
  mode: 'proposal-only',
  productionWriteAllowed: false,
  automaticLinkAllowed: false,
  items: [
    { sourceOccurrenceId:'structural', sourceCanonicalEventId:'source:structural', sourceUid:'uid1', dateISO:'2026-01-02', sourceLabel:'Sexta-feira do Tempo do Natal', sourceRank:null, disposition:'structural-review', reason:'single-general-roman-event-on-date-without-semantic-proof', candidate:candidate('ChristmasWeekday','2026-01-02','weekday'), alternatives:[] },
    { sourceOccurrenceId:'same', sourceCanonicalEventId:'source:same', sourceUid:'uid2', dateISO:'2026-06-29', sourceLabel:'Santos Pedro e Paulo', sourceRank:'solemnity', disposition:'canonical-link-proposal', reason:'same-date-lexical-and-structural-match', candidate:candidate('StsPeterPaulAp','2026-06-29','solemnity'), alternatives:[] },
    { sourceOccurrenceId:'precedence', sourceCanonicalEventId:'source:precedence', sourceUid:'uid5', dateISO:'2026-01-06', sourceLabel:'Terça-feira depois da Epifania', sourceRank:null, disposition:'precedence-delta-review', reason:'general-high-precedence-event-is-absent-from-portugal-date', candidate:candidate('Epiphany','2026-01-06','solemnity'), alternatives:[] },
    { sourceOccurrenceId:'ambiguous', sourceCanonicalEventId:'source:ambiguous', sourceUid:'uid3', dateISO:'2026-07-01', sourceLabel:'S. Exemplo', sourceRank:'optional-memorial', disposition:'ambiguous-review', reason:'same-date-match-below-safe-threshold', candidate:candidate('Example','2026-07-01'), alternatives:[candidate('Example','2026-07-01')] },
    { sourceOccurrenceId:'proper-a', sourceCanonicalEventId:'source:proper-a', sourceUid:'uid4', dateISO:'2026-10-16', sourceLabel:'S. Um', sourceRank:'optional-memorial', disposition:'portugal-proper-or-unmatched', reason:'no-safe-general-roman-candidate', candidate:null, alternatives:[] },
    { sourceOccurrenceId:'proper-b', sourceCanonicalEventId:'source:proper-b', sourceUid:'uid4', dateISO:'2026-10-16', sourceLabel:'S. Dois', sourceRank:'optional-memorial', disposition:'portugal-proper-or-unmatched', reason:'no-safe-general-roman-candidate', candidate:null, alternatives:[] },
  ],
};

const result = buildPortugalJurisdictionOverlayPlan({ normalized, reconciliation });
assert.equal(result.mode, 'jurisdiction-delta-overlay-plan');
assert.equal(result.baseCalendar, 'roman-catholic-general');
assert.equal(result.productionWriteAllowed, false);
assert.equal(result.overlayPublicationAllowed, false);
assert.equal(result.summary.inputOccurrences, 6);
assert.equal(result.summary.inheritGeneralNoPtRow, 2);
assert.equal(result.summary.optionalProvenanceBindingReview, 1);
assert.equal(result.summary.blockingDeltaReview, 4);
assert.equal(result.summary.humanReviewReductionPercent, 33.3);
assert.equal(result.inheritGeneral.find((item)=>item.sourceOccurrenceId==='structural').humanReviewRequired, false);
assert.equal(result.inheritGeneral.find((item)=>item.sourceOccurrenceId==='same').blocksPortugalPublication, false);
assert.equal(result.provenanceBindingCandidates[0].blocksPortugalPublication, false);
assert.ok(result.blockingDeltaReview.every((item)=>item.blocksPortugalPublication===true && item.humanReviewRequired===true));
assert.equal(result.blockingDeltaReview.find((item)=>item.sourceOccurrenceId==='precedence').disposition, 'precedence-delta-review');
assert.match(result.blockingDeltaReview.find((item)=>item.sourceOccurrenceId==='precedence').reason, /precedence|omission/u);
assert.equal(result.blockingDeltaReview.filter((item)=>item.alternativeGroupId==='g1').length, 2);
assert.ok([...result.inheritGeneral, ...result.provenanceBindingCandidates, ...result.blockingDeltaReview].every((item)=>item.productionWriteAllowed===false));

const unsafe = structuredClone(normalized);
unsafe.run.promotionAllowed = true;
assert.throws(() => buildPortugalJurisdictionOverlayPlan({ normalized: unsafe, reconciliation }), /withheld/u);
console.log('Portugal jurisdiction overlay planning and precedence-delta tests passed.');

const reviewedSource = {
  id: 'snl-pt-2026-01-10-e63eaa901525edd1fec58393',
  dateISO: '2026-01-10',
  sourceRecordHash: 'e8bbdffdb2ed001af38de7792a57e4eedd331cf64e4abc8e158c1edff1d620ed',
  sourceId: 'portugal-national-liturgy-secretariat',
  churchId: 'roman-catholic',
  jurisdictionId: 'PT',
  sourceFacts: { primaryObservance: { rank: 'optional-memorial' } },
};
function reviewWith(sourceChanges, itemChanges = {}) {
  const source = { ...reviewedSource, ...sourceChanges };
  const item = { ...reconciliation.items.at(-1), sourceOccurrenceId: source.id,
    dateISO: reviewedSource.dateISO, sourceRank: 'optional-memorial', ...itemChanges };
  return buildPortugalJurisdictionOverlayPlan({
    normalized: { ...normalized, events: [source] },
    reconciliation: { ...reconciliation, items: [item] },
  }).blockingDeltaReview[0];
}
const reviewed = reviewWith({});
assert.equal(reviewed.directoryEvidence.directoryEntry, 11);
assert.equal(reviewed.blocksPortugalPublication, true);
assert.equal(reviewed.candidate, null);
for (const patch of [{ sourceRecordHash: 'changed' }, { jurisdictionId: 'BR' },
  { churchId: 'different' }, { sourceId: 'other' }, { dateISO: '2027-01-10' },
  { sourceFacts: {} }]) assert.equal(reviewWith(patch).directoryEvidence, undefined);
assert.equal(reviewWith({}, { sourceRank: 'memorial' }).directoryEvidence, undefined);

const bishops = {
  id: 'snl-pt-2026-12-05-8f48ceca3194e29bef8f7248',
  dateISO: '2026-12-05',
  sourceRecordHash: 'd6d8e9b6530b5e1d4341041e513253b780338c56097df5a30c4d313874ee7fd9',
  sourceFacts: { primaryObservance: { rank: 'memorial' } },
};
const national = { dateISO: bishops.dateISO, sourceRank: 'memorial' };
const joint = reviewWith(bishops, national);
assert.equal(joint.directoryEvidence.directoryEntry, 207);
assert.deepEqual(joint.directoryEvidence.subjectEvidence.members.map(member => member.wikidataId),
  ['Q705395', 'Q450361', 'Q2581925']);
assert.equal(joint.blocksPortugalPublication, true);
assert.equal(joint.candidate, null);
assert.equal(reviewWith({ ...bishops, jurisdictionId: 'Braga' }, national).directoryEvidence, undefined);
assert.equal(reviewWith({ ...bishops, dateISO: '2027-12-05' }, { ...national, dateISO: '2027-12-05' }).directoryEvidence, undefined);
