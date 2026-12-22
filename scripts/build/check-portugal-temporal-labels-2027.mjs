import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const source = fs.readFileSync(process.argv[2], 'utf8');
const records = JSON.parse(fs.readFileSync('data/portugal-snl-temporal-labels.json', 'utf8')).records
  .filter(row => row.dateISO.startsWith('2027-'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-2027-'));
function build(ics) {
  const input = path.join(temp, 'agenda.ics'), output = path.join(temp, 'result.json');
  fs.writeFileSync(input, ics);
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs',
    '--year', '2027', '--portugal-ics', input, '--output', output], { stdio: 'pipe' });
  return JSON.parse(fs.readFileSync(output, 'utf8'));
}
try {
  assert.ok(records.some(row => row.eventId === 'rc:GoodFri'));
  const baseline = build(source);
  const blocks = source.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g);
  let changed = source, ambiguous = source;
  for (const row of records) {
    const day = baseline.daily.find(x => x.dateISO === row.dateISO);
    assert.equal(day.primary.canonicalEventId, row.eventId);
    if (row.displayLabel) assert.ok(row.label.toLocaleLowerCase('pt').endsWith(row.displayLabel.toLocaleLowerCase('pt')));
    assert.equal(day.labels.pt.label, row.displayLabel ?? row.label);
    assert.equal(day.labels.pt.sourceRecordHash, row.sourceRecordHash);
    const matches = blocks.filter(b => b.split(/\r?\n/).includes('UID:' + row.sourceUid));
    assert.equal(matches.length, 1);
    const block = matches[0], altered = block.replace('UID:' + row.sourceUid, 'UID:changed-' + row.sourceUid);
    changed = changed.replace(block, altered);
    ambiguous = ambiguous.replace(block, block + '\r\n' + altered);
  }
  for (const input of [changed, ambiguous]) {
    const result = build(input);
    for (const row of records) assert.equal(result.daily.find(x => x.dateISO === row.dateISO).labels.pt, undefined);
    assert.equal(result.productReadiness.launchReady, false);
  }
  console.log(records.length + ' Portuguese identities and titles verified, including changed and ambiguous source controls.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
