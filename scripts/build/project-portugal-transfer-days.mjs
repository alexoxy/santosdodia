import fs from 'node:fs';
import { createHash } from 'node:crypto';

// Regenerate the compact projection from the previously reviewed Portuguese release.
const [, , input, output] = process.argv;
if (!input || !output) throw new Error('Expected archived build JSON and output file');
const readData = name => JSON.parse(fs.readFileSync(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const shadow = readData('migrations/roman-catholic-pt-2026-v2.movable-transfer-shadow');
const bytes = fs.readFileSync(input);
const digest = createHash('sha256').update(bytes).digest('hex');
if (digest !== shadow.sourceArtifact.buildJsonSha256) throw new Error('Unrecognized release digest');
const release = JSON.parse(bytes);
const bridges = readData('canonical-occurrence-legacy-bridges').bridges;
const { jurisdictionId, churchId, calendarSystem, year } = shadow.target;
const pairs = [];
for (const mapping of shadow.mappings) {
  const transfer = mapping.transfer;
  if (!transfer?.originReplacement) continue;
  const days = [];
  for (const [dateISO, side] of [[transfer.fromDateISO, transfer.originReplacement], [transfer.toDateISO, mapping]]) {
    const rows = release.occurrences.filter(row => row.dateISO === dateISO);
    const [row] = rows;
    if (rows.length !== 1 || row.reviewStatus !== 'approved' || row.canonicalEventId !== side.legacyObservanceId
        || row.decisionId !== (side.decisionId ?? transfer.decisionId) || row.sourceOccurrenceId !== side.sourceOccurrenceId
        || row.source.sourceRecordHash !== side.sourceRecordHash) throw new Error(`Invalid transfer evidence for ${dateISO}`);
    const links = bridges.filter(b => b.legacyObservanceId === row.canonicalEventId && b.dateISO === dateISO);
    if (links.length > 1) throw new Error(`Ambiguous occurrence for ${dateISO}`);
    const { canonicalEventId, category, rank, labels, sourceOccurrenceId, decisionId } = row;
    days.push({ dateISO, canonicalEventId, category, rank, labels, sourceOccurrenceId, decisionId,
      sourceRecordHash: side.sourceRecordHash, occurrenceId: links[0]?.occurrenceId ?? side.occurrenceId ?? sourceOccurrenceId });
  }
  pairs.push({ decisionId: transfer.decisionId, days });
}
fs.writeFileSync(output, JSON.stringify({ jurisdictionId, churchId, calendarSystem, year, sourceReleaseSha256: digest, pairs }, null, 2) + '\n');
