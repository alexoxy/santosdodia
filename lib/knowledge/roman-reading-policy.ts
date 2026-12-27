import type { RomanDateContext } from './roman-liturgical-year';
import type { RomanPrecedenceResolution } from './roman-precedence';

// A deterministic selector for the kind of readings, not a Bible-text generator.
// Evidence is supplied from the jurisdiction's approved offline lectionary table.
export type RomanReadingEvidence = 'strictly-proper' | 'no-strictly-proper' | 'approved-proper-or-common' | 'unknown';
export type RomanReadingService = 'principal' | 'chrism' | 'lords-supper' | 'passion' | 'easter-vigil' | 'christmas-vigil' | 'christmas-night' | 'christmas-dawn' | 'christmas-day';
export type RomanReadingKind = 'temporale-sunday' | 'temporale-ferial' | 'temporale-principal' | 'occurrence-proper' | 'occurrence-common-or-proper' | 'service-proper';
export type RomanReadingChoice = { occurrenceId: string; kind: RomanReadingKind; cycle: 'A' | 'B' | 'C' | 'I' | 'II' | 'annual' | null; evidenceRequired: boolean };
export type RomanReadingPlan = {
  status: 'resolved-policy' | 'withhold-unresolved' | 'service-required' | 'no-mass';
  primary: RomanReadingChoice | null;
  optional: RomanReadingChoice[];
  commemorations: string[];
  transfersPending: string[];
};

export function resolveRomanReadingPlan(context: RomanDateContext, precedence: RomanPrecedenceResolution,
  evidence: Readonly<Record<string, RomanReadingEvidence>> = {}, service?: RomanReadingService): RomanReadingPlan {
  const empty: RomanReadingPlan = { status: 'withhold-unresolved', primary: null, optional: [], commemorations: [], transfersPending: [] };
  const id = precedence.winnerId ?? precedence.defaultId;
  if (!id || precedence.status === 'empty' || precedence.status === 'tie-requires-policy') return empty;
  const decision = precedence.decisions.find(row => row.id === id);
  if (!decision || !['celebrate', 'retain-as-default'].includes(decision.action)) return empty;
  const base = { ...empty, commemorations: precedence.decisions.filter(row => row.action === 'offer-as-commemoration').map(row => row.id), transfersPending: precedence.decisions.filter(row => row.action === 'transfer-required').map(row => row.id) };
  const choose = (occurrenceId: string, kind: RomanReadingKind, cycle: RomanReadingChoice['cycle'] = null, evidenceRequired = true): RomanReadingChoice => ({ occurrenceId, kind, cycle, evidenceRequired });
  const ferial = (occurrenceId: string) => choose(occurrenceId, 'temporale-ferial', context.weekdayCycleAppliesToDate ? context.weekdayCycle : 'annual');
  const day = context.principalDay;
  const requiredServices: Partial<Record<NonNullable<RomanDateContext['principalDay']>, RomanReadingService[]>> = {
    'holy-thursday': ['chrism','lords-supper'], 'good-friday': ['passion'], 'holy-saturday': ['easter-vigil'],
    christmas: ['christmas-vigil','christmas-night','christmas-dawn','christmas-day']
  };
  if (day && requiredServices[day]) {
    if (decision.precedenceLevel > 2) return base;
    if (service === 'principal' && (day === 'holy-saturday' || day === 'good-friday')) return { ...base, status: 'no-mass' };
    if (!service || !requiredServices[day]!.includes(service)) return { ...base, status: 'service-required' };
    return { ...base, status: 'resolved-policy', primary: choose(id, 'service-proper') };
  }
  if (service && service !== 'principal') return { ...base, status: 'service-required' };
  const sunday = new Date(`${context.date}T00:00:00Z`).getUTCDay() === 0;
  const level = decision.precedenceLevel;
  if ((sunday && level >= 9) || (!sunday && level === 6)) return base;
  const memorialChoice = (occurrenceId: string): RomanReadingChoice | null => {
    const kind = evidence[occurrenceId] ?? 'unknown';
    if (kind === 'strictly-proper') return choose(occurrenceId, 'occurrence-proper');
    if (kind === 'no-strictly-proper') return ferial(occurrenceId);
    // Do not infer the existence or absence of specifically assigned readings.
    return null;
  };
  let primary: RomanReadingChoice | null = null;
  if (level === 1 || level === 2) primary = choose(id, day ? 'temporale-principal' : sunday ? 'temporale-sunday' : 'temporale-ferial', sunday ? context.sundayCycle : day ? null : 'annual');
  else if (level === 6) primary = choose(id, 'temporale-sunday', context.sundayCycle);
  else if ([3,4,5,7,8].includes(level)) {
    const kind = evidence[id];
    if (kind === 'strictly-proper') primary = choose(id, 'occurrence-proper');
    else if (kind === 'approved-proper-or-common') primary = choose(id, 'occurrence-common-or-proper');
  } else if (level === 10 || level === 11) primary = memorialChoice(id);
  else if (level === 9 || level === 13) primary = ferial(id);
  if (!primary) return base;
  const optional = precedence.decisions.filter(row => row.action === 'offer-as-option').map(row => memorialChoice(row.id)).filter((row): row is RomanReadingChoice => row !== null);
  return { ...base, status: 'resolved-policy', primary, optional };
}

// Internal cross-validation must compare canonical structured values, not translated labels.
// A missing or divergent source value blocks replacement; it is not shown to users.
export type RomanProjectionFacts = { dateISO: string; canonicalOccurrenceId: string; jurisdictionId: string; service: string; colour: string | null; readingRefs: readonly string[]; disposition: string };
export function compareRomanProjection(generated: RomanProjectionFacts, authority: RomanProjectionFacts): string[] {
  const differences: string[] = [];
  const noMass = authority.disposition === 'no-mass';
  for (const key of ['dateISO','canonicalOccurrenceId','jurisdictionId','service','colour','disposition'] as const) {
    const expected = authority[key];
    const explicitlyAbsent = key === 'colour' && noMass && expected === null;
    if (generated[key] !== expected || (!explicitlyAbsent && !expected?.trim())) differences.push(key);
  }
  const refs = authority.readingRefs;
  const missingReading = refs.length === 0 || refs.some(ref => ref.split('|').some(option => !option.trim()));
  if ((noMass ? refs.length !== 0 : missingReading) ||
      generated.readingRefs.length !== refs.length ||
      generated.readingRefs.some((ref, i) => ref !== refs[i])) differences.push('readingRefs');
  return differences;
}
