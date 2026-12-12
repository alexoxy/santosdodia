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
  const memorialDates = ['01-10', '02-04', '06-10', '07-17', '08-17', '10-27', '11-06', '12-05']
    .map(monthDay => '2026-' + monthDay);
  const missingAgenda = build('');
  for (const date of memorialDates) {
    const day = full.get(date);
    assert.equal(day.withheldReason, 'national-memorial-review');
    assert.equal(day.primary, null);
    assert.deepEqual(day.alternatives, []);
    assert.deepEqual(day.labels, {});
    assert.equal(missingAgenda.get(date).withheldReason, 'national-memorial-source-mismatch');
  }
  for (const [date, expected] of [
    ['2026-01-03', 'Sábado del tiempo de Navidad'],
    ['2026-01-07', 'Miércoles después de la Epifanía'],
    ['2026-02-03', 'Martes de la 4.ª semana del tiempo ordinario'],
    ['2026-05-12', 'Martes de la 6.ª semana de Pascua'],
    ['2026-12-09', 'Miércoles de la 2.ª semana de Adviento'],
  ]) {
    const day = full.get(date);
    assert.equal(day.labels.es.label, expected);
    assert.equal(day.labels.es.sourceEventId, day.primary.id);
    assert.deepEqual(day.labels.es.sourceRecordHashes, day.labels.pt.sourceRecordHashes);
    assert.equal(missingAgenda.get(date).labels.es, undefined);
  }
  const siblings = full.get('2026-07-29');
  assert.equal(siblings.primary.canonicalEventId, 'rc:StMartha');
  assert.equal(siblings.primary.observanceId, 'observance:martha-mary-lazarus:roman-catholic');
  assert.equal(siblings.primary.name, 'Saints Martha, Mary and Lazarus');
  assert.equal(siblings.labels.es.label, 'Santos Marta, María y Lázaro');
  const uids = new Set();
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
  const changed = build(agenda.replace(/^UID:([^\r\n]+)/gm,(line,id) => uids.has(id)?'UID:changed-'+id:line));
  for (const [date,row] of full) {
    if (row.decisionId?.startsWith('pt-options-')) assert.equal(changed.get(date).withheldReason,'proper-options-source-mismatch');
    else assert.deepEqual(changed.get(date),row);
  }
  console.log('77 dates, all options, source drift, collective identities and Newman verified.');
} finally { fs.rmSync(temporary,{recursive:true,force:true}); }
