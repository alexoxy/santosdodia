import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const archive = fs.readFileSync(process.argv[2], 'utf8');
const records = JSON.parse(fs.readFileSync('data/portugal-proper-principal-2026.json'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-proper-'));
function build(ics, year) {
  const input = path.join(temp, 'agenda.ics');
  const output = path.join(temp, 'baseline.json');
  fs.writeFileSync(input, ics);
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs',
    '--portugal-ics', input, '--year', String(year), '--output', output]);
  return JSON.parse(fs.readFileSync(output)).daily;
}
try {
  assert.deepEqual(records.map(r => [r.dateISO, r.canonicalEventId, r.rank]), [
    ['2026-02-07', 'rc-pt:FiveWoundsLord', 'feast'],
    ['2026-07-18', 'rc-pt:StBartholomewMartyrs', 'memorial'],
  ]);
  const baseline = build(archive, 2026);
  for (const record of records) {
    const day = baseline.find(row => row.dateISO === record.dateISO);
    assert.equal(day.primary.canonicalEventId, record.canonicalEventId);
    assert.equal(day.primary.grade, record.rank);
    assert.deepEqual(day.alternatives, []);
    for (const [locale, evidence] of Object.entries(record.labels)) assert.equal(day.labels[locale].label, evidence.label);
    assert.equal(day.labels.pt.sourceRecordHash, record.sourceRecordHash);
    const line = 'UID:' + day.labels.pt.sourceUid;
    const damaged = archive.replace(line, 'UID:changed-' + day.labels.pt.sourceUid);
    assert.notEqual(damaged, archive);
    const tested = build(damaged, 2026);
    assert.equal(tested.find(row => row.dateISO === record.dateISO).withheldReason, 'proper-source-mismatch');
    assert.equal(tested.find(row => row.dateISO === record.dateISO).primary, null);
    assert.deepEqual(tested.filter(row => row.dateISO !== record.dateISO), baseline.filter(row => row.dateISO !== record.dateISO));
  }
  assert.ok(build(archive, 2027).every(day => !records.some(row => row.decisionId === day.decisionId)));
  for (const year of [2026, 2027]) {
    const date = year + '-07-29';
    const day = build(archive, year).find(row => row.dateISO === date);
    assert.equal(day.primary.observanceId, 'observance:martha-mary-lazarus:roman-catholic');
    assert.equal(day.primary.canonicalEventId, 'rc:StMartha');
    assert.equal(day.labels.es.label, 'Santos Marta, María y Lázaro');
    assert.equal(day.labels.pt.label, 'Santos Marta, Maria e Lázaro');
    const changed = archive.replace('UID:' + day.labels.pt.sourceUid, 'UID:changed-' + day.labels.pt.sourceUid);
    assert.notEqual(changed, archive);
    assert.equal(build(changed, year).find(row => row.dateISO === date).withheldReason, 'proper-source-mismatch');
  }
  console.log('Reviewed national and collective observances, source drift and year isolation passed.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
