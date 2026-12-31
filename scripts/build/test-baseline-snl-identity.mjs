import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const day = '2026-02-03';
const oscar = 'S. Óscar, bispo';
const bras = 'S. Brás, bispo e mártir';
function row(uid, heading, date = day, summary = 'Dia litúrgico') {
  return ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTART;VALUE=DATE:' + date.replaceAll('-', ''),
    'SUMMARY:' + summary, 'DESCRIPTION:' + heading.replaceAll(',', '\\,'), 'END:VEVENT'].join('\r\n');
}
function build(entries) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-snl-'));
  try {
    const input = path.join(temp, 'agenda.ics');
    const output = path.join(temp, 'out.json');
    fs.writeFileSync(input, ['BEGIN:VCALENDAR','VERSION:2.0',...entries,'END:VCALENDAR',''].join('\r\n'));
    execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs','--year','2026',
      '--portugal-ics',input,'--output',output], { stdio: 'pipe' });
    return JSON.parse(fs.readFileSync(output, 'utf8'));
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
const oscarEntry = row('A', oscar + ' – MF');
const brasEntry = row('B', bras + ' – MF');
for (const entries of [[oscarEntry, brasEntry], [brasEntry, oscarEntry],
  [row('group', oscar + ' – MF ' + bras + ' – MF')]]) {
  test('unverified source records withhold both memorials: ' + entries.map(e => e.split('\r\n')[1]).join(', '), () => {
    const item = build(entries).daily.find(d => d.dateISO === day);
    assert.equal(item.withheldReason, 'proper-options-source-mismatch');
    assert.equal(item.primary, null);
    assert.deepEqual(item.alternatives, []);
  });
}
for (const [reason, entries] of [
  ['other person only', [brasEntry]], ['rank changed', [row('A', oscar + ' – MO')]],
  ['same observation twice', [oscarEntry, oscarEntry]], ['different date', [row('A', oscar + ' – MF','2026-02-04')]],
  ['unreviewed title', [row('A','Designação sem ligação – MF')]],
]) {
  test(reason + ' withholds the primary Portuguese label', () => {
    const result = build(entries);
    assert.ok(result.daily.every(d => !d.labels.pt));
    assert.equal(result.productReadiness.launchReady, false);
  });
}
test('Passion heading and rubric remain separate', () => {
  const title = 'SEXTA-FEIRA DA PAIXÃO DO SENHOR';
  const date = '2026-04-03';
  const result = build([row('G','Vermelho.',date,title),row('X','Vermelho.','2026-04-04',title)]);
  const goodFriday = result.daily.find(d => d.dateISO === date);
  assert.equal(goodFriday.primary.canonicalEventId, 'rc:GoodFri');
  assert.equal(goodFriday.labels.pt.label, title);
  assert.equal(goodFriday.labels.pt.sourceUid, 'G');
  assert.ok(!result.daily.find(d => d.dateISO === '2026-04-04').labels.pt);
});

const newmanDate = '2026-10-09';
const newmanId = 'rc:StJohnHenryNewman';
const newmanLabel = 'S. João Henrique Newman, presbítero e doutor da Igreja';
const newman = row('national', newmanLabel + ' – MF', newmanDate);
function october(entries) {
  return build(entries).daily.find(day => day.dateISO === newmanDate);
}
test('one synthetic Newman entry cannot establish the national option set', () => {
  const actual = october([newman]);
  assert.equal(actual.withheldReason, 'proper-options-source-mismatch');
  assert.equal(actual.primary, null);
  assert.deepEqual(actual.alternatives, []);
});
for (const [reason, entries] of [
  ['unattested', []], ['duplicate source', [newman, newman]],
  ['conflicting local feast', [newman, row('B','Outra celebração – FESTA',newmanDate)]],
  ['wrong date', [row('B',newmanLabel + ' – MF','2026-10-10')]],
  ['diocesan note only', [row('B','* Na Diocese do Funchal – ' + newmanLabel + ' – MF',newmanDate)]],
]) {
  test(reason + ' cannot add a national alternative', () => {
    assert.ok(!october(entries).alternatives.some(item => item.canonicalEventId === newmanId));
  });
}

test('unverified collective titles cannot create canonical options', () => {
  const entries = [
    row('group-a','S. Nereu e S. Aquileu, mártires – MF','2026-05-12'),
    row('group-b','S. Ponciano, papa, e S. Hipólito, presbítero, mártires – MF','2026-08-13'),
  ];
  for (const day of build(entries).daily.filter(d => ['2026-05-12','2026-08-13'].includes(d.dateISO))) {
    assert.equal(day.primary, null);
    assert.deepEqual(day.alternatives, []);
  }
});
