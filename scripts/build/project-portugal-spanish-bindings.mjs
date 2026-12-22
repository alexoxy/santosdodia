import fs from 'node:fs';
import { createHash } from 'node:crypto';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Expected archived Portugal v2 build and output path.');
const bytes = fs.readFileSync(input);
const shadow = JSON.parse(fs.readFileSync(new URL('../../data/migrations/roman-catholic-pt-2026-v2.movable-transfer-shadow.json', import.meta.url)));
const digest = createHash('sha256').update(bytes).digest('hex');
if (digest !== shadow.sourceArtifact.buildJsonSha256) throw new Error('Unrecognized release digest.');
const release = JSON.parse(bytes);
const { packageVersion, pinnedSourceCommit } = release.localizationSources.es;
const bindings = {};
const sourceKeys = new Set();
for (const row of release.occurrences) {
  const es = row.labels.es;
  if (es.source !== 'romcal-general-roman-es' || !es.sourceEventId) continue;
  const key = row.dateISO + '|' + row.canonicalEventId, sourceKey = row.dateISO + '|' + es.sourceEventId;
  if (bindings[key] || sourceKeys.has(sourceKey)) throw new Error('Ambiguous archived binding: ' + key);
  sourceKeys.add(sourceKey);
  bindings[key] = { sourceEventId: es.sourceEventId, label: es.label, bindingStatus: es.bindingStatus };
}
fs.writeFileSync(output, JSON.stringify({ releaseSha256: digest, packageVersion, pinnedSourceCommit, bindings }, null, 2) + '\n');
