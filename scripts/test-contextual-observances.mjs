import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Repository TS modules use extensionless internal imports; resolve those
// exactly as the production bundler does, without a second calendar model.
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate.href, context);
  }
  return nextResolve(specifier, specifier.endsWith('.json') ? { ...context, importAttributes: { type: 'json' } } : context);
}, load(url, context, nextLoad) {
  return nextLoad(url, url.endsWith('.json') ? { ...context, importAttributes: { type: 'json' } } : context);
}});
try {
  const { getPublicAllObservances, getPublicMonthlyObservances, getPublicObservancesForDate, searchPublicObservances } = await import('../lib/public-observances.ts');
  const wrongGregorianAliases = new Map([
    ['anthony-great', '01-17'], ['george', '04-23'],
    ['mark-evangelist', '04-25'], ['peter-paul', '06-29'],
  ]);
  const coptic = { tradition: 'coptic-orthodox' };
  const roman = { tradition: 'roman-catholic' };
  let assertions = 0;
  for (const year of [2026, 2027, 2028]) {
    for (const locale of ['pt', 'en', 'es', 'it']) {
      const all = getPublicAllObservances(year, locale, coptic);
      const aggregate = getPublicAllObservances(year, locale);
      const catholic = getPublicAllObservances(year, locale, roman);
      for (const [id, civilDay] of wrongGregorianAliases) {
        const date = `${year}-${civilDay}`;
        assert(!all.some(x => x.id === id), `${id} leaks into Coptic annual view`);
        assert(!getPublicMonthlyObservances(year, Number(civilDay.slice(0, 2)) - 1, locale, coptic).some(x => x.id === id));
        assert(!getPublicObservancesForDate(date, locale, coptic).some(x => x.id === id));
        assert(!searchPublicObservances('', year, locale, coptic).some(x => x.id === id));
        assert(aggregate.some(x => x.id === id && !x.traditions.includes('coptic-orthodox')), `${id} missing from aggregate or misclassified`);
        assert(catholic.some(x => x.id === id && x.dateISO === date), `${id} Roman occurrence changed`);
        assertions += 6;
      }
      assert(all.some(x => x.id === 'apostles-feast-coptic'), 'Existing Coptic Apostles feast lost');
      const nayrouz = all.find(x => x.id === 'nayrouz');
      assert(nayrouz, 'Existing Coptic New Year lost');
      const expected = `${year}-09-${year === 2027 ? '12' : '11'}`;
      assert.equal(nayrouz.dateISO, expected);
      assert.equal(nayrouz.day, Number(expected.slice(-2)));
      assert(getPublicMonthlyObservances(year, 8, locale, coptic).some(x => x.id === 'nayrouz' && x.dateISO === expected));
      assert(getPublicObservancesForDate(expected, locale, coptic).some(x => x.id === 'nayrouz'));
      assert(!getPublicObservancesForDate(`${year}-09-${year === 2027 ? '11' : '12'}`, locale, coptic).some(x => x.id === 'nayrouz'));
      const icu = new Intl.DateTimeFormat('en-u-ca-coptic', {month:'numeric',day:'numeric',timeZone:'UTC'}).formatToParts(new Date(`${expected}T12:00:00Z`));
      assert.equal(icu.find(part=>part.type==='month')?.value,'1');
      assert.equal(icu.find(part=>part.type==='day')?.value,'1');
      assertions += 9;
    }
  }
  console.log(`Contextual observances: ${assertions} assertions passed; annual/month/day/search agree across 3 years and 4 languages.`);
} finally { hooks.deregister(); }

// Actual retirement identifiers are pinned to observed public feed editions.
const { copticRetirements } = await import('../lib/coptic-ics-retirement.ts');
const { cancelledAllDayEventLines, observanceIcsIdentity, serializeIcsLines } = await import('../lib/ical-serialization.ts');
const now = Date.UTC(2026, 11, 26, 22);
const scope = { tradition: 'coptic-orthodox', now };
const retired = copticRetirements(scope);
assert.equal(retired.length, 8);
assert.equal(new Set(retired.map(item => item.uid)).size, 8);
assert.equal(copticRetirements({ ...scope, category: 'apostle' }).length, 4);
assert.equal(copticRetirements({ ...scope, category: 'marian' }).length, 0);
assert.equal(copticRetirements({ ...scope, tradition: 'roman-catholic' }).length, 0);
assert.equal(copticRetirements({ ...scope, tradition: undefined }).length, 0);
assert.equal(copticRetirements({ ...scope, explicitYear: 2027 }).length, 0);
assert.equal(copticRetirements({ ...scope, now: Date.UTC(2027, 0, 1) }).length, 8);
assert.equal(copticRetirements({ ...scope, now: Date.UTC(2027, 3, 1) }).length, 4);
assert.equal(copticRetirements({ ...scope, now: Date.UTC(2028, 3, 1) }).length, 0);
const cancelBody = serializeIcsLines(retired.flatMap(item => cancelledAllDayEventLines(item.uid, item.dateISO, '20261226T220000Z')));
assert.equal((cancelBody.match(/STATUS:CANCELLED/g) ?? []).length, 8);
assert.equal((cancelBody.match(/SEQUENCE:1/g) ?? []).length, 8);
assert.match(cancelBody, /UID:anthony-great-2027-01-17@santosdodia\.com\r\nDTSTAMP:20261226T220000Z\r\nDTSTART;VALUE=DATE:20270117\r\nDTEND;VALUE=DATE:20270118/);
console.log('Coptic retirement test passed: exact 8 old UIDs, category scope, explicit-year/aggregate isolation, Q1 tails and expiry.');

assert.deepEqual(observanceIcsIdentity({id:'nayrouz',dateISO:'2027-09-12',calendarSystem:'coptic',traditions:['coptic-orthodox']}), {uid:'nayrouz-2027-09-11@santosdodia.com',sequence:1});
assert.deepEqual(observanceIcsIdentity({id:'nayrouz',dateISO:'2026-09-11',calendarSystem:'coptic',traditions:['coptic-orthodox']}), {uid:'nayrouz-2026-09-11@santosdodia.com',sequence:undefined});
assert.deepEqual(observanceIcsIdentity({id:'any-roman',dateISO:'2027-09-12',calendarSystem:'gregorian',traditions:['roman-catholic']}), {uid:'any-roman-2027-09-12@santosdodia.com'});
console.log('Native feast continuity passed: 2027 Nayrouz date corrected; prior subscription UID retained with SEQUENCE:1.');
