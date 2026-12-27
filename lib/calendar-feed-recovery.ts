import { previousDecemberBridge } from './knowledge/rolling-materialization';
import { hasStephenCancellation, needsStephenRetirementTail, STEPHEN_CANONICAL_UID, STEPHEN_RETIRED_UID, STEPHEN_RETIREMENT_TAIL_END } from './portugal-ics-retirement';
import { getCloudflareContext } from '@opennextjs/cloudflare';

// The local serializer emits all-day events. Both years must contain an
// active occurrence: cancellation records alone cannot restore a window.
function hasActiveWindow(body: string, year: number, bridge: string[]): boolean {
  const blocks = body.split('\r\nBEGIN:VEVENT\r\n');
  if (blocks.length < 2 || !body.endsWith('END:VCALENDAR\r\n')) return false;
  const activeYears = new Set<number>();
  const allowedPriorDates = new Set(bridge.map(day => day.replaceAll('-', '')));
  const seenPriorDates = new Set<string>();
  let canonicalStephen = 0;
  for (const [index, block] of blocks.slice(1).entries()) {
    const ending = index === blocks.length - 2 ? '\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n' : '\r\nEND:VEVENT';
    if (!block.endsWith(ending)) return false;
    if (block.includes('\r\nSTATUS:CANCELLED\r\n')) continue;
    const date = /^DTSTART;VALUE=DATE:(\d{8})\r?$/m.exec(block);
    if (!date) return false;
    if (year === 2027 && bridge.length && block.split('\r\n').includes(`UID:${STEPHEN_CANONICAL_UID}`)) {
      if (date[1] !== '20261226') return false;
      canonicalStephen++;
    }
    const activeYear = Number(date[1].slice(0, 4));
    if (activeYear !== year && activeYear !== year + 1) {
      if (!allowedPriorDates.has(date[1])) return false;
      seenPriorDates.add(date[1]);
    }
    activeYears.add(activeYear);
  }
  return (year !== 2027 || !bridge.length || canonicalStephen === 1) &&
    seenPriorDates.size === allowedPriorDates.size && activeYears.has(year) && activeYears.has(year + 1);
}

// Pins belong to the same reviewed Worker release as the packaged public ICS.
// Each key identifies the locale, jurisdiction, rite and first civil year.
export async function recoverPortugueseRomanFeed(year: number): Promise<Response | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const bindings = env as unknown as Record<string, unknown>;
    const postTail = year === 2027 && Date.now() >= STEPHEN_RETIREMENT_TAIL_END;
    const annualPin = bindings[`SDD_ICS_ROMAN_PT_PT_${year}_SHA256`];
    const bridge = previousDecemberBridge(year);
    const bridgePin = bindings[`SDD_ICS_ROMAN_PT_PT_${year}_BRIDGE_SHA256`];
    const pin = bridge.length ? bridgePin ?? annualPin : postTail ? bindings.SDD_ICS_ROMAN_PT_PT_2027_POST_TAIL_SHA256 ?? annualPin : annualPin;
    const assets = bindings.ASSETS as { fetch(request: Request): Promise<Response> } | undefined;
    if (typeof pin !== 'string' || !/^[0-9a-f]{64}$/.test(pin) || !assets) return null;

    const path = `/calendar/releases/roman-pt/pt/${year}-${year + 1}/${pin}.ics`;
    const asset = await assets.fetch(new Request(new URL(path, 'https://www.santosdodia.com')));
    if (asset.status !== 200) return null;
    const bytes = await asset.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const actual = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (actual !== pin || new Date().getUTCFullYear() !== year) return null;

    const header = new TextDecoder().decode(bytes.slice(0, 4096)).split('BEGIN:VEVENT')[0].split(/\r?\n/);
    if (header[0] !== 'BEGIN:VCALENDAR' || !header.includes('X-SANTOSDIA-FEED-MODE:rolling') ||
        !header.includes(`X-SANTOSDIA-YEARS:${year},${year + 1}`)) return null;

    const body = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (bridge.length !== previousDecemberBridge(year).length || !hasActiveWindow(body, year, bridge)) return null;
    if (needsStephenRetirementTail(year) && !hasStephenCancellation(body, !bridge.length)) return null;
    if (year === 2027 && Date.now() >= STEPHEN_RETIREMENT_TAIL_END &&
        body.includes(`\r\nUID:${STEPHEN_RETIRED_UID}\r\n`)) return null;

    return new Response(bytes, { headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="santos-do-dia-roman-catholic.ics"',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    } });
  } catch {
    return null;
  }
}
