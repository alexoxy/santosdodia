/**
 * Review-only source metadata history. This does not acquire or certify facts,
 * delete sources, or publish anything. Absence of HTTP validators is unknown.
 */
const MAX_ENTRIES = 20_000;
const emptyLedger = () => ({ schemaVersion: 1, entries: [] });

function safeHttps(input) {
  try {
    const url = new URL(input);
    return url.protocol === 'https:' && !url.username && !url.password && url.hash === '' && url.href === input;
  } catch { return false; }
}

export function sourceValidators(etag, lastModified) {
  const clean = typeof etag === 'string' && etag.length <= 256 && /^(?:W\/)?"[\x21\x23-\x7e]*"$/.test(etag) ? etag : null;
  const parsed = typeof lastModified === 'string' && lastModified.length <= 128 ? Date.parse(lastModified) : NaN;
  return { etag: clean, lastModified: Number.isFinite(parsed) ? new Date(parsed).toUTCString() : null };
}

function snapshot(check) {
  if (!safeHttps(check.url) || (check.finalUrl !== null && !safeHttps(check.finalUrl))) throw new Error('Invalid source URL in freshness observation.');
  if (check.status !== null && (!Number.isInteger(check.status) || check.status < 100 || check.status > 599)) throw new Error('Invalid HTTP status.');
  if (typeof check.reachable !== 'boolean') throw new Error('Invalid reachability observation.');
  const available = check.status !== null && check.status >= 200 && check.status < 300;
  if (available && (check.reachable !== true || check.finalUrl === null)) throw new Error('Successful observation is not reachable.');
  const status = available ? 200 : check.status;
  return { finalUrl: check.finalUrl, status, reachable: check.reachable,
    ...sourceValidators(available ? check.etag : null, available ? check.lastModified : null) };
}

function validateLedger(ledger) {
  if (!ledger || ledger.schemaVersion !== 1 || !Array.isArray(ledger.entries) || ledger.entries.length > MAX_ENTRIES) throw new Error('Invalid source freshness ledger.');
  const seen = new Set();
  for (const entry of ledger.entries) {
    if (!entry || !safeHttps(entry.url) || seen.has(entry.url) || !entry.observation || !Number.isFinite(Date.parse(entry.changedAt))) throw new Error('Invalid or duplicate freshness entry.');
    const input = { url: entry.url, ...entry.observation };
    const canonical = snapshot(input);
    if (JSON.stringify(canonical) !== JSON.stringify(entry.observation)) throw new Error('Non-canonical previous freshness observation.');
    seen.add(entry.url);
  }
  return ledger;
}

export function readSourceFreshnessLedger(raw) {
  if (raw !== null && (typeof raw !== 'string' || raw.length > 16 * 1024 * 1024)) throw new Error('Freshness ledger exceeds the bounded input.');
  return validateLedger(raw === null ? emptyLedger() : JSON.parse(raw));
}

export function conditionalSourceHeaders(entry, requestedUrl) {
  const value = entry?.observation;
  // Do not forward validators to a different host or on a previous error.
  if (!value || value.status !== 200 || entry.url !== requestedUrl || value.finalUrl !== requestedUrl) return {};
  if (value.etag) return { 'If-None-Match': value.etag };
  if (value.lastModified) return { 'If-Modified-Since': value.lastModified };
  return {};
}

export function compareSourceFreshness(previous, checks, observedAt) {
  validateLedger(previous);
  if (!Array.isArray(checks) || checks.length > 100 || !Number.isFinite(Date.parse(observedAt))) throw new Error('Invalid freshness window.');
  const byUrl = new Map(previous.entries.map(entry => [entry.url, entry]));
  const changed = [];
  const seen = new Set();
  let unchanged = 0;
  let notChecked = 0;
  let noValidator = 0;
  for (const check of checks) {
    if (!check || !safeHttps(check.url) || seen.has(check.url)) throw new Error('Invalid or duplicate URL in freshness window.');
    seen.add(check.url);
    if (check.checked === false) { notChecked += 1; continue; }
    const before = byUrl.get(check.url);
    if (check.status === 304) {
      if (!before || check.conditional !== true || before.observation.status !== 200 || before.observation.finalUrl !== check.finalUrl ||
          !Object.keys(conditionalSourceHeaders(before, check.url)).length) throw new Error('Unbound HTTP 304 observation.');
      unchanged += 1;
      continue;
    }
    const observation = snapshot(check);
    if (observation.status === 200 && !observation.etag && !observation.lastModified) noValidator += 1;
    if (before && JSON.stringify(before.observation) === JSON.stringify(observation)) { unchanged += 1; continue; }
    const entry = { url: check.url, changedAt: observedAt, observation };
    byUrl.set(check.url, entry);
    changed.push({ url: check.url, reason: before ? 'metadata-change-review' : 'first-observation', before: before?.observation ?? null, after: observation });
  }
  const ledger = { schemaVersion: 1, entries: [...byUrl.values()].sort((a,b) => a.url < b.url ? -1 : a.url > b.url ? 1 : 0) };
  validateLedger(ledger);
  return { ledger, delta: { schemaVersion: 1, archiveRequired: changed.length > 0, changed, unchanged, notChecked, noValidator,
    scope: 'http-metadata-only', automaticContentAcquisition: false, automaticDeletion: false, automaticPublication: false } };
}
