import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const agenda = process.argv[2];
if (!agenda) throw new Error('Expected archived SNL agenda.ics');
const archive = JSON.parse(fs.readFileSync('data/portugal-spanish-bindings-2026.json'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'santosdia-es-'));
const input = path.join(temp, 'es.json'), output = path.join(temp, 'build.json');
const events = Object.entries(archive.bindings).map(([key, binding]) => ({
  dateISO: key.split('|')[0], id: binding.sourceEventId, name: binding.label,
}));
function build(rows, commit = archive.pinnedSourceCommit) {
  fs.writeFileSync(input, JSON.stringify({source:'romcal/romcal', packageVersion:archive.packageVersion,
    pinnedSourceCommit:commit, events:rows}));
  execFileSync(process.execPath, ['scripts/build/roman-catholic-baseline-v1.mjs', '--year','2026',
    '--portugal-ics',agenda,'--spanish-romcal',input,'--output',output], { stdio:'pipe' });
  return JSON.parse(fs.readFileSync(output)).daily;
}
try {
  const full = build(events);
  assert.deepEqual(build([...events].reverse()),full);
  const gates = [
    ['2026-02-03','rc:StAnsgar','rc:StBlase'],
    ['2026-04-23','rc:StAdalbert','rc:StGeorge'],
    ['2026-04-28','rc:StLouisGrignionMontfort','rc:StPeterChanel'],
  ];
  for (const [date, id, alternativeId] of gates) {
    const day = full.find(day => day.dateISO === date);
    assert.equal(day.primary.grade,'weekday');
    assert.equal(day.alternatives.find(a=>a.canonicalEventId===id)?.spanishLabel?.label,archive.bindings[date+'|'+id].label);
    assert.equal(day.alternatives.find(a=>a.canonicalEventId===alternativeId)?.spanishLabel?.label,
      archive.bindings[date+'|'+alternativeId].label);
  }
  const [date,id] = gates[0], binding = archive.bindings[date+'|'+id];
  const matched = events.find(x=>x.dateISO===date && x.id===binding.sourceEventId);
  const rest = events.filter(x=>x!==matched);
  for (const modified of [rest,[...rest,{...matched,name:'Changed label'}],[...events,matched],
    [...rest,{...matched,dateISO:'2026-02-04'}],[...rest,{...matched,id:'unbound'}]]) {
    assert.equal(build(modified).find(day=>day.dateISO===date).alternatives.find(a=>a.canonicalEventId===id).spanishLabel,undefined);
  }
  assert.equal(build(events,'unrecognized').find(day=>day.dateISO===date).alternatives.find(a=>a.canonicalEventId===id).spanishLabel,undefined);
  console.log('Reversed annual input, three collision pairs and six negative controls passed.');
} finally { fs.rmSync(temp,{recursive:true,force:true}); }
