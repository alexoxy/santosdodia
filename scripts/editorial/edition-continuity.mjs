import {readApproval,routeFor,sha256} from './approved-edition.mjs';

// The previous *published* approval must be supplied by the release operator,
// not discovered from a mutable Dropbox file or inferred from the next edition.
// This keeps incremental editorial batches from accidentally deleting routes.
export function assertEditionContinuity({approvalBytes,approvalDigest,mode,previousBytes,previousDigest}){
  const next=readApproval(approvalBytes,approvalDigest,'production');
  if(mode==='first-edition'){
    if(next.entries.some(e=>e.legacyVersion===1))throw new Error('Legacy biography requires published predecessor');
    if(previousBytes!==undefined||previousDigest!==undefined)throw new Error('First edition cannot have a predecessor');
    return sha256('first-edition');
  }
  if(mode!=='retain-published'||previousBytes===undefined||previousDigest===undefined)throw new Error('Explicit published predecessor required');
  const previous=readApproval(previousBytes,previousDigest,'production');
  if(previous.schemaVersion>next.schemaVersion)throw new Error('Editorial schema downgrade forbidden');
  const byRoute=new Map(next.entries.map(e=>[routeFor(e),e]));
  const context=(e,a)=>a.schemaVersion===1||e.legacyVersion===1?{tradition:'roman-catholic',country:'PT'}:e.calendarContext;
  // Schema 3 can retain an unchanged schema-1 page byte-for-byte, never grant new legacy exceptions.
  for(const entry of next.entries.filter(e=>e.legacyVersion===1)){
    const old=previous.entries.find(e=>routeFor(e)===routeFor(entry));
    if(!old||(previous.schemaVersion!==1&&old.legacyVersion!==1)||['sourceId','revision','sha256','snapshotId','snapshotRevision','profileId','observanceId','locale','slug'].some(k=>old[k]!==entry[k]))throw new Error('Invalid legacy biography continuity');
  }
  for(const old of previous.entries){
    const current=byRoute.get(routeFor(old));
    if(!current)throw new Error('Previously approved editorial route omitted');
    const before=context(old,previous),after=context(current,next);
    if((current.kind??'saint')!==(old.kind??'saint')||current.conceptId!==old.conceptId||current.profileId!==old.profileId||current.observanceId!==old.observanceId||current.locale!==old.locale||
      before.tradition!==after.tradition||before.country!==after.country)throw new Error('Previously approved editorial identity or context changed');
  }
  return sha256('retain-published:'+previousDigest);
}
