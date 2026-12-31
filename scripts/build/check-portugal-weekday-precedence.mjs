import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const archive = fs.readFileSync(process.argv[2], 'utf8');
const decisions = JSON.parse(fs.readFileSync('data/portugal-weekday-collisions-2026.json'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-weekdays-'));
function build(ics) {
  const input = path.join(temp, 'agenda.ics');
  const output = path.join(temp, 'baseline.json');
  fs.writeFileSync(input, ics);
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs',
    '--portugal-ics', input, '--year', '2026', '--output', output]);
  return new Map(JSON.parse(fs.readFileSync(output)).daily.map(row => [row.dateISO, row]));
}
try {
  const rows = build(archive);
  assert.equal(decisions.length, 14);
  const uids = new Set();
  for (const decision of decisions) {
    const row = rows.get(decision.dateISO);
    assert.equal(row.primary.canonicalEventId, decision.primaryId);
    assert.equal(row.primary.grade, 'weekday');
    if (decision.dateISO === '2026-09-12') {
      assert.equal(row.labels.pt.label, 'Sábado da semana XXIII');
      assert.equal(row.labels.es.label, 'Sábado de la 23.ª semana del tiempo ordinario');
      assert.equal(row.alternatives.length, 1);
      const [mary] = row.alternatives;
      assert.equal(mary.canonicalEventId, 'rc:HolyNameMary');
      assert.equal(mary.precedenceAction, 'offer-as-option');
      assert.equal(mary.portugueseLabel.sourceRecordHash, decision.sourceRecordHash);
      assert.deepEqual(row.referenceOnly, ['rc:SatMemBVM9']);
      uids.add(mary.portugueseLabel.sourceUid);
    } else {
      assert.equal(row.labels.pt.sourceRecordHash, decision.sourceRecordHash);
      assert.ok(row.alternatives.length > 0);
      assert.ok(row.alternatives.every(item => item.precedenceAction === 'offer-as-commemoration'));
      uids.add(row.labels.pt.sourceUid);
    }
  }
  assert.equal(uids.size, decisions.length);
  const changed = archive.replace(/^UID:([^\r\n]+)/gm, (line, id) => uids.has(id) ? 'UID:changed-' + id : line);
  const rejected = build(changed);
  for (const decision of decisions) {
    const row = rejected.get(decision.dateISO);
    assert.equal(row.withheldReason, 'weekday-source-mismatch');
    assert.equal(row.primary, null);
  }
  console.log('Verified 14 weekday choices and 14 altered source UIDs.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
