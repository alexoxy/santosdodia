import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../lib/ical-serialization.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {escapeIcsText,foldIcsLine,serializeIcsLines}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const unfold=value=>value.replace(/\r\n[ \t]/g,'');

test('RFC folding uses 75 UTF-8 octets including the continuation space, preserving logical values',()=>{
  for(const text of ['SUMMARY:'+ 'a'.repeat(67),'SUMMARY:'+ 'a'.repeat(68),'DESCRIPTION:'+ 'Nossa Senhora de Fátima, São João — '.repeat(12),'DESCRIPTION:'+ '𐍈é'.repeat(60)]){
    const folded=foldIcsLine(text);
    assert.equal(unfold(folded),text);
    for(const line of folded.split('\r\n'))assert.ok(Buffer.byteLength(line)<=75);
  }
  assert.equal(escapeIcsText('a\r\nb\rc\n,;\\'),'a\\nb\\nc\\n\\,\\;\\\\');
  assert.throws(()=>foldIcsLine('SUMMARY:unsafe\nUID:injected'),/Unescaped newline/);
});
test('subscription collection retains IDs, all-day dates and proper CRLF without scheduling METHOD',()=>{
  const uid='mary-2027-02-11@santosdodia.com';
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20261226T170000Z','DTSTART;VALUE=DATE:20270211','DTEND;VALUE=DATE:20270212','SUMMARY:Nossa Senhora de Lourdes','DESCRIPTION:'+escapeIcsText('Celebração católica romana de Nossa Senhora de Lourdes a 11 de fevereiro.'),'END:VEVENT','END:VCALENDAR'];
  const wire=serializeIcsLines(lines);
  assert.equal(unfold(wire),lines.join('\r\n')+'\r\n');
  assert.ok(wire.includes('UID:'+uid));
  assert.doesNotMatch(wire,/METHOD:PUBLISH|Validação:|Fontes:/);
});
test('both public feed routes use the common serializer and keep internal provenance out of VEVENT descriptions',async()=>{
  for(const path of ['../app/api/ical/[feed]/route.ts','../app/api/ical/saint/[id]/route.ts']){
    const source=await readFile(new URL(path,import.meta.url),'utf8');
    assert.match(source,/serializeIcsLines\(lines\)/);
    assert.doesNotMatch(source,/validationStatusLabel|copy\.validation|copy\.navSources|item\.sourceIds|METHOD:PUBLISH/);
  }
});
