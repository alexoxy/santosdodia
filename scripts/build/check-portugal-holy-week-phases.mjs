import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const archive = fs.readFileSync(process.argv[2], 'utf8');
const records = JSON.parse(fs.readFileSync('data/portugal-holy-week-phases-2027.json', 'utf8'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-holy-week-'));
function build(ics) {
  const input = path.join(temp, 'agenda.ics'), output = path.join(temp, 'result.json');
  fs.writeFileSync(input, ics);
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs', '--year', '2027',
    '--portugal-ics', input, '--output', output], { stdio: 'pipe' });
  return JSON.parse(fs.readFileSync(output)).daily;
}
try {
  const complete = build(archive);
  for (const row of records) {
    const day = complete.find(item => item.dateISO === row.dateISO);
    assert.equal(day.primary.canonicalEventId, row.canonicalEventId);
    assert.equal(day.labels.pt.label, row.day.pt);
    assert.equal(day.eveningCelebration.pt, row.evening.pt);
    assert.equal(day.eveningCelebration.publicationStatus, 'withheld');
    assert.deepEqual(day.alternatives, []);
    const blocks = archive.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g).filter(block =>
      block.split(/\r?\n/).includes('DTSTART;VALUE=DATE:' + row.dateISO.replaceAll('-', '')));
    assert.equal(blocks.length, new Set([row.day.sourceUid, row.evening.sourceUid]).size);
    for (const block of blocks) {
      for (const replacement of ['', block.replace(/^UID:/m, 'UID:changed-'), block + '\r\n' + block]) {
        const result = build(archive.replace(block, replacement)).find(item => item.dateISO === row.dateISO);
        assert.equal(result.withheldReason, 'holy-week-source-mismatch');
        assert.equal(result.primary, null);
        assert.equal(result.eveningCelebration, undefined);
      }
    }
  }
  assert.equal(complete.find(day => day.dateISO === '2027-03-28').primary.canonicalEventId, 'rc:Easter');
  console.log('Day and evening sections verified, including nine missing, altered and duplicate source controls.');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
