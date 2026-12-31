import fs from 'node:fs';
import { parseSnlIcs, extractSnlObservances, snlSourceRecordHash } from '../calendar/normalize-portugal-snl-agenda.mjs';
import path from 'node:path';
import { createHash } from 'node:crypto';

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const year = Number(argument('--year', String(new Date().getUTCFullYear())));
const outputPath = path.resolve(argument('--output', `reports/product-build/roman-catholic-${year}.json`));
const portugalIcsPath = argument('--portugal-ics');
const spanishRomcalPath = argument('--spanish-romcal');
const mirrorRoot = path.resolve(argument('--mirror-root', 'data/litcal-mirror/calendars/general'));
const publicLocales = ['en', 'pt', 'es', 'fr', 'it'];
const mirrorLocales = { en: 'en_US', fr: 'fr_FR', it: 'it_IT', pt: 'pt_PT', es: 'es_ES' };

if (!Number.isInteger(year) || year < 1970 || year > 2200) throw new Error(`Invalid year: ${year}`);

function readJsonIfPresent(file) {
  if (!file) return null;
  try { return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); } catch { return null; }
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function daysInYear(value) {
  return ((value % 4 === 0 && value % 100 !== 0) || value % 400 === 0) ? 366 : 365;
}

function allDates(value) {
  const result = [];
  const date = new Date(Date.UTC(value, 0, 1));
  const end = new Date(Date.UTC(value + 1, 0, 1));
  while (date < end) {
    result.push(date.toISOString().slice(0, 10));
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return result;
}

function isVigil(event) {
  return /_vigil$/i.test(String(event.id ?? ''));
}

function rankWeight(grade) {
  const value = String(grade ?? '').toLowerCase();
  if (/precedence|precedenza|préséance/.test(value)) return 100;
  if (/solemn|solenn|solennité/.test(value)) return 90;
  if (/feast of the lord|festa del signore|fête du seigneur/.test(value)) return 80;
  if (/feast|festa|fête/.test(value)) return 70;
  if (/memorial|memoria|mémoire/.test(value) && !/optional|facoltativa|facultative/.test(value)) return 60;
  if (/optional|facoltativa|facultative/.test(value)) return 50;
  if (/weekday|feria|férie/.test(value)) return 10;
  return 30;
}

function categoryFor(event) {
  const id = String(event.id ?? '');
  const name = String(event.name ?? '').toLowerCase();
  if (/ourlady|mary|bvm|immaculate|assumption|motherofgod|fatima|lourdes/i.test(id) || /mary|madre di dio|vergine maria|marie|notre-dame/.test(name)) return 'marian';
  if (/^sts?/i.test(id) || /saint|saints|san |sant'|santi |sainte? |saints? /.test(name)) return /martyr|martire/.test(name) ? 'martyr' : 'saint';
  return 'feast';
}

function normalizeEvents(payload, locale) {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  return events
    .filter((event) => String(event.dateISO ?? '').startsWith(`${year}-`))
    .filter((event) => !isVigil(event))
    .map((event) => ({
      id: String(event.id ?? ''),
      canonicalEventId: `rc:${String(event.id ?? '')}`,
      dateISO: String(event.dateISO ?? ''),
      name: String(event.name ?? '').trim(),
      grade: event.grade == null ? null : String(event.grade),
      colour: Array.isArray(event.colour) ? event.colour.map(String) : event.colour == null ? null : String(event.colour),
      season: event.season == null ? null : String(event.season),
      category: categoryFor(event),
      locale,
      sourceRecordHash: sha256(JSON.stringify(event)),
    }))
    .filter((event) => event.id && /^\d{4}-\d{2}-\d{2}$/.test(event.dateISO) && event.name);
}

function portugueseRank(line) {
  const match = String(line ?? '').match(/\s+[–-]\s+(SOLENIDADE|FESTA|MO|MF|MEMÓRIA OBRIGATÓRIA|MEMÓRIA FACULTATIVA)\s*$/iu);
  if (!match) return { label: String(line ?? '').trim(), sourceRank: null, canonicalRank: null };
  const sourceRank = match[1].toUpperCase();
  const canonicalRank = sourceRank === 'SOLENIDADE'
    ? 'solemnity'
    : sourceRank === 'FESTA'
      ? 'feast'
      : sourceRank === 'MO' || sourceRank === 'MEMÓRIA OBRIGATÓRIA'
        ? 'memorial'
        : 'optional-memorial';
  return {
    label: String(line).slice(0, match.index).trim(),
    sourceRank,
    canonicalRank,
  };
}

function parsePortugalIcs(file) {
  if (!file) return { available: false, reason: 'not-provided', events: [], uniqueDates: 0, coverageRatio: 0 };
  let text;
  try { text = fs.readFileSync(path.resolve(file), 'utf8'); } catch {
    return { available: false, reason: 'unreadable', events: [], uniqueDates: 0, coverageRatio: 0 };
  }
  const events = parseSnlIcs(text).filter(event => event.dateISO?.startsWith(`${year}-`) && event.summary);
  const uniqueDates = new Set(events.map((event) => event.dateISO)).size;
  return {
    available: true,
    source: 'https://www.liturgia.pt/agenda/agenda.ics',
    eventCount: events.length,
    uniqueDates,
    coverageRatio: Number((uniqueDates / daysInYear(year)).toFixed(4)),
    events,
  };
}

function normalizeSpanishRomcal(payload) {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  return events
    .map((event) => ({
      dateISO: String(event.dateISO ?? event.date ?? '').slice(0, 10),
      id: String(event.id ?? event.key ?? ''),
      name: String(event.name ?? '').trim(),
      rank: event.rank == null ? null : String(event.rank),
    }))
    .filter((event) => event.dateISO.startsWith(`${year}-`) && event.name);
}

const localePayloads = {};
const localeEvents = {};
for (const locale of publicLocales) {
  const upstreamLocale = mirrorLocales[locale];
  const file = path.join(mirrorRoot, String(year), `${upstreamLocale}.json`);
  const payload = readJsonIfPresent(file);
  localePayloads[locale] = {
    upstreamLocale,
    file: path.relative('.', file),
    available: Boolean(payload),
    eventCount: Number(payload?.eventCount ?? payload?.events?.length ?? 0),
  };
  localeEvents[locale] = payload ? normalizeEvents(payload, locale) : [];
}

const reference = localeEvents.en;
if (!reference.length) throw new Error(`Missing English LitCal reference stream for ${year}.`);

const dates = allDates(year);
const eventsByDate = new Map(dates.map((date) => [date, []]));
for (const event of reference) eventsByDate.get(event.dateISO)?.push(event);
const referenceEmptyDates = dates.filter((date) => !(eventsByDate.get(date)?.length));
const primaryByDate = dates.map((date) => {
  const candidates = [...(eventsByDate.get(date) ?? [])].sort((a, b) => rankWeight(b.grade) - rankWeight(a.grade) || a.name.localeCompare(b.name));
  return { dateISO: date, primary: candidates[0] ?? null, secondary: candidates.slice(1) };
});

const referenceIds = new Set(reference.map((event) => event.id));
const rawLabelCompleteness = {};
for (const locale of publicLocales) {
  const byId = new Map(localeEvents[locale].map((event) => [event.id, event.name]));
  let matched = 0;
  for (const id of referenceIds) if (byId.has(id)) matched += 1;
  rawLabelCompleteness[locale] = {
    sourceAvailable: localePayloads[locale].available,
    referenceEvents: referenceIds.size,
    matchedEvents: matched,
    missingEvents: referenceIds.size - matched,
    completeness: referenceIds.size ? Number((matched / referenceIds.size).toFixed(4)) : 0,
    launchGate: false,
  };
}

const portugal = parsePortugalIcs(portugalIcsPath);
// A reviewed occurrence supplies identity. The current source must still attest its title and rank.
const readData = name => JSON.parse(fs.readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const occurrenceIndex = new Map(readData('canonical-occurrence-anchors').occurrences.map(row => [row.id, row]));
const reviewed = [];
for (const bridge of readData('canonical-occurrence-legacy-bridges').bridges) {
  const occurrence = occurrenceIndex.get(bridge.occurrenceId);
  if (!occurrence || occurrence.dateISO !== bridge.dateISO || occurrence.year !== year
      || occurrence.churchId !== 'church:roman-catholic' || occurrence.jurisdictionId !== 'jurisdiction:roman-catholic:pt'
      || occurrence.calendarSystem !== 'gregorian') continue;
  for (const proof of occurrence.evidence) {
    if (proof.publisher !== 'Secretariado Nacional de Liturgia' || !proof.observedDesignation
        || !proof.url || !proof.claimTypes.includes('annual-date')) continue;
    const parsed = portugueseRank(proof.observedDesignation);
    const sourceRank = occurrence.rank === 'obligatory-memorial' ? 'memorial' : occurrence.rank;
    if (parsed.canonicalRank && parsed.canonicalRank !== sourceRank) continue;
    reviewed.push({ dateISO: bridge.dateISO, eventId: bridge.legacyObservanceId,
      occurrenceId: occurrence.id, label: parsed.label, rank: sourceRank,
      sourceRank: occurrence.sourceRankCode, url: proof.url });
  }
}
reviewed.push(...readData('portugal-snl-temporal-labels').records, ...readData('portugal-presentation-bindings'),
  ...readData('portugal-shared-observance-bindings'));
const portugueseByDate = new Map();
for (const event of portugal.events) {
  const items = portugueseByDate.get(event.dateISO) ?? [];
  for (const item of extractSnlObservances(event.summary, event.description)) {
    items.push({ ...item, sourceUid: event.uid, recordHash: snlSourceRecordHash(event, item) });
  }
  portugueseByDate.set(event.dateISO, items);
}
// A transfer changes two civil dates. Verify both observations before applying either side.
const transferPlan = year === 2027 ? readData('portugal-transfer-days-2027') : readData('portugal-approved-transfer-days');
const transferDays = new Map();
const withheldTransfers = [];
if (transferPlan.year === year && transferPlan.jurisdictionId === 'jurisdiction:roman-catholic:pt'
    && transferPlan.churchId === 'church:roman-catholic' && transferPlan.calendarSystem === 'gregorian') {
  for (const pair of transferPlan.pairs) {
    const verified = pair.days.every(day => {
      const current = portugueseByDate.get(day.dateISO) ?? [];
      return current.length === 1 && current[0].recordHash === day.sourceRecordHash;
    });
    if (!verified) withheldTransfers.push(pair.decisionId);
    for (const day of pair.days) transferDays.set(day.dateISO, verified ? day : null);
  }
}
function approvedPrincipalDay(dateISO, approved) {
  if (!approved) return { dateISO, primary: null, secondaryCount: 0, alternatives: [], labels: {} };
  const labels = Object.fromEntries(Object.entries(approved.labels).map(([locale, evidence]) =>
    [locale, { ...evidence }]));
  const [source] = portugueseByDate.get(dateISO);
  const [y, month, day] = dateISO.split('-').map(Number);
  Object.assign(labels.pt, {
    sourceOccurrenceId: approved.occurrenceId ?? approved.sourceOccurrenceId, snlOccurrenceId: approved.sourceOccurrenceId,
    sourceUid: source.sourceUid, sourceRecordHash: source.recordHash, liturgicalDayLabel: source.dayLabel,
    sourceUrl: `https://www.liturgia.pt/liturgiadiaria/dia.php?data=${y}-${month}-${day}`,
    canonicalRank: approved.rank,
  });
  return { dateISO, primary: {
    ...(approved.observanceId ? { observanceId: approved.observanceId } : {}),
    id: approved.canonicalEventId.replace(/^rc:/, ''), canonicalEventId: approved.canonicalEventId,
    name: labels.en.label, grade: approved.rank, category: approved.category,
  }, secondaryCount: 0, alternatives: [], labels, decisionId: approved.decisionId };
}
function reviewedPortugueseLabel(event, sourceItems, bindings) {
  const matches = [];
  for (const item of sourceItems) {
    const candidates = bindings.filter(row => row.label.normalize('NFC') === item.label.normalize('NFC') && row.rank === item.rank);
    if (candidates.length === 1 && candidates[0].eventId === event.canonicalEventId) {
      const row = candidates[0];
      if (row.sourceRecordHash && (sourceItems.length !== 1 || row.sourceRecordHash !== item.recordHash || row.sourceUid !== item.sourceUid)) continue;
      matches.push({ label: row.displayLabel ?? row.label, liturgicalDayLabel: item.dayLabel, source: 'portugal-national-liturgy-secretariat',
        sourceRank: row.sourceRank, canonicalRank: row.rank, sourceOccurrenceId: row.occurrenceId, sourceUid: item.sourceUid, sourceRecordHash: item.recordHash, sourceUrl: row.url });
    }
  }
  return matches.length === 1 ? matches[0] : null;
}
const spanishArchive = readData('portugal-spanish-bindings-2026');
const spanishInput = readJsonIfPresent(spanishRomcalPath);
const pinnedSpanishInput = spanishInput?.source === 'romcal/romcal'
  && spanishInput.packageVersion === spanishArchive.packageVersion
  && spanishInput.pinnedSourceCommit === spanishArchive.pinnedSourceCommit;
const spanishRomcal = normalizeSpanishRomcal(pinnedSpanishInput ? spanishInput : null);
const spanishByDate = new Map();
for (const event of spanishRomcal) {
  const current = spanishByDate.get(event.dateISO) ?? [];
  current.push(event);
  spanishByDate.set(event.dateISO, current);
}

function archivedSpanishLabel(dateISO, canonicalEventId) {
  const binding = spanishArchive.bindings[dateISO + '|' + canonicalEventId];
  if (!binding) return null;
  const matches = (spanishByDate.get(dateISO) ?? []).filter(event => event.id === binding.sourceEventId);
  if (matches.length !== 1 || matches[0].name !== binding.label) return null;
  return { label: binding.label, source: 'romcal-general-roman-es', sourceEventId: binding.sourceEventId,
    sourceRank: matches[0].rank, authorityScope: 'localization-crosscheck-only', bindingStatus: binding.bindingStatus };
}

const localizedById = Object.fromEntries(['en', 'fr', 'it'].map((locale) => [locale, new Map(localeEvents[locale].map((event) => [event.id, event]))]));
// Applied only after the archived national choice and every reference hash match.
function spanishWeekdayLabel(dateISO, primary, sourceLabel) {
  const match = /^rc:(Ord|Easter|Advent)Weekday([1-9][0-9]?)(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)$/.exec(primary.canonicalEventId);
  if (primary.grade !== 'weekday') return null;
  const civilWeekday = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' }).format(new Date(dateISO + 'T12:00:00Z'));
  let label;
  if (match) {
    const [, season, week, weekday] = match;
    if (weekday !== civilWeekday) return null;
    const names = { Monday: 'Lunes', Tuesday: 'Martes', Wednesday: 'Miércoles', Thursday: 'Jueves', Friday: 'Viernes', Saturday: 'Sábado' };
    const seasons = { Ord: 'del tiempo ordinario', Easter: 'de Pascua', Advent: 'de Adviento' };
    label = names[weekday] + ' de la ' + week + '.ª semana ' + seasons[season];
  } else if (primary.id === 'ChristmasWeekdayJan3' && sourceLabel.label === 'Sábado do Tempo do Natal' && civilWeekday === 'Saturday') {
    label = 'Sábado del tiempo de Navidad';
  } else if (primary.id === 'DayAfterEpiphanyJan7' && sourceLabel.label === 'Quarta-feira depois da Epifania' && civilWeekday === 'Wednesday') {
    label = 'Miércoles después de la Epifanía';
  } else if (primary.id === 'DayAfterEpiphanyJan10' && sourceLabel.label === 'Sábado depois da Epifania' && civilWeekday === 'Saturday') {
    label = 'Sábado después de la Epifanía';
  } else return null;
  return { label,
    source: 'santosdia-reviewed-calendar-localization', sourceLocale: 'pt', translationStatus: 'editorial',
    sourceEventId: primary.id, sourceRecordHashes: sourceLabel.sourceRecordHashes, sourceUrl: sourceLabel.sourceUrl };
}

const holyWeekPhases = new Map(readData('portugal-holy-week-phases-2027').map(row => [row.dateISO, row]));
function holyWeekDay(row, sourceItems, reference) {
  // Saturday has one source record with two sections. Thursday has two records.
  const expected = new Set([row.day.sourceRecordHash, row.evening.sourceRecordHash]);
  const actual = new Set(sourceItems.map(item => item.recordHash));
  if (sourceItems.length !== expected.size || ![...expected].every(hash => actual.has(hash))) {
    return { dateISO: row.dateISO, primary: null, secondaryCount: 0, alternatives: [], labels: {},
      withheldReason: 'holy-week-source-mismatch' };
  }
  const source = 'portugal-national-liturgy-secretariat';
  return {
    dateISO: row.dateISO,
    decisionId: 'pt-holy-week-phases-' + row.dateISO,
    primary: { id: row.canonicalEventId.replace(/^rc:/, ''), canonicalEventId: row.canonicalEventId,
      name: row.day.en, grade: reference?.canonicalEventId === row.canonicalEventId ? reference.grade : null, category: 'feast' },
    labels: {
      pt: { label: row.day.pt, source, sourceLocale: 'pt', translationStatus: 'source',
        sourceUid: row.day.sourceUid, sourceOccurrenceId: row.day.sourceOccurrenceId,
        sourceRecordHash: row.day.sourceRecordHash, sourceUrl: 'https://www.liturgia.pt/agenda/agenda.ics' },
      en: { label: row.day.en, source: 'santosdia-roman-temporale', sourceLocale: 'en', translationStatus: 'editorial' },
    },
    secondaryCount: 0, alternatives: [],
    // Preserve the occurrence evidence without assigning a start time or exporting it as an all-day event.
    eveningCelebration: { ...row.evening, source, publicationStatus: 'withheld' },
  };
}

const weekdayDecisions = new Map([
  ...readData('portugal-weekday-collisions-2026'),
  ...readData('portugal-weekday-collisions-2027'),
].map(row => [row.dateISO, row]));
const directoryMemorials = readData('portugal-snl-directory-review-2026');
const properDays = new Map([
  ...readData('portugal-proper-principal-2026'),
  ...readData('portugal-bethany-memorial'),
  ...directoryMemorials.filter(row => row.rank === 'memorial'),
].map(row => [row.dateISO, row]));
const properOptions = new Map(readData('portugal-proper-options-2026').map(row => [row.dateISO, row]));
for (const row of directoryMemorials.filter(row => row.rank === 'optional-memorial')) {
  properOptions.set(row.dateISO, {
    primaryId: row.weekdayId,
    referenceHashes: row.referenceHashes,
    sourceIds: ['snl-portugal-precedence-table', 'holy-see-girm-choice-of-mass-355'],
    choices: [row],
  });
}
const daily = primaryByDate.map(({ dateISO, primary, secondary }) => {
  if (holyWeekPhases.has(dateISO)) return holyWeekDay(holyWeekPhases.get(dateISO), portugueseByDate.get(dateISO) ?? [], primary);
  if (transferDays.has(dateISO)) return approvedPrincipalDay(dateISO, transferDays.get(dateISO));
  const sourceItems = portugueseByDate.get(dateISO) ?? [];
  const options = properOptions.get(dateISO);
  if (options) {
    const candidates = [primary, ...secondary].filter(Boolean);
    const hashes = candidates.map(row => row.sourceRecordHash).sort();
    const byHash = new Map(sourceItems.map(row => [row.recordHash, row]));
    if (hashes.length !== options.referenceHashes.length || hashes.some((hash, i) => hash !== options.referenceHashes[i])
        || sourceItems.length !== options.choices.length || options.choices.some(row => byHash.get(row.sourceRecordHash)?.rank !== row.rank)) {
      return { dateISO, primary: null, secondaryCount: 0, alternatives: [], labels: {}, withheldReason: 'proper-options-source-mismatch' };
    }
    primary = candidates.find(row => row.canonicalEventId === options.primaryId);
    secondary = [];
  }
  const proper = properDays.get(dateISO);
  if (proper) {
    const hashes = [primary, ...secondary].filter(Boolean).map(row => row.sourceRecordHash).sort();
    if (sourceItems.length !== 1 || sourceItems[0].recordHash !== proper.sourceRecordHash
        || hashes.length !== proper.referenceHashes.length || hashes.some((hash, i) => hash !== proper.referenceHashes[i])) {
      return { dateISO, primary: null, secondaryCount: 0, alternatives: [], labels: {}, withheldReason: 'proper-source-mismatch' };
    }
    return approvedPrincipalDay(dateISO, proper);
  }
  const weekday = weekdayDecisions.get(dateISO);
  if (weekday) {
    const candidates = [primary, ...secondary].filter(Boolean);
    const hashes = candidates.map(item => item.sourceRecordHash).sort();
    if (sourceItems.length !== 1 || sourceItems[0].recordHash !== weekday.sourceRecordHash
        || hashes.length !== weekday.referenceHashes.length || hashes.some((hash, i) => hash !== weekday.referenceHashes[i])) {
      return { dateISO, primary: null, secondaryCount: 0, alternatives: [], labels: {}, withheldReason: 'weekday-source-mismatch' };
    }
    primary = candidates.find(item => item.canonicalEventId === weekday.primaryId);
    secondary = candidates.filter(item => item !== primary && !weekday.referenceOnly.includes(item.canonicalEventId));
  }
  // A single ordinary or Easter weekday remains the default among optional memorials.
  // Explicit national decisions and days with conflicting source ranks keep their own review.
  let ferialDefault = false;
  if (!options && !weekday && secondary.length && primary?.grade.toLowerCase() === 'optional memorial'
      && sourceItems.every(item => !item.rank || item.rank === 'optional-memorial')) {
    const candidates = [primary, ...secondary];
    const weekdays = candidates.filter(event => event.grade.toLowerCase() === 'weekday'
      && /^(?:OrdWeekday|EasterWeekday)/u.test(event.id));
    if (weekdays.length === 1 && candidates.every(event => event === weekdays[0] || event.grade.toLowerCase() === 'optional memorial')) {
      primary = weekdays[0];
      secondary = candidates.filter(event => event !== primary);
      ferialDefault = true;
    }
  }
  const labels = {};
  if (primary) {
    for (const locale of ['en', 'fr', 'it']) {
      const localized = localizedById[locale].get(primary.id);
      if (localized?.name) labels[locale] = { label: localized.name, source: 'litcal-api', sourceEventId: primary.id };
    }
  }
  const bindings = reviewed.filter(row => row.dateISO === dateISO);
  if (weekday) {
    const [item] = sourceItems;
    const label = { label: item.label, source: 'portugal-national-liturgy-secretariat', sourceLocale: 'pt',
      translationStatus: 'source', sourceUid: item.sourceUid, sourceRecordHash: item.recordHash,
      sourceOccurrenceId: weekday.sourceOccurrenceId, sourceUrl: 'https://www.liturgia.pt/agenda/agenda.ics' };
    if (weekday.sourceEventId === primary.canonicalEventId) labels.pt = label;
    else if (!bindings.some(binding => binding.eventId === weekday.sourceEventId)) {
      bindings.push({eventId: weekday.sourceEventId, label: item.label, rank: item.rank,
        sourceUid: item.sourceUid, sourceRecordHash: item.recordHash, occurrenceId: weekday.sourceOccurrenceId, url: label.sourceUrl});
    }
  }
  if (weekday && weekday.sourceEventId !== primary.canonicalEventId && sourceItems[0].dayLabel) {
    const [item] = sourceItems;
    labels.pt = { label: item.dayLabel, source: 'portugal-national-liturgy-secretariat',
      ...(weekday.primaryOccurrenceId ? {sourceOccurrenceId: weekday.primaryOccurrenceId} : {}),
      sourceUid: item.sourceUid, sourceRecordHashes: [item.recordHash], sourceUrl: 'https://www.liturgia.pt/agenda/agenda.ics' };
  }
  const primaryLabel = primary && reviewedPortugueseLabel(primary, sourceItems, bindings);
  if (primaryLabel) labels.pt = primaryLabel;
  const alternatives = secondary.map(event => ({
    canonicalEventId: event.canonicalEventId,
    ...(weekday ? { precedenceAction: weekday.actions[event.canonicalEventId] } : {}),
    ...(ferialDefault ? { precedenceAction: 'offer-as-option' } : {}),
    portugueseLabel: reviewedPortugueseLabel(event, sourceItems, bindings),
  }));
  if (options) {
    const [source] = sourceItems;
    if (source.dayLabel && sourceItems.every(row => row.dayLabel === source.dayLabel)) {
      labels.pt = { label: source.dayLabel, source: 'portugal-national-liturgy-secretariat',
        sourceUid: source.sourceUid, sourceRecordHashes: options.choices.map(row => row.sourceRecordHash),
        sourceUrl: 'https://www.liturgia.pt/agenda/agenda.ics' };
    }
    for (const choice of options.choices) {
      const item = sourceItems.find(row => row.recordHash === choice.sourceRecordHash);
      const portugueseLabel = { ...choice.labels.pt, sourceUid: item.sourceUid, sourceRecordHash: item.recordHash,
        sourceOccurrenceId: choice.sourceOccurrenceId, canonicalRank: choice.rank, sourceDesignation: item.label,
        sourceUrl: 'https://www.liturgia.pt/agenda/agenda.ics' };
      const entry = { canonicalEventId: choice.canonicalEventId, precedenceAction: 'offer-as-option', portugueseLabel };
      if (choice.directoryEntry) {
        entry.labels = { ...choice.labels, pt: portugueseLabel };
      }
      if (choice.labels.es) entry.spanishLabel = choice.labels.es;
      alternatives.push(entry);
    }
  }
  // Keep nationally attested optional memorials that the general reference omits.
  // A higher-ranking general celebration requires a separate precedence review.
  const primaryWeight = rankWeight(primary?.grade);
  const optionalDay = primaryWeight === rankWeight('weekday') || primaryWeight === rankWeight('optional memorial');
  if (!options && primary && optionalDay && sourceItems.every(item => !item.rank || item.rank === 'optional-memorial')) {
    const present = new Set([primary.canonicalEventId, ...alternatives.map(item => item.canonicalEventId)]);
    for (const binding of bindings) {
      if (binding.rank !== 'optional-memorial' || present.has(binding.eventId)) continue;
      const portugueseLabel = reviewedPortugueseLabel({ canonicalEventId: binding.eventId }, sourceItems, bindings);
      if (portugueseLabel) {
        alternatives.push({ canonicalEventId: binding.eventId, portugueseLabel });
        present.add(binding.eventId);
      }
    }
  }
  const spanishPrimary = primary && archivedSpanishLabel(dateISO, primary.canonicalEventId);
  if (spanishPrimary) labels.es = spanishPrimary;
  else if ((options || weekday) && labels.pt?.sourceRecordHashes) {
    const weekdayLabel = spanishWeekdayLabel(dateISO, primary, labels.pt);
    if (weekdayLabel) labels.es = weekdayLabel;
  }
  for (const alternative of alternatives) {
    const spanishLabel = archivedSpanishLabel(dateISO, alternative.canonicalEventId);
    if (spanishLabel) alternative.spanishLabel = spanishLabel;
  }
  return {
    dateISO,
    ...(options ? { decisionId: 'pt-options-' + dateISO, precedenceSourceIds: options.sourceIds } : {}),
    ...(weekday ? { decisionId: 'pt-weekday-' + dateISO, precedenceSourceIds: weekday.sourceIds, referenceOnly: weekday.referenceOnly } : {}),
    primary: primary ? { id: primary.id, canonicalEventId: primary.canonicalEventId, name: primary.name, grade: primary.grade, category: primary.category } : null,
    secondaryCount: alternatives.length,
    alternatives,
    labels,
  };
});

const dailyLocaleCompleteness = {};
for (const locale of publicLocales) {
  const missingDates = daily.filter((item) => !item.labels[locale]?.label).map((item) => item.dateISO);
  dailyLocaleCompleteness[locale] = {
    expectedDays: dates.length,
    localizedDays: dates.length - missingDates.length,
    missingDates,
    completeness: Number(((dates.length - missingDates.length) / dates.length).toFixed(4)),
  };
}

const emptyDates = daily.filter(day => !day.primary).map(day => day.dateISO);
const launchReady = withheldTransfers.length === 0 && referenceEmptyDates.length === 0 && emptyDates.length === 0
  && publicLocales.every((locale) => dailyLocaleCompleteness[locale].completeness === 1)
  && portugal.available
  && portugal.uniqueDates === daysInYear(year);

const report = {
  schemaVersion: 2,
  build: 'roman-catholic-product-baseline-v1',
  generatedAt: new Date().toISOString(),
  year,
  churchId: 'roman-catholic',
  targetJurisdiction: 'pt',
  targetPublicLocales: publicLocales,
  sources: {
    generalRomanReference: {
      id: 'litcal-api',
      role: 'reference-engine',
      base: 'https://litcal.johnromanodorazio.com/api/v5',
      mirror: 'data/litcal-mirror/calendars/general',
    },
    portugalOfficial: {
      id: 'portugal-national-liturgy-secretariat',
      role: 'official-jurisdiction',
      page: 'https://www.liturgia.pt/agenda/',
      ics: 'https://www.liturgia.pt/agenda/agenda.ics',
    },
    spanishLocalization: {
      id: 'romcal-general-roman-es',
      role: 'B2-localization-crosscheck',
      repository: 'romcal/romcal',
      version: '3.0.0-dev.125',
      pinnedSourceCommit: '878e05a56909e3adf58a85d3b6f0e9ddba3e8c5b',
      calendarAuthority: false,
    },
  },
  calendarCoverage: {
    expectedDays: daysInYear(year),
    coveredDays: dates.length - emptyDates.length,
    emptyDates,
    falseEmptyCount: referenceEmptyDates.length,
    referenceEmptyDates,
    referenceEventCount: reference.length,
    primaryDays: daily.length - emptyDates.length,
  },
  localeSources: localePayloads,
  rawLabelCompleteness,
  dailyLocaleCompleteness,
  portugalOfficial: {
    available: portugal.available,
    reason: portugal.reason ?? null,
    eventCount: portugal.eventCount ?? 0,
    uniqueDates: portugal.uniqueDates ?? 0,
    coverageRatio: portugal.coverageRatio ?? 0,
  },
  spanishLocalization: {
    available: spanishRomcal.length > 0,
    eventCount: spanishRomcal.length,
    uniqueDates: new Set(spanishRomcal.map((event) => event.dateISO)).size,
  },
  productReadiness: {
    launchReady,
    withheldTransfers,
    blockers: [
      ...withheldTransfers.map(id => `Unverified source pair for ${id}`),
      ...(referenceEmptyDates.length ? [`${referenceEmptyDates.length} calendar day(s) have no reference event`] : []),
      ...(emptyDates.length ? [`${emptyDates.length} calendar day(s) have no projected primary`] : []),
      ...publicLocales.filter((locale) => dailyLocaleCompleteness[locale].completeness < 1).map((locale) => `${locale}: ${dailyLocaleCompleteness[locale].missingDates.length} public day label(s) missing`),
      ...(!portugal.available ? ['Portugal official ICS was not acquired in this build'] : []),
      ...(portugal.available && portugal.uniqueDates !== daysInYear(year) ? [`Portugal official ICS covers ${portugal.uniqueDates}/${daysInYear(year)} days`] : []),
    ],
  },
  daily,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  build: report.build,
  year,
  calendarCoverage: report.calendarCoverage,
  dailyLocaleCompleteness: report.dailyLocaleCompleteness,
  portugalOfficial: report.portugalOfficial,
  spanishLocalization: report.spanishLocalization,
  productReadiness: report.productReadiness,
}, null, 2));
