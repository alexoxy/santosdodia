#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import memorials from '../../data/portugal-snl-directory-review-2026.json' with { type: 'json' };

import bethany from '../../data/portugal-bethany-memorial.json' with { type: 'json' };

const PUBLIC_LOCALES = ['en','pt','es','fr','it'];

function argument(name, fallback = null) { const index = process.argv.indexOf(name); return index >= 0 ? process.argv[index + 1] : fallback; }
function text(value) { return String(value ?? '').normalize('NFC').trim(); }
function hash(value) { return createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex'); }
function sql(value) { if (value === null || value === undefined) return 'NULL'; if (typeof value === 'number') return String(value); return `'${String(value).replaceAll("'", "''")}'`; }
function category(value) { return ['saint','feast','marian','apostle','martyr','fast'].includes(value) ? value : 'feast'; }
function sourceUrl(sourceId) {
  if (sourceId === 'portugal-national-liturgy-secretariat') return 'https://www.liturgia.pt/agenda/agenda.ics';
  if (sourceId === 'romcal-general-roman-es') return 'https://github.com/romcal/romcal';
  if (sourceId === 'litcal-api') return 'https://litcal.johnromanodorazio.com/api/v5';
  if (sourceId === 'holy-see-calendar-authority') return 'https://www.vatican.va/';
  if (sourceId === 'santosdia-reviewed-calendar-localization') return 'https://www.santosdodia.com/';
  return '';
}
function occurrenceId(item) { return `rc-pt-v2-${item.dateISO}-${hash(item.sourceOccurrenceId).slice(0, 16)}`; }

// A cached overlay may predate the correction in the annual builder.
function validateNationalMemorials(occurrences, withheld = false) {
  for (const binding of memorials) {
    let matches = 0;
    for (const row of occurrences) {
      const knownSource = row.sourceOccurrenceId === binding.sourceOccurrenceId ||
        row.source?.sourceRecordHash === binding.sourceRecordHash;
      const sameDay = row.dateISO === binding.dateISO;
      const sameEvent = row.canonicalEventId === binding.canonicalEventId;
      const inheritedWeekday = sameDay && row.canonicalEventId === binding.weekdayId &&
        row.rank !== 'weekday';
      if (!knownSource && !(sameDay && sameEvent) && !inheritedWeekday) continue;
      if (!sameDay || !sameEvent || row.rank !== binding.rank || row.category !== binding.category ||
          row.sourceOccurrenceId !== binding.sourceOccurrenceId ||
          row.source?.sourceRecordHash !== binding.sourceRecordHash ||
          row.source?.id !== 'portugal-national-liturgy-secretariat' ||
          row.labels?.pt?.label !== binding.labels.pt.label ||
          row.labels.pt.source !== binding.labels.pt.source ||
          row.decisionId !== binding.decisionId || row.generalRomanBinding != null) {
        throw new Error('Invalid national memorial binding for ' + binding.dateISO + ': ' + binding.canonicalEventId);
      }
      matches += 1;
      for (const locale of ['en', 'es', 'fr', 'it']) {
        const label = row.labels?.[locale];
        const proposal = binding.labels[locale];
        if (withheld && label?.translationStatus === 'editorial' &&
            label.source === proposal.source && label.label === proposal.label &&
            label.sourceLocale === proposal.sourceLocale && label.directoryUrl === binding.sourceUrl && !label.sourceEventId) continue;
        if (withheld) throw new Error('Unverified change to editorial label for ' + binding.canonicalEventId);
        const reviewed = label?.source === 'santosdia-reviewed-calendar-localization' &&
          label.translationStatus === 'reviewed' && label.sourceLocale === 'pt';
        const authoritative = label?.source === 'holy-see-calendar-authority' &&
          label.translationStatus === 'source' && label.sourceEventId === binding.canonicalEventId &&
          Boolean(text(label.sourceUrl));
        if ((!reviewed && !authoritative) || (label.sourceEventId && label.sourceEventId !== binding.canonicalEventId)) {
          throw new Error('Missing reviewed national memorial label for ' + binding.canonicalEventId + ' in ' + locale);
        }
      }
    }
    if (matches !== 1) throw new Error('Expected one national memorial for ' + binding.canonicalEventId + ', found ' + matches);
  }
}

// A review snapshot keeps original attribution and cannot enter the publishable SQL path.
function buildWithheldReview(report, generatedAt) {
  const rows = report?.occurrences;
  if (report?.schema !== 'portugal-2026-editorial-review' || report.year !== 2026 ||
      report.jurisdiction !== 'pt' || report.productionWriteAllowed !== false ||
      report.stagingReady !== false || report.reviewStatus !== 'pending' ||
      !Array.isArray(rows) || rows.length !== 392) throw new Error('Invalid withheld Portugal review package.');
  validateNationalMemorials(rows, true);
  const collective = bethany.find(row => row.dateISO === '2026-07-29');
  const group = rows.find(row => row.sourceOccurrenceId === collective.sourceOccurrenceId);
  if (group?.observanceId !== collective.observanceId || group.canonicalEventId !== collective.canonicalEventId ||
      group.dateISO !== collective.dateISO || group.source?.sourceRecordHash !== collective.sourceRecordHash ||
      group.decisionId !== collective.decisionId || group.rank !== collective.rank ||
      !PUBLIC_LOCALES.every(locale => group.labels?.[locale]?.label === collective.labels[locale].label &&
        group.labels[locale].translationStatus === collective.labels[locale].translationStatus &&
        group.labels[locale].source === collective.labels[locale].source &&
        group.labels[locale].sourceUrl === collective.labels[locale].sourceUrl)) throw new Error('Missing collective Bethany review.');
  const weekdays = rows.filter(row => row.source?.type === 'derived-rule');
  const optional = memorials.filter(row => row.rank === 'optional-memorial');
  if (weekdays.length !== optional.length) throw new Error('Unexpected number of derived weekdays.');
  for (const binding of optional) {
    const row = weekdays.find(day => day.dateISO === binding.dateISO);
    const pt = row?.labels?.pt;
    const memorial = rows.find(item => item.sourceOccurrenceId === binding.sourceOccurrenceId);
    if (row?.canonicalEventId !== binding.weekdayId || row.rank !== 'weekday' ||
        row.sourceOccurrenceId !== 'santosdia-rule-pt-' + row.dateISO + '-' + binding.weekdayId ||
        row.decisionId !== 'pt-options-' + row.dateISO ||
        row.source.agendaRecordHash !== binding.sourceRecordHash ||
        pt?.sourceUid !== binding.weekdaySource.uid || pt.sourceUid !== memorial.sourceUid ||
        pt.label !== binding.weekdaySource.summary || pt.source !== 'portugal-national-liturgy-secretariat' ||
        pt.sourceUrl !== sourceUrl(pt.source) || pt.sourceRecordHashes?.length !== 1 ||
        pt.sourceRecordHashes[0] !== binding.sourceRecordHash ||
        row.source.precedenceSourceIds?.length !== 2 ||
        !['snl-portugal-precedence-table', 'holy-see-girm-choice-of-mass-355'].every(id => row.source.precedenceSourceIds?.includes(id))) {
      throw new Error('Invalid derived weekday for ' + binding.dateISO);
    }
  }
  const packageId = hash(report);
  const days = new Set(), ids = new Set(), pairs = new Set();
  const statements = [
    'CREATE TABLE IF NOT EXISTS portugal_review_occurrences (package_id TEXT NOT NULL, source_id TEXT NOT NULL, date_iso TEXT NOT NULL, canonical_id TEXT NOT NULL, occurrence_json TEXT NOT NULL, PRIMARY KEY(package_id,source_id), UNIQUE(package_id,date_iso,canonical_id));',
    'CREATE TABLE IF NOT EXISTS portugal_review_labels (package_id TEXT NOT NULL, source_id TEXT NOT NULL, locale TEXT NOT NULL, label_json TEXT NOT NULL, PRIMARY KEY(package_id,source_id,locale), FOREIGN KEY(package_id,source_id) REFERENCES portugal_review_occurrences(package_id,source_id));',
  ];
  let editorialLabels = 0;
  for (const row of rows) {
    const { dateISO, canonicalEventId, sourceOccurrenceId, labels, ...facts } = row;
    const parsedDate = new Date(dateISO + 'T00:00:00Z');
    const pair = dateISO + '|' + canonicalEventId;
    if (!/^2026-\d{2}-\d{2}$/u.test(dateISO) || !Number.isFinite(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== dateISO || row.publicationAllowed !== false ||
        !text(canonicalEventId) || !text(sourceOccurrenceId) || ids.has(sourceOccurrenceId) || pairs.has(pair)) {
      throw new Error('Invalid review identity or date: ' + pair);
    }
    if (row.source?.type !== 'derived-rule' && (row.source?.id !== 'portugal-national-liturgy-secretariat' ||
        row.source.occurrenceAssertion !== true || !/^[a-f0-9]{64}$/u.test(row.source.sourceRecordHash))) {
      throw new Error('Missing SNL occurrence assertion: ' + pair);
    }
    days.add(dateISO); ids.add(sourceOccurrenceId); pairs.add(pair);
    statements.push('INSERT INTO portugal_review_occurrences VALUES (' +
      [packageId,sourceOccurrenceId,dateISO,canonicalEventId,JSON.stringify(facts)].map(sql).join(',') + ') ON CONFLICT(package_id,source_id) DO NOTHING;');
    for (const locale of PUBLIC_LOCALES) {
      const label = labels?.[locale];
      if (!text(label?.label) || !text(label.source) ||
          (!['source','editorial','reviewed'].includes(label.translationStatus) &&
           !(row.source?.type === 'derived-rule' && label.translationStatus == null))) throw new Error('Missing review label: ' + pair + '/' + locale);
      if (label.translationStatus === 'editorial') editorialLabels++;
      statements.push('INSERT INTO portugal_review_labels VALUES (' +
        [packageId,sourceOccurrenceId,locale,JSON.stringify(label)].map(sql).join(',') + ') ON CONFLICT(package_id,source_id,locale) DO NOTHING;');
    }
  }
  if (days.size !== 365) throw new Error('Incomplete review calendar.');
  return { sql: statements.join('\n') + '\n', manifest: { release: 'portugal-2026-editorial-review', generatedAt,
    publicationStatus: 'withheld', expectedOccurrences: rows.length, expectedDays: days.size,
    expectedLabels: rows.length * PUBLIC_LOCALES.length, editorialLabels, derivedWeekdays: weekdays.length,
    reportDigest: packageId, safety: { stagingOnly: true, productionApproved: false } } };
}

export function buildPortugalD1ReleaseV2({ report, dropboxManifestPath, publicationStatus = 'publishable', generatedAt = new Date().toISOString() }) {
  if (publicationStatus === 'withheld') return buildWithheldReview(report, generatedAt);
  if (publicationStatus !== 'publishable') throw new Error('Portugal v2 D1 package is staging-only until a separate production approval gate exists.');
  if (!text(dropboxManifestPath).startsWith('/Santos do Dia/02_Dados_Eclesiasticos/')) throw new Error('Dropbox manifest path is outside the canonical ecclesiastical root.');
  if (report?.build !== 'roman-catholic-pt-overlay-v2' || report?.productReadiness?.stagingReady !== true || report?.productionWriteAllowed !== false || report?.productReadiness?.productionApproved !== false) throw new Error('Input is not a staging-ready Portugal overlay v2 build with production still gated.');
  if (report.year !== 2026) throw new Error('The 2026 Portugal v2 release requires report year 2026.');
  if (report?.calendarCoverage?.occurrences !== 389 || report?.calendarCoverage?.coveredDays !== 365 || report?.productReadiness?.labelCount !== 1945) throw new Error('Portugal v2 release requires exactly 389 observances, 365 days and 1,945 labels.');
  for (const locale of PUBLIC_LOCALES) if (report?.localeCompleteness?.[locale]?.completeness !== 1) throw new Error(`Locale ${locale} is incomplete.`);
  const occurrences = Array.isArray(report.occurrences) ? report.occurrences : [];
  if (occurrences.length !== 389) throw new Error(`Expected 389 occurrence rows, found ${occurrences.length}.`);
  validateNationalMemorials(occurrences);
  const pairSet = new Set(occurrences.map((item) => `${text(item.dateISO)}|${text(item.canonicalEventId)}`));
  if (pairSet.size !== occurrences.length) throw new Error('Portugal v2 contains duplicate date/canonical-event pairs.');
  if (new Set(occurrences.map((item) => text(item.dateISO))).size !== 365) throw new Error('Portugal v2 does not cover 365 unique days.');

  const sources = [
    { id:'portugal-national-liturgy-secretariat', name:'Secretariado Nacional de Liturgia — Agenda Litúrgica', url:'https://www.liturgia.pt/agenda/', host:'www.liturgia.pt', authority:'official-jurisdiction', jurisdiction:"'pt'", usage:'Official Portugal occurrence dates, ranks and Portuguese labels after reviewed canonical binding.', copyright:'Structured calendar facts and short labels only.' },
    { id:'litcal-api', name:'LitCal API', url:'https://litcal.johnromanodorazio.com/api/v5', host:'litcal.johnromanodorazio.com', authority:'reference-engine', jurisdiction:'NULL', usage:'General Roman identity-linked English, French and Italian labels only in this Portugal v2 release.', copyright:'No substantial editorial text copied.' },
    { id:'romcal-general-roman-es', name:'Romcal General Roman Spanish locale', url:'https://github.com/romcal/romcal', host:'github.com', authority:'reference-directory', jurisdiction:'NULL', usage:'Spanish General Roman localization by event identity; never Portugal calendar authority.', copyright:'MIT-licensed localization data; attribution retained.' },
    { id:'holy-see-calendar-authority', name:'Holy See — General Roman Calendar authority', url:'https://www.vatican.va/', host:'www.vatican.va', authority:'official-universal', jurisdiction:'NULL', usage:'Higher-authority General Roman decrees used only when an operational mirror is stale or incomplete.', copyright:'Normative calendar facts and official short celebration names only.' },
    { id:'santosdia-reviewed-calendar-localization', name:'Santos do Dia reviewed calendar localization', url:'https://www.santosdodia.com/', host:'www.santosdodia.com', authority:'reviewed-editorial', jurisdiction:"'pt'", usage:'Human-reviewed localization for Portugal-specific canonical observances and explicit label-only identity bridges.', copyright:'Original reviewed localization produced for Santos do Dia.' },
  ];
  const knownSourceIds = new Set(sources.map((source) => source.id));
  const releaseDigest = hash(occurrences.map((item) => ({ sourceOccurrenceId:item.sourceOccurrenceId, dateISO:item.dateISO, canonicalEventId:item.canonicalEventId, rank:item.rank, labels:item.labels, decisionId:item.decisionId })));
  const runId = `product-build:roman-catholic:pt:${report.year}:v2:${releaseDigest.slice(0, 16)}`;
  const validationReportPath = dropboxManifestPath.replace(/manifest\.json$/u, 'validation.json');
  const statements = [
    'PRAGMA foreign_keys = ON;',
    `INSERT INTO churches (id,family,tradition,canonical_name,canonical_url,active,first_seen_at,last_verified_at) VALUES ('roman-catholic','catholic','roman-catholic','Roman Catholic Church','https://www.vatican.va/',1,${sql(generatedAt)},${sql(generatedAt)}) ON CONFLICT(id) DO UPDATE SET family=excluded.family,tradition=excluded.tradition,canonical_name=excluded.canonical_name,canonical_url=excluded.canonical_url,active=1,last_verified_at=excluded.last_verified_at;`,
    `INSERT INTO jurisdictions (id,church_id,level,canonical_name,country_code,official_url,first_seen_at,last_verified_at) VALUES ('pt','roman-catholic','national-calendar','Portugal','PT','https://www.liturgia.pt/agenda/',${sql(generatedAt)},${sql(generatedAt)}) ON CONFLICT(id) DO UPDATE SET church_id=excluded.church_id,level=excluded.level,canonical_name=excluded.canonical_name,country_code=excluded.country_code,official_url=excluded.official_url,last_verified_at=excluded.last_verified_at;`,
  ];
  for (const source of sources) {
    statements.push(`INSERT INTO source_registry (id,name,base_url,host,authority,adapter,usage_policy,copyright_policy,refresh_hours,requests_per_second,active,updated_at) VALUES (${sql(source.id)},${sql(source.name)},${sql(source.url)},${sql(source.host)},${sql(source.authority)},'product-build-roman-catholic-pt-v2',${sql(source.usage)},${sql(source.copyright)},168,0.25,1,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET name=excluded.name,base_url=excluded.base_url,host=excluded.host,authority=excluded.authority,adapter=excluded.adapter,usage_policy=excluded.usage_policy,copyright_policy=excluded.copyright_policy,active=1,updated_at=CURRENT_TIMESTAMP;`);
    statements.push(`INSERT INTO calendar_sources (id,church_id,jurisdiction_id,usage_policy,copyright_policy,active) VALUES (${sql(source.id)},'roman-catholic',${source.jurisdiction},${sql(source.usage)},${sql(source.copyright)},1) ON CONFLICT(id) DO UPDATE SET church_id=excluded.church_id,jurisdiction_id=excluded.jurisdiction_id,usage_policy=excluded.usage_policy,copyright_policy=excluded.copyright_policy,active=1;`);
  }
  statements.push(`INSERT INTO calendar_import_runs (id,created_at,retrieved_at,dropbox_manifest_path,manifest_sha256,status,validation_report_path) VALUES (${sql(runId)},${sql(generatedAt)},${sql(generatedAt)},${sql(dropboxManifestPath)},${sql(hash(report))},'validated',${sql(validationReportPath)}) ON CONFLICT(id) DO UPDATE SET retrieved_at=excluded.retrieved_at,dropbox_manifest_path=excluded.dropbox_manifest_path,manifest_sha256=excluded.manifest_sha256,status='validated',validation_report_path=excluded.validation_report_path;`);
  statements.push(`INSERT INTO jurisdiction_calendar_policies (id,church_id,jurisdiction_id,engine_id,fixed_date_policy,calendar_system,effective_from,effective_to,source_id,validation_status) VALUES ('roman-catholic-pt-2026-v2','roman-catholic','pt','snl-portugal-reviewed-overlay-v2','general-roman-plus-reviewed-portugal-overlay','gregorian','2026-01-01','2026-12-31','portugal-national-liturgy-secretariat','cross-checked') ON CONFLICT(id) DO UPDATE SET engine_id=excluded.engine_id,fixed_date_policy=excluded.fixed_date_policy,calendar_system=excluded.calendar_system,effective_from=excluded.effective_from,effective_to=excluded.effective_to,source_id=excluded.source_id,validation_status=excluded.validation_status;`);
  statements.push(`DELETE FROM source_assertions WHERE subject_type='calendar-occurrence' AND subject_id IN (SELECT id FROM calendar_occurrences WHERE church_id='roman-catholic' AND jurisdiction_id='pt' AND date_iso BETWEEN '2026-01-01' AND '2026-12-31');`);
  statements.push(`DELETE FROM calendar_occurrences WHERE church_id='roman-catholic' AND jurisdiction_id='pt' AND date_iso BETWEEN '2026-01-01' AND '2026-12-31';`);

  const usedOccurrenceIds = new Set(); let labelAssertions = 0; let snlAssertions = 0;
  for (const item of occurrences) {
    const dateISO = text(item.dateISO); const canonicalEventId = text(item.canonicalEventId);
    const civilDate = new Date(dateISO + 'T00:00:00Z');
    if (!/^2026-\d{2}-\d{2}$/u.test(dateISO) || !Number.isFinite(civilDate.getTime()) || civilDate.toISOString().slice(0, 10) !== dateISO || !canonicalEventId || !text(item.sourceOccurrenceId)) throw new Error(`Invalid v2 occurrence ${canonicalEventId || item.sourceOccurrenceId || 'unknown'}.`);
    const id = occurrenceId(item); if (usedOccurrenceIds.has(id)) throw new Error(`Duplicate generated occurrence id ${id}.`); usedOccurrenceIds.add(id);
    statements.push(`INSERT INTO calendar_observances (id,church_id,canonical_key,category,active,created_at,updated_at) VALUES (${sql(canonicalEventId)},'roman-catholic',${sql(canonicalEventId)},${sql(category(item.category))},1,${sql(generatedAt)},${sql(generatedAt)}) ON CONFLICT(id) DO UPDATE SET church_id=excluded.church_id,canonical_key=excluded.canonical_key,category=excluded.category,active=1,updated_at=excluded.updated_at;`);
    statements.push(`INSERT INTO calendar_occurrences (id,import_run_id,church_id,jurisdiction_id,canonical_event_id,date_iso,native_calendar_system,native_year,rank_code,validation_status,publication_status,created_at,updated_at) VALUES (${sql(id)},${sql(runId)},'roman-catholic','pt',${sql(canonicalEventId)},${sql(dateISO)},'gregorian',2026,${sql(text(item.rank) || null)},'cross-checked',${sql(publicationStatus)},${sql(generatedAt)},${sql(generatedAt)});`);
    if (item?.source?.occurrenceAssertion !== true || !text(item?.source?.sourceRecordHash)) throw new Error(`${canonicalEventId} lacks exact SNL occurrence provenance.`);
    const assertionHash = text(item.source.sourceRecordHash); const assertionId = hash(`${id}|portugal-national-liturgy-secretariat|${assertionHash}`);
    statements.push(`INSERT INTO calendar_occurrence_assertions (id,occurrence_id,source_id,asserted_date_iso,source_record_url,source_record_hash,observed_at,validation_status) VALUES (${sql(assertionId)},${sql(id)},'portugal-national-liturgy-secretariat',${sql(dateISO)},'https://www.liturgia.pt/agenda/agenda.ics',${sql(assertionHash)},${sql(generatedAt)},'cross-checked');`); snlAssertions += 1;
    for (const locale of PUBLIC_LOCALES) {
      const labelInfo = item.labels?.[locale]; const label = text(labelInfo?.label); const sourceId = text(labelInfo?.source); const translationStatus = text(labelInfo?.translationStatus);
      if (!label || !sourceId || !knownSourceIds.has(sourceId) || !['source','reviewed'].includes(translationStatus)) throw new Error(`${canonicalEventId} is missing validated ${locale} label provenance.`);
      const claimSourceUrl = text(labelInfo?.sourceUrl) || sourceUrl(sourceId); if (!claimSourceUrl) throw new Error(`${canonicalEventId} ${locale} label source URL is missing.`);
      statements.push(`INSERT INTO calendar_occurrence_labels (occurrence_id,locale,name,description,translation_status,source_locale) VALUES (${sql(id)},${sql(locale)},${sql(label)},NULL,${sql(translationStatus)},${sql(text(labelInfo?.sourceLocale) || locale)});`);
      const claimId = hash(`${id}|label.${locale}|${sourceId}|${label}`);
      statements.push(`INSERT INTO source_assertions (id,subject_type,subject_id,field,value_json,source_id,source_url,observed_at,content_hash,confidence) VALUES (${sql(claimId)},'calendar-occurrence',${sql(id)},${sql(`label.${locale}`)},${sql(JSON.stringify(label))},${sql(sourceId)},${sql(claimSourceUrl)},${sql(generatedAt)},${sql(hash(label))},${sql(translationStatus === 'reviewed' ? 'reviewed' : 'cross-checked')}) ON CONFLICT(id) DO UPDATE SET value_json=excluded.value_json,source_id=excluded.source_id,source_url=excluded.source_url,observed_at=excluded.observed_at,content_hash=excluded.content_hash,confidence=excluded.confidence;`); labelAssertions += 1;
    }
  }

  const manifest = {
    schemaVersion:3, release:'roman-catholic-pt-2026-v2', runId, generatedAt, sourceBuild:report.build, sourceBuildDigest:releaseDigest, publicationStatus, churchId:'roman-catholic', jurisdictionId:'pt', year:2026,
    expectedOccurrences:occurrences.length, expectedDays:365, expectedLabels:occurrences.length * PUBLIC_LOCALES.length, expectedCalendarAssertions:snlAssertions, expectedLabelAssertions:labelAssertions, publicLocales:PUBLIC_LOCALES, dropboxManifestPath, validationReportPath,
    sources:sources.map(({id,name,url,authority,usage}) => ({id,name,url,authority,usage})),
    provenancePolicy:{ portugalDateAuthority:'portugal-national-liturgy-secretariat', labelSourceIsNotCalendarIdentity:true, generalRomanAndRomcalNeverAssertTransferredPortugalDates:true, firstEventByCivilDateMatchingForbidden:true, portugalSpecificLocalizationMustBeReviewed:true, higherAuthorityLabelSourceUrlsPreserved:true },
    replacementPolicy:{ scope:'roman-catholic/pt/2026 only', stagingSliceReplacement:true, sharedCanonicalObservancesRetained:true },
    safety:{ automaticFutureProductionWrites:false, productionApproved:false, generatedFromExactApprovedOverlayOnly:true, descriptionsCopied:false, validationStatus:'cross-checked', d1ImportCompatible:true, stagingOnly:true },
  };
  return { sql:`${statements.join('\n')}\n`, manifest };
}

function main() {
  const inputPath = argument('--input'); const sqlPath = argument('--sql'); const manifestPath = argument('--manifest'); const dropboxManifestPath = argument('--dropbox-manifest-path'); const publicationStatus = argument('--publication-status','publishable');
  if (!inputPath || !sqlPath || !manifestPath || !dropboxManifestPath) throw new Error('Usage: --input <build.json> --sql <release.sql> --manifest <manifest.json> --dropbox-manifest-path <path> [--publication-status publishable|withheld]');
  const report = JSON.parse(fs.readFileSync(path.resolve(inputPath),'utf8')); const result = buildPortugalD1ReleaseV2({ report, dropboxManifestPath, publicationStatus });
  fs.mkdirSync(path.dirname(path.resolve(sqlPath)), { recursive:true }); fs.mkdirSync(path.dirname(path.resolve(manifestPath)), { recursive:true }); fs.writeFileSync(path.resolve(sqlPath), result.sql, 'utf8'); fs.writeFileSync(path.resolve(manifestPath), `${JSON.stringify(result.manifest,null,2)}\n`, 'utf8');
  console.log(JSON.stringify({ release:result.manifest.release, runId:result.manifest.runId, occurrences:result.manifest.expectedOccurrences, days:result.manifest.expectedDays, labels:result.manifest.expectedLabels, calendarAssertions:result.manifest.expectedCalendarAssertions, labelAssertions:result.manifest.expectedLabelAssertions, publicationStatus }, null, 2));
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) { try { main(); } catch (error) { console.error(error); process.exit(1); } }
