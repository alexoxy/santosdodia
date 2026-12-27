// RFC 5545 wire format; preserve every logical property and UID while folding
// at UTF-8 character boundaries. No new dependency or event identity policy.
export function escapeIcsText(value: string | undefined): string {
  return String(value ?? '')
    .replaceAll('\\', '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replaceAll(',', '\\,')
    .replaceAll(';', '\\;');
}

export function foldIcsLine(line: string): string {
  if (/\r|\n/.test(line)) throw new Error('Unescaped newline in iCalendar property');
  if (line.length <= 75 && /^[\x00-\x7f]*$/.test(line)) return line;
  let result = '', width = 0;
  for (const character of line) {
    const point = character.codePointAt(0)!;
    const bytes = point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (width + bytes > 75) { result += '\r\n '; width = 1; }
    result += character;
    width += bytes;
  }
  return result;
}

export function serializeIcsLines(lines: readonly string[]): string {
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

// An explicit, reviewed all-day retirement uses the former event identity
// and date, not the identity of a possible replacement.
export function cancelledAllDayEventLines(uid: string, dateISO: string, stamp: string): string[] {
  const end = new Date(`${dateISO}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  return ["BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dateISO.replaceAll('-', '')}`,
    `DTEND;VALUE=DATE:${end.toISOString().slice(0, 10).replaceAll('-', '')}`,
    "SEQUENCE:1", "STATUS:CANCELLED", "TRANSP:TRANSPARENT", "END:VEVENT"];
}

// The same already-published occurrence can move when a native calendar
// corrects a civil date. Retain the old per-year identity on both feed routes.
export function observanceIcsIdentity(item: { id: string; dateISO: string; calendarSystem: string; traditions: readonly string[] }, publishedUid?: string): { uid: string; sequence?: number } {
  if (item.id === 'nayrouz' && item.calendarSystem === 'coptic' && item.traditions.length === 1 && item.traditions[0] === 'coptic-orthodox') {
    const legacyDate = `${item.dateISO.slice(0, 4)}-09-11`;
    return { uid: `${item.id}-${legacyDate}@santosdodia.com`, sequence: item.dateISO === legacyDate ? undefined : 1 };
  }
  return { uid: publishedUid ?? `${item.id}-${item.dateISO}@santosdodia.com` };
}
