import { previousDecemberBridge } from './knowledge/rolling-materialization';
import { needsStephenRetirementTail, STEPHEN_RETIREMENT_TAIL_END } from './portugal-ics-retirement';
import { getCloudflareContext } from '@opennextjs/cloudflare';

import { inspectPortugueseRecovery } from './calendar-recovery-validation.mjs';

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
    const variant = year === 2026 ? '2026-rolling' : year === 2027 ? bridge.length ? '2027-bridge' : postTail ? '2027-post-tail' : '2027-tail' : undefined;
    // The protected build embeds public edition digests only. An absent key in
    // a packaged index must never fall back to another window; the bindings
    // remain for isolated fixtures and legacy releases without an index.
    const indexJson = process.env.NEXT_PUBLIC_SDD_CALENDAR_RECOVERY_INDEX;
    const compiled = indexJson ? JSON.parse(indexJson) as Record<string, unknown> : null;
    const pin = compiled ? variant ? compiled[variant] : undefined : bridge.length ? bridgePin ?? annualPin : postTail ? bindings.SDD_ICS_ROMAN_PT_PT_2027_POST_TAIL_SHA256 ?? annualPin : annualPin;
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
    const stephen = year === 2026 || bridge.length && year === 2027 ? 'active-cancelled' : needsStephenRetirementTail(year) ? 'cancelled-only' : year >= 2027 ? 'absent' : 'unrestricted';
    if (bridge.length !== previousDecemberBridge(year).length || !inspectPortugueseRecovery(body, {year, bridge, stephen}).valid) return null;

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
