import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareSourceFreshness, conditionalSourceHeaders, readSourceFreshnessLedger } from './osint/source-freshness-ledger.mjs';
import { inspectSource } from './audit-source-freshness.mjs';

const at = '2026-12-26T14:00:00.000Z';
const after = '2026-12-27T14:00:00.000Z';
const a = 'https://example.org/a';
const b = 'https://example.org/b';
const source = {url:a, finalUrl:a, status:206, reachable:true, etag:'"a"', lastModified:'Sat, 26 Dec 2026 10:00:00 GMT'};
const initial = () => compareSourceFreshness(readSourceFreshnessLedger(null), [source], at);
const previous = () => readSourceFreshnessLedger(JSON.stringify(initial().ledger));

test('first observation archives, repeated report and timing do not', () => {
  const first = initial();
  assert.equal(first.delta.archiveRequired, true);
  assert.equal(first.delta.changed[0].reason, 'first-observation');
  const repeated = compareSourceFreshness(previous(), [{ ...source, status: 200, durationMs:98 }], after);
  assert.equal(repeated.delta.archiveRequired, false);
  assert.deepEqual(repeated.ledger, first.ledger);
});

test('confirmed 304 preserves the prior complete snapshot', async () => {
  const ledger = previous();
  const entry = ledger.entries[0];
  const check = await inspectSource(a, entry, async (url, options) => {
    assert.equal(url, a);
    assert.equal(options.headers['If-None-Match'], '"a"');
    return new Response(null, {status:304});
  });
  assert.equal(check.status, 304);
  assert.equal(check.conditional, true);
  const delta = compareSourceFreshness(ledger, [check], after);
  assert.equal(delta.delta.archiveRequired, false);
  assert.deepEqual(delta.ledger, ledger);
});

test('changed validator produces metadata review, never a factual decision', async () => {
  const ledger = previous();
  const check = await inspectSource(a, ledger.entries[0], async () => new Response('x', {
    status:206, headers:{ETag:'"b"', 'Last-Modified':source.lastModified}
  }));
  const r = compareSourceFreshness(ledger, [check], after);
  assert.equal(r.delta.archiveRequired,true);
  assert.equal(r.delta.changed[0].reason,'metadata-change-review');
  assert.equal(r.delta.automaticContentAcquisition,false);
  assert.equal(r.delta.automaticDeletion,false);
  assert.equal(r.delta.automaticPublication,false);
});

test('rotating window preserves other sources and does not archive a replay', () => {
  const next = compareSourceFreshness(previous(), [{...source,url:b,finalUrl:b}], after);
  assert.equal(next.ledger.entries.length,2);
  assert.deepEqual(next.ledger.entries[0],initial().ledger.entries[0]);
  assert.equal(compareSourceFreshness(next.ledger,[source],after).delta.archiveRequired,false);
});

test('403 and 429 are not proof of available content, repeat is not archived', () => {
  let prev = previous();
  for (const status of [403,429]) {
    const blocked = {...source,status,etag:'"err"'};
    const next=compareSourceFreshness(prev,[blocked],after);
    assert.equal(next.delta.archiveRequired,true);
    assert.equal(next.ledger.entries[0].observation.etag,null);
    assert.deepEqual(conditionalSourceHeaders(next.ledger.entries[0],a),{});
    assert.equal(compareSourceFreshness(next.ledger,[blocked],after).delta.archiveRequired,false);
    prev=next.ledger;
  }
});

test('missing validators are explicitly unknown, dry run changes nothing', () => {
  const r=compareSourceFreshness(readSourceFreshnessLedger(null),[{...source,etag:null,lastModified:null}],at);
  assert.equal(r.delta.noValidator,1);
  const dry=compareSourceFreshness(r.ledger,[{url:a,checked:false}],after);
  assert.equal(dry.delta.archiveRequired,false);
  assert.deepEqual(dry.ledger,r.ledger);
});

test('do not forward a validator to a redirect target', async () => {
  let calls=0;
  const check=await inspectSource(a,previous().entries[0],async(url,options)=>{
    calls++;
    if (calls===1) {
      assert.equal(options.headers['If-None-Match'],'"a"');
      return new Response(null,{status:301,headers:{Location:b}});
    }
    assert.equal(url,b);
    assert.equal(options.headers['If-None-Match'],undefined);
    return new Response('x',{status:200,headers:{ETag:'"b"'}});
  });
  assert.equal(calls,2);
  assert.equal(check.finalUrl,b);
  assert.equal(check.conditional,false);
});

test('reject duplicate entries, unexpected 304 and unsafe URL', () => {
  assert.throws(()=>compareSourceFreshness(previous(),[source,source],after),/duplicate/);
  assert.throws(()=>compareSourceFreshness(previous(),[{url:a,finalUrl:a,status:304,reachable:true,conditional:false}],after),/Unbound/);
  assert.throws(()=>readSourceFreshnessLedger(JSON.stringify({schemaVersion:1,entries:[...previous().entries,...previous().entries]})),/duplicate/);
  assert.throws(()=>compareSourceFreshness(previous(),[{...source,url:'https://user:pass@example.org/'}],after),/Invalid/);
});

test('last-modified used only if no etag, not on different URL', () => {
  const r=compareSourceFreshness(readSourceFreshnessLedger(null),[{...source,etag:null}],at);
  const entry=r.ledger.entries[0];
  assert.equal(conditionalSourceHeaders(entry,a)['If-Modified-Since'],source.lastModified);
  assert.deepEqual(conditionalSourceHeaders(entry,b),{});
});

test('scheduled source lanes do not cancel active shared writes or archive unchanged windows', () => {
  const freshness=readFileSync(new URL('../.github/workflows/source-freshness.yml',import.meta.url),'utf8');
  const orchestrator=readFileSync(new URL('../.github/workflows/source-orchestrator.yml',import.meta.url),'utf8');
  for(const workflow of [freshness,orchestrator]) {
    assert.match(workflow,/group: santos-dropbox-private-writer\s+queue: max/);
    assert.match(workflow,/if: github\.ref == 'refs\/heads\/main'/);
    assert.doesNotMatch(workflow,/cancel-in-progress: true/);
    assert.doesNotMatch(workflow,/^  push:/m);
    assert.match(workflow,/^  schedule:/m);
    assert.match(workflow,/^  workflow_dispatch:/m);
  }
  assert.match(freshness,/Archive changed source metadata and cumulative ledger in Dropbox\s+if: steps\.freshness\.outputs\.archive_required == 'true'/);
});
