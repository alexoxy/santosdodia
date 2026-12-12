import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const agenda = fs.readFileSync(process.argv[2], 'utf8');
const decisions = JSON.parse(fs.readFileSync('data/portugal-proper-options-2026.json'));
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-options-'));
function build(ics) {
  const input = path.join(temporary, 'agenda.ics'), output = path.join(temporary, 'year.json');
  fs.writeFileSync(input, ics);
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs',
    '--year','2026','--portugal-ics',input,'--output',output]);
  const report = JSON.parse(fs.readFileSync(output));
  const missing = report.daily.filter(day => !day.primary).map(day => day.dateISO);
  assert.deepEqual(report.calendarCoverage.emptyDates, missing);
  assert.equal(report.calendarCoverage.coveredDays, report.daily.length - missing.length);
  assert.deepEqual(report.calendarCoverage.referenceEmptyDates, []);
  assert.equal(report.productReadiness.launchReady, false);
  return new Map(report.daily.map(row => [row.dateISO,row]));
}
try {
  const full = build(agenda);
  assert.equal(decisions.length,77);
  const directory = JSON.parse(fs.readFileSync('data/portugal-snl-directory-review-2026.json'));
  const missingAgenda = build('');
  const uids = new Set();
  const mandatoryUids = new Set();
  assert.equal(directory.length, 8);
  assert.equal(new Set(directory.map(row => row.canonicalEventId)).size, 8);
  for (const entry of directory) {
    const day = full.get(entry.dateISO);
    const projected = entry.rank === 'memorial' ? day.labels : day.alternatives[0].labels;
    for (const locale of ['en', 'es', 'fr', 'it']) {
      assert.deepEqual(projected[locale], entry.labels[locale]);
      assert.equal(projected[locale].translationStatus, 'editorial');
      assert.equal(projected[locale].directoryUrl, entry.sourceUrl);
    }
    const missing = missingAgenda.get(entry.dateISO);
    assert.equal(missing.primary, null);
    assert.deepEqual(missing.alternatives, []);
    if (entry.rank === 'memorial') {
      assert.equal(day.primary.canonicalEventId, entry.canonicalEventId);
      assert.equal(day.primary.grade, 'memorial');
      mandatoryUids.add(day.labels.pt.sourceUid);
      assert.equal(day.labels.pt.sourceRecordHash, entry.sourceRecordHash);
      assert.equal(day.labels.pt.directoryUrl, entry.sourceUrl);
      assert.deepEqual(day.alternatives, []);
      assert.equal(missing.withheldReason, 'proper-source-mismatch');
    } else {
      assert.equal(day.primary.canonicalEventId, entry.weekdayId);
      assert.equal(day.primary.grade, 'weekday');
      assert.equal(day.alternatives.length, 1);
      const [choice] = day.alternatives;
      assert.equal(choice.canonicalEventId, entry.canonicalEventId);
      assert.equal(choice.precedenceAction, 'offer-as-option');
      assert.equal(choice.portugueseLabel.sourceRecordHash, entry.sourceRecordHash);
      assert.notEqual(choice.portugueseLabel.label, day.labels.pt.label);
      assert.equal(missing.withheldReason, 'proper-options-source-mismatch');
      uids.add(choice.portugueseLabel.sourceUid);
    }
  }
  for (const decision of decisions) {
    const row = full.get(decision.dateISO);
    assert.equal(row.primary.canonicalEventId,decision.primaryId);
    assert.equal(row.primary.grade,'weekday');
    assert.ok(row.labels.pt?.label);
    assert.deepEqual(row.alternatives.map(x=>x.canonicalEventId).sort(),decision.choices.map(x=>x.canonicalEventId).sort());
    for (const option of row.alternatives) {
      const expected = decision.choices.find(x=>x.canonicalEventId===option.canonicalEventId);
      assert.equal(option.precedenceAction,'offer-as-option');
      assert.equal(option.portugueseLabel.sourceRecordHash,expected.sourceRecordHash);
      assert.equal(option.portugueseLabel.label,expected.labels.pt.label);
      assert.notEqual(option.portugueseLabel.label,row.labels.pt.label);
      uids.add(option.portugueseLabel.sourceUid);
    }
  }
  for (const [date,id,label] of [
    ['2026-02-03','rc:StAnsgar','S. Óscar, bispo'],
    ['2026-02-03','rc:StBlase','S. Brás, bispo e mártir'],
    ['2026-05-12','rc:StsNereusAchilleus','S. Nereu e S. Aquileu, mártires'],
    ['2026-08-13','rc:StsPontianHippolytus','S. Ponciano, papa, e S. Hipólito, presbítero, mártires'],
    ['2026-10-09','rc:StJohnHenryNewman','S. João Henrique Newman, presbítero e doutor da Igreja'],
  ]) assert.equal(full.get(date).alternatives.find(x=>x.canonicalEventId===id)?.portugueseLabel.label.toLowerCase(),label.toLowerCase());
  const newman = full.get('2026-10-09').alternatives.find(option => option.canonicalEventId === 'rc:StJohnHenryNewman');
  assert.equal(newman.spanishLabel.sourceEventId, 'StJohnHenryNewman');
  assert.equal(newman.spanishLabel.source, 'holy-see-calendar-authority');
  assert.equal(newman.spanishLabel.label, 'San Juan Enrique Newman, presbítero y doctor de la Iglesia');
  const changed = build(agenda.replace(/^UID:([^\r\n]+)/gm,(line,id) => (uids.has(id) || mandatoryUids.has(id))?'UID:changed-'+id:line));
  for (const [date,row] of full) {
    if (row.decisionId?.startsWith('pt-options-')) assert.equal(changed.get(date).withheldReason,'proper-options-source-mismatch');
    else if (mandatoryUids.has(row.labels?.pt?.sourceUid)) assert.equal(changed.get(date).withheldReason, 'proper-source-mismatch');
    else assert.deepEqual(changed.get(date),row);
  }
  console.log('National options, eight directory memorials, source drift, collective identities and Newman verified.');
} finally { fs.rmSync(temporary,{recursive:true,force:true}); }
