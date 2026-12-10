import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const input = process.argv[2];
if (!input) throw new Error('Expected archived SNL agenda.ics');
const source = fs.readFileSync(input, 'utf8');
const plan = JSON.parse(fs.readFileSync('data/portugal-approved-transfer-days.json', 'utf8'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-transfer-'));
function build(ics, year) {
  const file = path.join(temp, 'agenda.ics'), output = path.join(temp, 'daily.json');
  fs.writeFileSync(file, ics);
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs', '--portugal-ics', file,
    '--year', String(year), '--output', output], { stdio: 'pipe' });
  return JSON.parse(fs.readFileSync(output, 'utf8'));
}
try {
  const full = build(source, plan.year);
  assert.deepEqual(full.productReadiness.withheldTransfers, []);
  const rows = new Map(full.daily.map(day => [day.dateISO, day]));
  for (const pair of plan.pairs) {
    for (const side of pair.days) {
      const row = rows.get(side.dateISO);
      assert.equal(row.primary.canonicalEventId, side.canonicalEventId);
      assert.equal(row.primary.grade, side.rank);
      assert.equal(row.labels.pt.sourceRecordHash, side.sourceRecordHash);
      for (const [locale, evidence] of Object.entries(side.labels)) {
        assert.equal(row.labels[locale].label, evidence.label);
        assert.equal(row.labels[locale].source, evidence.source);
      }
      const blocks = source.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g);
      const hits = blocks.filter(b => b.split(/\r?\n/).some(l => /^DTSTART(?:;[^:]*)?:/.test(l)
        && l.split(':').at(-1).startsWith(side.dateISO.replaceAll('-', ''))));
      assert.equal(hits.length, 1);
      const changed = source.replace(hits[0], hits[0].replace(/^UID:/m, 'UID:changed-'));
      assert.notEqual(changed, source);
      const result = build(changed, plan.year);
      assert.deepEqual(result.productReadiness.withheldTransfers, [pair.decisionId]);
      for (const item of pair.days) {
        const withheld = result.daily.find(day => day.dateISO === item.dateISO);
        assert.equal(withheld.primary, null);
        assert.deepEqual(withheld.labels, {});
      }
      assert.equal(result.productReadiness.launchReady, false);
    }
  }
  const following = build(source, plan.year + 1);
  assert.ok(following.daily.every(day => !day.decisionId));
  process.stdout.write('Six reviewed dates, thirty localized titles and sources, six one-sided input changes, and year isolation passed.\n');
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
