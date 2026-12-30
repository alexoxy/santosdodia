import path from 'node:path';
import { pathToFileURL } from 'node:url';

const moduleUrl = pathToFileURL(path.resolve('lib/calendar-public-adapter.ts')).href;
const { calendarEventUid, calendarOccurrenceToObservance, mergePublicCalendarObservances } = await import(moduleUrl);

function record(overrides = {}) {
  return {
    id: 'occurrence:anthony:2026-06-13',
    churchId: 'roman-catholic',
    churchName: 'Latin Church',
    jurisdictionId: 'pt',
    jurisdictionName: 'Portugal',
    countryCode: 'PT',
    canonicalEventId: 'anthony-lisbon',
    category: 'saint',
    dateISO: '2026-06-13',
    nativeCalendarSystem: 'gregorian',
    validationStatus: 'verified',
    publicationStatus: 'published',
    labels: {
      en: { locale: 'en', name: 'Saint Anthony of Lisbon', translationStatus: 'source' },
      pt: { locale: 'pt-PT', name: 'Santo António de Lisboa', description: 'Santo franciscano.', translationStatus: 'reviewed', sourceLocale: 'en' },
    },
    ...overrides,
  };
}

const mapped = calendarOccurrenceToObservance(record(), 'pt');
if (!mapped) throw new Error('Published verified occurrence was unexpectedly withheld.');
if (mapped.name !== 'Santo António de Lisboa') throw new Error(`Unexpected localized name: ${mapped.name}`);
if (mapped.names.en !== 'Saint Anthony of Lisbon' || mapped.names.pt !== 'Santo António de Lisboa') {
  throw new Error('Supported D1 labels were not preserved by locale.');
}
if (mapped.traditions.join(',') !== 'roman-catholic' || mapped.category !== 'saint') {
  throw new Error('Church/category mapping changed semantics.');
}
if (mapped.validationStatus !== 'verified' || mapped.calendarSystem !== 'gregorian') {
  throw new Error('Validation/calendar metadata was not preserved.');
}

if (calendarOccurrenceToObservance(record({ publicationStatus: 'withheld' }), 'pt') !== null) {
  throw new Error('Withheld D1 occurrence leaked into the public adapter.');
}
if (calendarOccurrenceToObservance(record({ validationStatus: 'provisional' }), 'pt') !== null) {
  throw new Error('Provisional D1 occurrence leaked into the public adapter.');
}
if (calendarOccurrenceToObservance(record({ churchId: 'unmapped-new-church' }), 'pt') !== null) {
  throw new Error('Unknown Church was silently mapped to an existing tradition.');
}
if (calendarOccurrenceToObservance(record({ category: 'founder' }), 'pt') !== null) {
  throw new Error('Unsupported theological person role was silently mapped to a calendar category.');
}
if (calendarOccurrenceToObservance(record({ labels: { el: { locale: 'el', name: 'Άγιος Αντώνιος', translationStatus: 'source' } } }), 'pt') !== null) {
  throw new Error('Unsupported label locale was relabelled as a supported language.');
}
if (calendarOccurrenceToObservance(record({ labels: {
  en: { locale: 'en', name: 'Sunday of Ordinary Time', translationStatus: 'source' },
  pt: { locale: 'pt', name: 'Verde – Ofício do domingo. Te Deum.', translationStatus: 'source' },
} }), 'pt') !== null) {
  throw new Error('A rubrical instruction leaked into the public title field.');
}
const saturdayMemorial = calendarOccurrenceToObservance(record({
  id: 'occurrence:saturday-memorial',
  canonicalEventId: 'rc:SatMemBVM9',
  labels: {
    en: { locale: 'en', name: 'Saturday memorial of the Blessed Virgin Mary', translationStatus: 'source' },
    pt: { locale: 'pt', name: 'Santo Nome de Maria', translationStatus: 'source' },
  },
}), 'pt');
if (saturdayMemorial !== null) {
  throw new Error('Known Saturday memorial / Holy Name label conflict was not withheld.');
}

const curated = [{
  id: 'anthony-lisbon',
  month: 6,
  day: 13,
  traditions: ['roman-catholic'],
  category: 'saint',
  calendarSystem: 'gregorian',
  names: { en: 'Saint Anthony', pt: 'Santo António' },
  sourceIds: ['curated-source'],
  translationStatus: 'editorial',
  validationStatus: 'cross-checked',
  dateISO: '2026-06-13',
  name: 'Santo António',
}];
const merged = mergePublicCalendarObservances(curated, [record()], 'pt');
if (merged.items.length !== 1) throw new Error('D1 and curated copies of the same canonical occurrence were not deduplicated.');
if (merged.items[0].name !== 'Santo António de Lisboa') throw new Error('Published D1 occurrence did not replace the matching curated fallback.');
if (merged.acceptedD1 !== 1 || merged.withheldD1 !== 0) throw new Error('Unexpected D1 adapter counters.');

const mixed = mergePublicCalendarObservances(curated, [record({ churchId: 'unmapped-new-church', id: 'unknown' })], 'pt');
if (mixed.items.length !== 1 || mixed.acceptedD1 !== 0 || mixed.withheldD1 !== 1) {
  throw new Error('Unknown Church should leave the curated fallback intact and be counted as withheld.');
}

const maryCurated = [{
  ...curated[0],
  id: 'mary-mother-of-god',
  month: 1,
  day: 1,
  dateISO: '2026-01-01',
  names: { en: 'Mary, Mother of God', pt: 'Santa Maria, Mãe de Deus' },
  name: 'Santa Maria, Mãe de Deus',
}];
const maryMerged = mergePublicCalendarObservances(maryCurated, [record({
  id: 'occurrence:2026-01-01:mary-mother-of-god:roman-catholic:pt',
  canonicalEventId: 'rc:MaryMotherOfGod',
  dateISO: '2026-01-01',
  labels: {
    en: { locale: 'en', name: 'Mary, Mother of God', translationStatus: 'source' },
    pt: { locale: 'pt', name: 'Santa Maria, Mãe de Deus', translationStatus: 'source' },
  },
})], 'pt');
if (maryMerged.items.length !== 1 || maryMerged.items[0].id !== 'mary-mother-of-god') {
  throw new Error('Reviewed canonical identity bridge did not reconcile repository and D1 identifiers.');
}

const distinctChoices = mergePublicCalendarObservances([], [
  record({ id: 'choice-a', canonicalEventId: 'choice-a' }),
  record({ id: 'choice-b', canonicalEventId: 'choice-b' }),
], 'pt');
if (distinctChoices.items.length !== 2) {
  throw new Error('Distinct same-name source occurrences were conflated by text similarity.');
}

for (const dateISO of ['2026-07-29', '2027-07-29']) {
  const bethany = record({ canonicalEventId: 'rc:StMartha', rankCode: 'memorial', dateISO });
  const individual = { ...curated[0], id: 'martha-bethany', dateISO };
  const labels = bethany.labels;
  const homonym = { ...individual, id: 'unrelated', name: labels.pt.name };
  const result = mergePublicCalendarObservances([individual, homonym], [bethany], 'pt');
  if (result.items.length !== 3 || !result.items.some(item =>
    item.id === 'rc:StMartha' && item.observanceId === 'observance:martha-mary-lazarus:roman-catholic')) {
    throw new Error('Collective commemoration lost its identity or absorbed an individual or homonym.');
  }
  if (calendarOccurrenceToObservance({ ...bethany, jurisdictionId: 'br' }, 'pt')?.observanceId) {
    throw new Error('The Portugal occurrence binding escaped its jurisdiction.');
  }
}

for (const year of [2026, 2027]) {
  for (const [monthDay, id, canonicalEventId, rankCode] of [
    ['02-02', 'presentation-lord', 'rc:Presentation', 'feast'],
    [year === 2027 ? '04-05' : '03-25', 'annunciation', 'rc:Annunciation', 'solemnity'],
    ...(year === 2026 ? [
      ['01-25', 'conversion-paul', 'rc:OrdSunday3', 'feast'],
      ['07-26', 'anne-joachim', 'rc:OrdSunday17', 'feast'],
      ['10-04', 'francis-assisi', 'rc:OrdSunday27', 'feast'],
      ['10-18', 'luke-evangelist', 'rc:OrdSunday29', 'feast'],
      ['12-06', 'nicholas', 'rc:Advent2', 'solemnity'],
      ['04-23', 'george', 'rc:StGeorge', 'optional-memorial'],
      ['02-11', 'our-lady-lourdes', 'rc:OurLadyOfLourdes', 'optional-memorial'],
      ['03-19', 'joseph', 'rc:StJoseph', 'solemnity'],
      ['05-13', 'fatima', 'rc:OurLadyOfFatima', 'feast'],
      ['06-24', 'nativity-john-baptist', 'rc:NativityJohnBaptist', 'solemnity'],
      ['07-16', 'our-lady-carmel', 'rc:OurLadyOfMountCarmel', 'memorial'],
      ['07-25', 'james-greater', 'rc:StJamesAp', 'feast'],
      ['08-15', 'assumption-dormition', 'rc:Assumption', 'solemnity'],
      ['09-08', 'nativity-mary', 'rc:NativityVirginMary', 'feast'],
      ['12-08', 'immaculate-conception', 'rc:ImmaculateConception', 'solemnity'],
      ['12-25', 'nativity-christ', 'rc:Christmas', 'solemnity'],
      ['12-26', 'stephen-first-martyr', 'rc:StStephenProtomartyr', 'feast'],
    ] : []),
    ['08-06', 'transfiguration', 'rc:Transfiguration', 'feast'],
    ['09-14', 'exaltation-cross', 'rc:ExaltationCross', 'feast'],
    ['11-01', 'all-saints', 'rc:AllSaints', 'solemnity'],
  ]) {
    const dateISO = year + '-' + monthDay;
    const shared = { ...curated[0], dateISO, id, traditions: ['roman-catholic', 'anglican'] };
    const feast = record({ dateISO, canonicalEventId, rankCode, category: 'feast' });
    const merge = (rows, filters) => mergePublicCalendarObservances([shared], rows, 'pt', filters).items;
    const catholic = { country: 'PT', tradition: 'roman-catholic' };
    const scoped = merge([feast], catholic);
    if (scoped.length !== 1 || scoped[0].id !== feast.canonicalEventId) throw new Error('Duplicate Portuguese observance.');
    const all = merge([feast], { country: 'PT' });
    if (all.length !== 2 || all.find(row => row.id === shared.id)?.traditions.join(',') !== 'anglican') {
      throw new Error('The shared observance lost or duplicated a tradition.');
    }
    for (const patch of [{ publicationStatus: 'withheld' }, { labels: {} }, { jurisdictionId: 'it' },
      { rankCode: rankCode === 'memorial' ? 'feast' : 'memorial' }, { nativeCalendarSystem: 'julian' }, { canonicalEventId: 'rc:PresentationMary' }]) {
      const items = merge([{ ...feast, ...patch }], catholic);
      if (!items.some(row => row.id === shared.id && row.traditions.includes('roman-catholic'))) {
        throw new Error('A non-equivalent or unavailable source removed the curated observance.');
      }
    }
  }
}

await import('./test-calendar-public-surface-contract.mjs');

const epiphany = calendarOccurrenceToObservance(record({
  id: 'snl-pt-2027-01-03-1c2e5751abf71074e0f4ce0f',
  canonicalEventId: 'rc:Epiphany',
  dateISO: '2027-01-03',
  category: 'feast',
  rankCode: 'solemnity',
  labels: {
    pt: { locale: 'pt', name: 'Epifania do Senhor', translationStatus: 'source' },
    en: { locale: 'en', name: 'Epiphany of the Lord', translationStatus: 'reviewed' },
  },
}), 'pt');
const existingUid = 'calculated:roman-portugal:2027-01-03-2027-01-03@santosdodia.com';
if (!epiphany || calendarEventUid(epiphany) !== existingUid) {
  throw new Error('The reviewed Portuguese Epiphany lost its public subscription UID.');
}
for (const change of [
  { sourceIds: ['d1:unrelated'] }, { id: 'rc:Other' }, { countries: ['US'] },
  { traditions: ['anglican'] }, { calendarSystem: 'julian' }, { rankCode: 'weekday' }, { dateISO: '2027-01-06' },
]) {
  if (calendarEventUid({ ...epiphany, ...change }) === existingUid) {
    throw new Error('The Portuguese Epiphany UID was assigned to a different occurrence.');
  }
}

for (const [dateISO, occurrenceId, canonicalEventId, pt, en] of [
  ['2027-01-04', 'snl-pt-2027-01-04-797673dfbae036258a2f492e', 'rc:ChristmasWeekdayJan4', 'Segunda-feira depois da Epifania', 'Monday after Epiphany'],
  ['2027-01-07', 'santosdia-rule-pt-2027-01-07-rc:DayAfterEpiphanyJan7', 'rc:DayAfterEpiphanyJan7', 'Quinta-feira depois da Epifania', 'Thursday after Epiphany'],
  ['2027-01-05', 'snl-pt-2027-01-05-2fad0019fc6cd4143202890c', 'rc:ChristmasWeekdayJan5', 'Terça-feira depois da Epifania', 'Tuesday after Epiphany'],
]) {
  const item = calendarOccurrenceToObservance(record({
    id: occurrenceId, canonicalEventId, dateISO, rankCode: 'weekday', category: 'feast',
    labels: {pt: {locale: 'pt', name: pt, translationStatus: 'source'}, en: {locale: 'en', name: en, translationStatus: 'reviewed'}},
  }), 'pt');
  const uid = `calculated:roman-portugal:${dateISO}-${dateISO}@santosdodia.com`;
  if (!item || calendarEventUid(item) !== uid) throw new Error('Lost published weekday UID on ' + dateISO);
  for (const change of [{sourceIds: []}, {rankCode: 'memorial'}, {countries: ['BR']}, {id: 'rc:Other'}]) {
    if (calendarEventUid({...item, ...change}) === uid) throw new Error('Misassigned weekday UID on ' + dateISO);
  }
}

const raymond = calendarOccurrenceToObservance(record({
  id: 'snl-pt-2027-01-07-27af00e668eb9ac452ff567a', canonicalEventId: 'rc:StRayPenyafort',
  dateISO: '2027-01-07', rankCode: 'optional-memorial', category: 'saint',
  labels: {
    pt: {locale: 'pt', name: 'S. Raimundo de Penaforte, presbítero', translationStatus: 'source'},
    en: {locale: 'en', name: 'Saint Raymond of Penyafort, Priest', translationStatus: 'reviewed'},
  },
}), 'pt');
if (!raymond || calendarEventUid(raymond) !== 'rc:StRayPenyafort-2027-01-07@santosdodia.com') {
  throw new Error('The optional memorial must keep its own identity.');
}

console.log('D1 public calendar adapter safeguards passed.');
