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
      assert(all.some(x => x.id === 'nayrouz'), 'Existing Coptic New Year lost');
      assertions += 2;
    }
  }
  console.log(`Contextual observances: ${assertions} assertions passed; annual/month/day/search agree across 3 years and 4 languages.`);
} finally { hooks.deregister(); }
