#!/usr/bin/env node
// Replay a content-addressed, privately stored SNL release input. No external
// calendar request, no mutable latest pointer, and no new publication authority.
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { refreshDropboxAccessToken } from '../dropbox/oauth.mjs';
import { verifyReviewedSnlSnapshot } from './replay-approved-portugal-snl.mjs';

export const PIN = Object.freeze({
  path: '/archive/calendar/portugal-snl/v1/snl-source-dump-2026-12-22.tar.gz',
  sha256: '289656d32f242489a80a242410f13d0899bd20d896ad641e1171ed343b8712ec',
  bytes: 857863,
});
export function verifyPackage(bytes, pin = PIN) {
  if (bytes.length !== pin.bytes || createHash('sha256').update(bytes).digest('hex') !== pin.sha256) {
    throw new Error('Pinned Dropbox archive bytes do not match the reviewed input.');
  }
}
async function downloadPinned() {
  const token = await refreshDropboxAccessToken();
  const response = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Dropbox-API-Arg': JSON.stringify({ path: PIN.path }) },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok || !response.body) throw new Error(`Pinned Dropbox archive unavailable (HTTP ${response.status}).`);
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > PIN.bytes) throw new Error('Pinned Dropbox archive exceeded expected size.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function restoreApproved({ archiveFile, approvalPath, outputDir }) {
  const bytes = archiveFile ? await readFile(archiveFile) : await downloadPinned();
  verifyPackage(bytes);
  const tmp = await mkdtemp(join(tmpdir(), 'sdd-pinned-snl-'));
  try {
    const file = join(tmp, 'package.tar.gz');
    await writeFile(file, bytes, { mode: 0o600 });
    // Exact known members only, streamed to stdout. Never unpack arbitrary paths.
    const member = (name) => execFileSync('tar', ['-xOzf', file, './sources/approved-2026/' + name], { maxBuffer: 2 * 1024 * 1024 });
    const ics = member('agenda.ics');
    const manifest = JSON.parse(member('source-manifest.json').toString('utf8'));
    const approval = JSON.parse(await readFile(approvalPath, 'utf8'));
    const receipt = verifyReviewedSnlSnapshot({ bytes: ics, manifest, approval });
    const out = resolve(outputDir);
    await mkdir(dirname(out), { recursive: true, mode: 0o700 });
    // A previous input must not be overwritten or silently mixed.
    await mkdir(out, { recursive: false, mode: 0o700 });
    await writeFile(join(out, 'agenda.ics'), ics, { mode: 0o600, flag: 'wx' });
    await writeFile(join(out, 'source-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    await writeFile(join(out, 'replay-receipt.json'), JSON.stringify({ ...receipt, archiveSha256: PIN.sha256 }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    return receipt;
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [outputDir, archiveFile] = process.argv.slice(2);
  if (!outputDir || process.argv.length > 4) throw new Error('Usage: restore-archived-portugal-snl.mjs <new-output-dir> [local-archive-file]');
  await restoreApproved({ archiveFile, approvalPath: 'data/releases/roman-catholic-pt-2026.overlay-approval.json', outputDir }).then(receipt => console.log(JSON.stringify(receipt)));
}
