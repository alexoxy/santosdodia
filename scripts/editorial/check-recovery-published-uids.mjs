// Offline preflight for the 2026/27 Portuguese subscriber population.
// Usage: node scripts/editorial/check-recovery-published-uids.mjs predecessor.ics candidate.json pin.json
import { readFile } from 'node:fs/promises';
import { sha256 } from './approved-edition.mjs';
import { inspectRecoveryArchive, readRecoveryPin } from './calendar-recovery-archive.mjs';

const [predecessorPath, archivePath, pinPath] = process.argv.slice(2);
if (process.argv.length !== 5) throw new Error('Expected predecessor.ics, candidate archive and matching pin JSON');

function identifiers(bytes) {
  const unfolded = bytes.toString('utf8').replace(/\r\n[ \t]/g, '');
  return [...unfolded.matchAll(/^UID:([^\r\n]+)\r?$/gm)].map(match => match[1]);
}
// These two published January events are superseded in the reviewed PT week.
function checkJanuaryReplacements(bytes, variant) {
  const unfolded = bytes.toString('utf8').replace(/\r\n[ \t]/g, '');
  const events = new Map();
  for (const match of unfolded.matchAll(/^BEGIN:VEVENT\r\n([\s\S]*?)^END:VEVENT\r?$/gm)) {
    const lines = match[1].split('\r\n');
    events.set(lines.find(line => line.startsWith('UID:')).slice(4), lines);
  }
  for (const [date, retired, replacement] of [
    ['2027-01-02', 'calculated:roman-portugal:2027-01-02', 'rc:StsBasilGreg'],
    ['2027-01-06', 'epiphany', 'calculated:roman-portugal:2027-01-06'],
  ]) {
    const suffix = '-' + date + '@santosdodia.com';
    const start = 'DTSTART;VALUE=DATE:' + date.replaceAll('-', '');
    const old = events.get(retired + suffix);
    const current = events.get(replacement + suffix);
    if (!old?.includes(start) || !old.includes('STATUS:CANCELLED') || !old.includes('SEQUENCE:1')) {
      throw new Error(`Missing reviewed cancellation for ${date} in ${variant}`);
    }
    if (!current?.includes(start) || current.includes('STATUS:CANCELLED')) {
      throw new Error(`Missing active replacement for ${date} in ${variant}`);
    }
  }
}
function digest(uids) {
  return sha256(uids.sort().join('\n'));
}

// SHA-256 of sorted published identifiers due in each window, including cancellations.
// New event identities can coexist with the retained population.
const retained = {
  '2026-rolling': '33339f7326504de236aa638744e2e413384b370a858828ee35b60ad265dd60cd',
  '2027-bridge': '648e2922245057270634b6a35459f7edbff3acccdfe33a0ba31f9f04d9b8dfa3',
  '2027-tail': 'fbc5166c6e3e649f899b8d345f1235e104c22f6846f08883f2a23f6d9d938497',
  '2027-post-tail': '76997c704e5a22925cadc973b68df44973ad10904b9afd52259c1e57d5e36ca5',
};
const published = identifiers(await readFile(predecessorPath));
if (digest(published) !== retained['2026-rolling']) throw new Error('Wrong published predecessor UID set');
const baseline = new Set(published);
const pin = readRecoveryPin(await readFile(pinPath, 'utf8'));
const archive = inspectRecoveryArchive(await readFile(archivePath), pin);
for (const [variant, expected] of Object.entries(retained)) {
  const year = Number(variant.slice(0, 4));
  const path = `calendar/releases/roman-pt/pt/${year}-${year + 1}/${archive.index[variant]}.ics`;
  const bytes = archive.files.get(path);
  checkJanuaryReplacements(bytes, variant);
  const present = identifiers(bytes).filter(uid => baseline.has(uid));
  if (digest(present) !== expected) throw new Error(`Published UID set differs in ${variant} (${present.length} retained)`);
  console.log(`${variant}: ${present.length} published UIDs retained`);
}
