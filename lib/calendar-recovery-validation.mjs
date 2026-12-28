// A recovery edition may be trusted only after an exact digest/approval check.
// This shared structural gate deliberately does not infer liturgical authority.
const retiredStephen = 'stephen-first-martyr-2026-12-26@santosdodia.com';
const canonicalStephen = 'rc:StStephenProtomartyr-2026-12-26@santosdodia.com';
const isoDay = d => d.toISOString().slice(0,10).replaceAll('-','');
function dayAfter(value) {
  if (!/^\d{8}$/.test(value)) return null;
  const date = new Date(`${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6,8)}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || isoDay(date) !== value) return null;
  date.setUTCDate(date.getUTCDate()+1);
  return isoDay(date);
}
function one(lines,prefix) {
  const matches=lines.filter(line=>line.startsWith(prefix));
  return matches.length===1?matches[0].slice(prefix.length):null;
}
export function inspectPortugueseRecovery(body, {year, bridge=[], stephen='unrestricted'}, visitEvent) {
  const fail=reason=>({valid:false,reason});
  if (!Number.isInteger(year)||year<1900||year>2199||typeof body!=='string'||!body.endsWith('END:VCALENDAR\r\n')) return fail('invalid calendar envelope');
  const blocks=body.split('\r\nBEGIN:VEVENT\r\n');
  const headers=blocks[0].split('\r\n');
  if(headers[0]!=='BEGIN:VCALENDAR'||one(headers,'X-SANTOSDIA-FEED-MODE:')!=='rolling'||one(headers,'X-SANTOSDIA-YEARS:')!==`${year},${year+1}`)return fail('wrong feed window');
  const expected=new Set(bridge.map(value=>value.replaceAll('-','')));
  for(let date=new Date(Date.UTC(year,0,1)),end=Date.UTC(year+2,0,1);date.getTime()<end;date.setUTCDate(date.getUTCDate()+1))expected.add(isoDay(date));
  const seen=new Set(),uids=new Set();let active=0,cancelled=0,old=0,canonical=0;
  for(let i=1;i<blocks.length;i++){
    const final=i===blocks.length-1, ending=final?'\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n':'\r\nEND:VEVENT';
    const block=blocks[i];if(!block.endsWith(ending))return fail('incomplete event');
    const lines=block.slice(0,-ending.length).replace(/\r\n[ \t]/g,'').split('\r\n');
    if(lines.some(line=>line==='BEGIN:VEVENT'||line==='END:VEVENT'))return fail('nested event');
    const uid=one(lines,'UID:'),start=one(lines,'DTSTART;VALUE=DATE:'),end=one(lines,'DTEND;VALUE=DATE:');
    if(!uid||uids.has(uid)||!start||!end||dayAfter(start)!==end)return fail('duplicate or malformed event identity/date');
    uids.add(uid);
    visitEvent?.(uid, lines);
    const cancellation=lines.includes('STATUS:CANCELLED');
    if(cancellation){
      if(one(lines,'STATUS:')!=='CANCELLED'||!/^[1-9]\d*$/.test(one(lines,'SEQUENCE:')??''))return fail('invalid cancellation');
      if(!expected.has(start)&&!(uid===retiredStephen&&start==='20261226'&&stephen==='cancelled-only'))return fail('cancelled event outside edition');
      if(uid===retiredStephen){if(start!=='20261226'||end!=='20261227'||one(lines,'SEQUENCE:')!=='1')return fail('invalid Stephen retirement');old++;}
      if(uid===canonicalStephen)return fail('canonical Stephen cannot be retired');
      cancelled++;
    }else{
      if(!expected.has(start)||uid===retiredStephen)return fail('active event outside edition or retired identity');
      if(uid===canonicalStephen){if(start!=='20261226')return fail('invalid canonical Stephen date');canonical++;}
      seen.add(start);active++;
    }
  }
  if(seen.size!==expected.size)return fail('missing active civil date');
  if(stephen==='active-cancelled'&&(old!==1||canonical!==1))return fail('missing exact active/retired Stephen pair');
  if(stephen==='cancelled-only'&&(old!==1||canonical!==0))return fail('wrong Stephen tail');
  if(stephen==='absent'&&(old||canonical))return fail('expired Stephen identity');
  return {valid:true,days:seen.size,active,cancelled,uidCount:uids.size};
}
