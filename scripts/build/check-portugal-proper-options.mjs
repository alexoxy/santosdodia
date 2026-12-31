import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const archive = fs.readFileSync(process.argv[2], 'utf8');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-options-'));
function build(ics, year) {
  const input = path.join(temp, 'agenda.ics');
  const output = path.join(temp, 'baseline.json');
  fs.writeFileSync(input, ics);
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs',
    '--portugal-ics', input, '--year', String(year), '--output', output]);
  return JSON.parse(fs.readFileSync(output)).daily;
}
const expected = [
  ['2026-05-12', 'rc:EasterWeekday6Tuesday', 'Terça-feira da semana VI',
    ['rc-pt:BlJoanPortugal', 'rc:StPancras', 'rc:StsNereusAchilleus']],
  ['2026-06-20', 'rc:OrdWeekday11Saturday', 'Sábado da semana XI',
    ['rc-pt:BlsSanchaMafaldaTeresa', 'rc:SatMemBVM4']],
];
try {
  const baseline = build(archive, 2026);
  for (const [date, id, label, options] of expected) {
    const day = baseline.find(row => row.dateISO === date);
    assert.equal(day.primary.canonicalEventId, id);
    assert.equal(day.labels.pt.label, label);
    assert.deepEqual(day.alternatives.map(row => row.canonicalEventId).sort(), options);
    for (const row of day.alternatives) {
      assert.equal(row.precedenceAction, 'offer-as-option');
      assert.equal(row.portugueseLabel.canonicalRank, 'optional-memorial');
      assert.ok(day.labels.pt.sourceRecordHashes.includes(row.portugueseLabel.sourceRecordHash));
    }
    const uid = 'UID:' + day.labels.pt.sourceUid;
    const damaged = archive.replace(uid, 'UID:changed-' + day.labels.pt.sourceUid);
    assert.notEqual(damaged, archive);
    const rejected = build(damaged, 2026);
    assert.equal(rejected.find(row => row.dateISO === date).withheldReason, 'proper-options-source-mismatch');
    assert.deepEqual(rejected.filter(row => row.dateISO !== date), baseline.filter(row => row.dateISO !== date));
  }
  assert.ok(build(archive, 2027).every(day => !day.decisionId?.startsWith('pt-options-2026')));
  console.log('Both weekdays, five national options, source drift and year isolation passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
