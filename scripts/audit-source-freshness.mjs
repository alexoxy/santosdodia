#!/usr/bin/env node

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareSourceFreshness, conditionalSourceHeaders, readSourceFreshnessLedger, sourceValidators } from './osint/source-freshness-ledger.mjs';

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const inputs = [
  'data/ecclesiastical-source-registry.json',
  'data/live-streams.ts',
  'data/observances.ts',
  'data/source-registry/seed.json',
  'data/calendar-engine-policy.json'
];

function isPublicHttps(candidate) {
  try {
    const url = new URL(candidate);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return url.protocol === 'https:' && !url.username && !url.password && net.isIP(hostname) === 0 && hostname !== 'localhost' && !hostname.endsWith('.local') && !hostname.endsWith('.internal');
  } catch {
    return false;
  }
}

export async function inspectSource(url, previousEntry, fetchImpl = fetch) {
  const started = Date.now();
  try {
    let currentUrl = url;
    let response;
    let conditional = false;
    for (let redirect = 0; redirect <= 5; redirect += 1) {
      if (!isPublicHttps(currentUrl)) throw new Error('Redirect target is not a public HTTPS URL.');
      const validators = currentUrl === url ? conditionalSourceHeaders(previousEntry, url) : {};
      conditional = Object.keys(validators).length > 0;
      response = await fetchImpl(currentUrl, {
        redirect: 'manual',
        headers: {
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.5',
          Range: 'bytes=0-0',
          'User-Agent': 'SantosDia-Source-Audit/1.0 (+https://www.santosdodia.com/copyright)',
          ...validators
        },
        signal: AbortSignal.timeout(15_000)
      });
      if (response.status === 304 || response.status < 300 || response.status >= 400) break;
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) break;
      if (redirect === 5) throw new Error('Redirect limit exceeded.');
      const target = new URL(location, currentUrl);
      target.hash = '';
      currentUrl = target.toString();
    }
    if (!response) throw new Error('Source did not return a response.');
    await response.body?.cancel().catch(() => {});
    if (response.status === 304 && !conditional) throw new Error('Source returned an unbound 304 response.');
    const reachable = response.ok || [304, 401, 403, 405, 416, 429].includes(response.status);
    return { url, finalUrl: currentUrl, status: response.status, reachable, conditional,
      ...sourceValidators(response.ok ? response.headers.get('etag') : null, response.ok ? response.headers.get('last-modified') : null),
      durationMs: Date.now() - started };
  } catch (error) {
    return {
      url,
      finalUrl: null,
      status: null,
      reachable: false,
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function mapWithConcurrency(values, concurrency, operation) {
  const results = new Array(values.length);
  let next = 0;
  async function worker() {
    while (next < values.length) {
      const index = next;
      next += 1;
      results[index] = await operation(values[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, worker));
  return results;
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

async function main() {
  const network = process.argv.includes('--network');
  const output = path.resolve(argument('--output', 'reports/source-freshness.json'));
  const maximum = Number(argument('--max-urls', '60'));
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 100) throw new Error('--max-urls must be between 1 and 100.');
  const previousPath = argument('--previous-ledger', null);
  const ledgerPath = argument('--ledger', null);
  const deltaPath = argument('--delta', null);
  const summaryPath = argument('--summary', null);
  if (previousPath && (!ledgerPath || !deltaPath)) throw new Error('A previous ledger requires ledger and delta outputs.');
  const previous = readSourceFreshnessLedger(previousPath ? fs.readFileSync(previousPath, 'utf8') : null);
  const byUrl = new Map(previous.entries.map(entry => [entry.url, entry]));

  const urls = new Set();
  for (const input of inputs) {
    const source = fs.readFileSync(input, 'utf8');
    for (const match of source.matchAll(/https:\/\/[^\s'"`<>\])}]+/g)) {
      const candidate = match[0].replace(/[.,;:]$/, '');
      if (!isPublicHttps(candidate)) continue;
      const url = new URL(candidate);
      url.hash = '';
      urls.add(url.toString());
    }
  }
  const allUrls = [...urls].sort();
  const week = Math.floor(Date.now() / (7 * 86_400_000));
  const start = allUrls.length > maximum ? (week * maximum) % allUrls.length : 0;
  const selected = Array.from({ length: Math.min(maximum, allUrls.length) }, (_, index) => allUrls[(start + index) % allUrls.length]);
  const checks = network
    ? await mapWithConcurrency(selected, 4, (url) => inspectSource(url, byUrl.get(url)))
    : selected.map((url) => ({ url, checked: false }));
  const observedAt = new Date().toISOString();
  const { ledger, delta } = compareSourceFreshness(previous, checks, observedAt);
  const reports = {
    schemaVersion: 1,
    generatedAt: observedAt,
    networkChecked: network,
    inventory: { files: inputs, urls: allUrls.length, selected: selected.length, rotationOffset: start },
    summary: {
      reachable: checks.filter((item) => item.reachable === true).length,
      unreachable: checks.filter((item) => item.reachable === false).length,
      notChecked: checks.filter((item) => item.checked === false).length,
      metadataAvailable: checks.filter((item) => item.status === 304 || (item.status >= 200 && item.status < 300)).length,
      metadataUnavailable: checks.filter((item) => item.checked !== false && !(item.status === 304 || (item.status >= 200 && item.status < 300))).length
    },
    policy: {
      unreachableLinksAreReviewCandidates: true,
      unreachableLinksAreNotDeletedAutomatically: true,
      productionWritesAutomatic: false
    },
    checks,
    freshness: { scope: delta.scope, metadataChanged: delta.changed.length, unchanged: delta.unchanged, noValidator: delta.noValidator, archiveRequired: delta.archiveRequired }
  };
  writeJson(output, reports);
  if (ledgerPath) writeJson(ledgerPath, ledger);
  if (deltaPath) writeJson(deltaPath, delta);
  const summary = { generatedAt: observedAt, networkChecked: network, inventory: reports.inventory, summary: reports.summary, freshness: reports.freshness };
  if (summaryPath) writeJson(summaryPath, summary);
  console.log(JSON.stringify({ ...reports.summary, ...reports.freshness }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
