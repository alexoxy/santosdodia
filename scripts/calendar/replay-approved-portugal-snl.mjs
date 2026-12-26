import { createHash } from 'node:crypto';
const SOURCE_URL='https://www.liturgia.pt/agenda/agenda.ics';
export function verifyReviewedSnlSnapshot({ bytes, manifest, approval }) {
  const sha=createHash('sha256').update(bytes).digest('hex');
  if (approval?.releaseScope !== 'roman-catholic-pt-2026-overlay-v2' || approval?.year !== 2026 ||
      approval?.approved !== true || approval?.approvalMode !== 'explicit-project-owner-instruction' ||
      approval?.approvalScope !== 'liturgical-decisions-only' || approval?.productionWriteAllowed !== false ||
      approval?.safety?.newOrChangedBlockingDeltaRequiresNewApproval !== true || approval?.safety?.automaticFutureProductionWrites !== false ||
      approval?.safety?.d1ProductionReleaseRequiresSeparateReleaseGate !== true ||
      approval?.preparedPlan?.snlIcsSha256 !== sha) throw new Error('Unapproved SNL source bytes; historical replay blocked.');
  if (manifest?.schemaVersion !== 1 || manifest?.sourceId !== 'portugal-national-liturgy-secretariat' ||
      manifest?.jurisdictionId !== 'PT' || manifest?.churchId !== 'roman-catholic' ||
      manifest?.canonicalSubscriptionUrl !== SOURCE_URL || manifest?.sourceUrl !== SOURCE_URL ||
      manifest?.sha256 !== sha || manifest?.byteSize !== bytes.byteLength ||
      manifest?.publicationAllowed !== false || manifest?.productionMutation !== false ||
      !Number.isFinite(Date.parse(manifest?.retrievedAt))) throw new Error('SNL archived source manifest mismatch.');
  const ics=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const eventCount=(ics.match(/^BEGIN:VEVENT\r?$/gmu)??[]).length;
  if (!/^BEGIN:VCALENDAR\r?$/mu.test(ics)||!/^END:VCALENDAR\r?$/mu.test(ics)||eventCount!==365||eventCount!==manifest.eventCount) throw new Error('Approved 2026 source event structure mismatch.');
  return {mode:'historical-reviewed-source-replay',sha256:sha,sourceRetrievedAt:manifest.retrievedAt,freshAcquisition:false,productionApproved:false};
}

import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
async function main() {
  const [icsPath, manifestPath, approvalPath, outputPath] = process.argv.slice(2);
  if (!icsPath || !manifestPath || !approvalPath || !outputPath || process.argv.length !== 6) throw new Error('Usage: node scripts/calendar/replay-approved-portugal-snl.mjs <ics> <manifest> <approval> <new-output-dir>');
  const [bytes, manifest, approval] = await Promise.all([readFile(icsPath),readFile(manifestPath,'utf8').then(JSON.parse),readFile(approvalPath,'utf8').then(JSON.parse)]);
  const receipt=verifyReviewedSnlSnapshot({ bytes,manifest,approval });
  const dir=resolve(outputPath);
  await mkdir(dir,{recursive:false,mode:0o700});
  await writeFile(join(dir,'agenda.ics'), bytes,{mode:0o600,flag:'wx'});
  await writeFile(join(dir,'source-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
  await writeFile(join(dir,'replay-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600,flag:'wx'});
  console.log(JSON.stringify(receipt));
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(e=>{console.error(e.message);process.exitCode=1;});

