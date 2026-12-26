import { hasStephenCancellation, needsStephenRetirementTail } from './portugal-ics-retirement';
import { getCloudflareContext } from '@opennextjs/cloudflare';

// Pins belong to the same reviewed Worker release as the packaged public ICS.
// Each key identifies the locale, jurisdiction, rite and first civil year.
export async function recoverPortugueseRomanFeed(year: number): Promise<Response | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const bindings = env as unknown as Record<string, unknown>;
    const pin = bindings[`SDD_ICS_ROMAN_PT_PT_${year}_SHA256`];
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

    if (needsStephenRetirementTail(year) && !hasStephenCancellation(new TextDecoder().decode(bytes), true)) return null;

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
