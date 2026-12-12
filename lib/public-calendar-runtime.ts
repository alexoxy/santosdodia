import type { Observance, ObservanceFilters } from '../data/observances';
import portugalTransfers from '../data/portugal-approved-transfer-days.json';
import portugalTransfers2027 from '../data/portugal-transfer-days-2027.json';
import sharedBindings from '../data/portugal-shared-observance-bindings.json';
import type { Locale } from './i18n';
import { readCalendarOccurrences } from './calendar-d1-read-model';
import { mergePublicCalendarObservances } from './calendar-public-adapter';
import { getOptionalCalendarDatabase } from './cloudflare-calendar-db';
import { addCalculatedRomanTemporaleFallback } from './knowledge/roman-temporale-observance';

export type PublicCalendarRuntimeMeta = {
  sourceMode:
    | 'approved-repository'
    | 'published-d1+approved-repository'
    | 'calculated-roman-temporale+approved-repository'
    | 'published-d1+calculated-roman-temporale+approved-repository';
  calculatedTemporale: number;
  d1: {
    bound: boolean;
    status: 'unbound' | 'not-requested' | 'ok' | 'bounded' | 'fallback-error';
    publishedAccepted: number;
    withheldByAdapter: number;
    resultLimit: number;
  };
};

// The first day of an approved pair is the replaced occurrence, the second
// the transferred celebration. The curated Epiphany also belongs to Anglicans.
const epiphanyOriginDates = new Set(
  [...portugalTransfers.pairs, ...portugalTransfers2027.pairs]
    .filter(({ days }) => days[1]?.canonicalEventId === 'rc:Epiphany')
    .map(({ days }) => days[0].dateISO),
);

function applyCuratedTransfers(items: Observance[], filters: ObservanceFilters): Observance[] {
  if (filters.country?.toUpperCase() !== 'PT') return items;
  return items.flatMap(item => {
    const transferred = (item.id === 'epiphany' && epiphanyOriginDates.has(item.dateISO)) ||
      sharedBindings.some(row => row.curatedId === item.id && row.originalDateISO === item.dateISO);
    if (!transferred) return [item];
    const traditions = item.traditions.filter(tradition => tradition !== 'roman-catholic');
    if (!traditions.length || filters.tradition === 'roman-catholic') return [];
    return [{ ...item, traditions }];
  });
}

export async function mergePublishedCalendarRange(
  curated: Observance[],
  options: {
    fromDate: string;
    toDate: string;
    locale: Locale;
    filters?: ObservanceFilters;
    includeCalculatedTemporale?: boolean;
  },
): Promise<{ items: Observance[]; meta: PublicCalendarRuntimeMeta }> {
  const filters = options.filters ?? {};
  const database = await getOptionalCalendarDatabase();
  let status: PublicCalendarRuntimeMeta['d1']['status'] = database ? 'not-requested' : 'unbound';
  let d1Records = [] as Awaited<ReturnType<typeof readCalendarOccurrences>>;

  // Patronage is not yet part of the calendar occurrence read model. When a
  // patronage filter is requested, preserve the curated knowledge fallback
  // rather than returning calendar rows that cannot satisfy that constraint.
  if (database && !filters.patronage) {
    try {
      d1Records = await readCalendarOccurrences(database, {
        fromDate: options.fromDate,
        toDate: options.toDate,
        churchId: filters.tradition,
        countryCode: filters.country,
        locales: [...new Set([options.locale, 'en'])],
        mode: 'public',
        limit: 500,
        offset: 0,
      });
      status = d1Records.length === 500 ? 'bounded' : 'ok';
    } catch {
      d1Records = [];
      status = 'fallback-error';
    }
  }

  if (filters.category) {
    d1Records = d1Records.filter((item) => item.category === filters.category);
  }

  const merged = mergePublicCalendarObservances(applyCuratedTransfers(curated, filters), d1Records, options.locale, filters);
  const withCalculated = options.includeCalculatedTemporale === false
    ? { items: merged.items, calculated: 0 }
    : addCalculatedRomanTemporaleFallback(merged.items, {
        fromDate: options.fromDate,
        toDate: options.toDate,
        locale: options.locale,
        filters,
      });
  const sourceMode = merged.acceptedD1
    ? withCalculated.calculated
      ? 'published-d1+calculated-roman-temporale+approved-repository'
      : 'published-d1+approved-repository'
    : withCalculated.calculated
      ? 'calculated-roman-temporale+approved-repository'
      : 'approved-repository';
  return {
    items: withCalculated.items,
    meta: {
      sourceMode,
      calculatedTemporale: withCalculated.calculated,
      d1: {
        bound: Boolean(database),
        status,
        publishedAccepted: merged.acceptedD1,
        withheldByAdapter: merged.withheldD1,
        resultLimit: 500,
      },
    },
  };
}
