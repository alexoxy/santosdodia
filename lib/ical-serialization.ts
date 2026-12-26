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
