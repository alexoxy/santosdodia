import { lstat, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// https://developers.cloudflare.com/workers/platform/limits/#static-assets
// Conservative count includes all ordinary files (even _headers/_redirects).
export const ASSET_LIMITS = Object.freeze({ warning: 14000, block: 16000, platform: 20000, bytes: 25 * 1024 * 1024 });

export async function assertStaticAssetBudget(root, { additions = [], fs = { lstat, readdir }, warn = console.warn } = {}) {
  let files = 0, largestBytes = 0;
  function account(size) {
    if (!Number.isSafeInteger(size) || size < 0 || size > ASSET_LIMITS.bytes)
      throw new Error('Static asset exceeds 25 MiB or its size is unknown');
    largestBytes = Math.max(largestBytes, size);
    if (++files >= ASSET_LIMITS.block)
      throw new Error('Cloudflare static asset budget exhausted: projected count is at least 16000; release blocked');
  }
  async function walk(dir) {
    const stat = await fs.lstat(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Invalid static asset directory');
    for (const name of await fs.readdir(dir)) {
      const pathname = join(dir, name);
      const entry = await fs.lstat(pathname);
      if (entry.isSymbolicLink()) throw new Error('Symlink in static asset package');
      if (entry.isDirectory()) await walk(pathname);
      else if (entry.isFile()) account(entry.size);
      else throw new Error('Unknown file type in static asset package');
    }
  }
  await walk(resolve(root));
  const existingFiles = files;
  for (const bytes of additions) account(typeof bytes === 'string' ? Buffer.byteLength(bytes, 'utf8') : bytes instanceof Uint8Array ? bytes.byteLength : NaN);
  if (files >= ASSET_LIMITS.warning) warn('Cloudflare static asset budget warning: ' + files + '/20000; release ceiling 15999');
  return { existingFiles, projectedFiles: files, largestBytes, remainingBeforeBlock: ASSET_LIMITS.block - 1 - files };
}
