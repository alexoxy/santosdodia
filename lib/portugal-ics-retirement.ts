import { cancelledAllDayEventLines } from './ical-serialization';
import type { Observance } from '../data/observances';

export const STEPHEN_RETIRED_UID = 'stephen-first-martyr-2026-12-26@santosdodia.com';
export const STEPHEN_CANONICAL_UID = 'rc:StStephenProtomartyr-2026-12-26@santosdodia.com';
export const STEPHEN_RETIREMENT_DATE = '2026-12-26';
const verifiedOccurrenceSources = new Set([
  'd1:rc-pt-v2-2026-12-26-dd0770576bbd0750',
  'd1:snl-pt-2026-12-26-1fdab414ed1c3a0cf8d7b4d4',
]);

// The active rolling window is still current+next civil year. Only a
// cancellation, not an expired active event, may survive into Q1 2027.
export const STEPHEN_RETIREMENT_TAIL_END = Date.UTC(2027, 3, 1);
export function needsStephenRetirementTail(firstYear: number, now = Date.now()): boolean {
  return firstYear === 2027 && now >= Date.UTC(2027, 0, 1) && now < STEPHEN_RETIREMENT_TAIL_END;
}

export function hasReviewedStephenReplacement(
  items: readonly Observance[],
  eventUid: (item: Observance) => string,
): boolean {
  return !items.some(item => eventUid(item) === STEPHEN_RETIRED_UID) &&
    items.some(item => eventUid(item) === STEPHEN_CANONICAL_UID &&
      item.dateISO === STEPHEN_RETIREMENT_DATE && item.rankCode === 'feast' &&
      item.calendarSystem === 'gregorian' &&
      item.sourceIds.some(source => verifiedOccurrenceSources.has(source)));
}

export function stephenCancellationLines(stamp: string): string[] {
  return cancelledAllDayEventLines(STEPHEN_RETIRED_UID, STEPHEN_RETIREMENT_DATE, stamp);
}

// Validate the immutable, digest-pinned fallback rather than rewriting its
// approved bytes. A duplicate active/retired UID is not a valid correction.
export function hasStephenCancellation(body: string, rejectExpiredActive = false): boolean {
  const events = body.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1)
    .map(event => event.split('END:VEVENT')[0].split(/\r?\n/));
  const matching = events.filter(lines => lines.includes(`UID:${STEPHEN_RETIRED_UID}`));
  if (rejectExpiredActive && events.some(lines => lines.includes(`UID:${STEPHEN_CANONICAL_UID}`))) return false;
  return matching.length === 1 && matching[0].includes('STATUS:CANCELLED') &&
    matching[0].includes('SEQUENCE:1') && matching[0].includes('DTSTART;VALUE=DATE:20261226') &&
    matching[0].includes('DTEND;VALUE=DATE:20261227');
}

export function reviewedAnnunciationTransfer(
  items: readonly Observance[],
  binding: { dateISO: string; eventId: string; rank: string | null; occurrenceId: string },
  eventUid: (item: Observance) => string,
): Observance | undefined {
  const days = items.filter(item => item.dateISO === '2027-03-25' || item.dateISO === '2027-04-05');
  if (days.length !== 2 || !days.some(item => item.dateISO === '2027-03-25' &&
      eventUid(item) === 'calculated:roman-portugal:2027-03-25-2027-03-25@santosdodia.com')) return undefined;
  return days.find(item => item.dateISO === binding.dateISO && item.id === binding.eventId &&
    item.rankCode === binding.rank && item.calendarSystem === 'gregorian' && item.countries?.includes('PT') &&
    item.traditions.length === 1 && item.traditions[0] === 'roman-catholic' &&
    item.sourceIds.includes('d1:' + binding.occurrenceId));
}
