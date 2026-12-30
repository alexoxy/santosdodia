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
  const present = identifiers(archive.files.get(path)).filter(uid => baseline.has(uid));
  if (digest(present) !== expected) throw new Error(`Published UID set differs in ${variant} (${present.length} retained)`);
  console.log(`${variant}: ${present.length} published UIDs retained`);
}
