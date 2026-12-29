import { copticRetirements } from "../../../../lib/coptic-ics-retirement";
import { recoverPortugueseRomanFeed } from "../../../../lib/calendar-feed-recovery";
import { romanRankLabel } from "../../../../lib/litcal-localization";
import type { NextRequest } from "next/server";
import { availableFeeds, parseCategory, parseTradition, traditionLabel, type Tradition } from "../../../../data/observances";
import { getCanonicalPeopleForObservance } from "../../../../data/canonical-person-profiles";
import { cancelledAllDayEventLines, observanceIcsIdentity, escapeIcsText as escapeIcs, serializeIcsLines } from "../../../../lib/ical-serialization";
import { localizedSummary } from "../../../../lib/content-locale";
import { normalizeLocale, ui } from "../../../../lib/i18n";
import { displayObservanceName, displayPatronages } from "../../../../lib/locale-display";
import { getPublicAllObservances, getPublicObservancesForDate } from "../../../../lib/public-observances";
import { mergePublishedCalendarRange } from "../../../../lib/public-calendar-runtime";
import { previousDecemberBridge, rollingCivilYearWindowForUtcInstant } from "../../../../lib/knowledge/rolling-materialization";
import sharedBindings from "../../../../data/portugal-shared-observance-bindings.json";
import { calendarEventUid } from "../../../../lib/calendar-public-adapter";
import { hasReviewedStephenReplacement, needsStephenRetirementTail, stephenCancellationLines, STEPHEN_CANONICAL_UID, STEPHEN_RETIREMENT_DATE, STEPHEN_RETIREMENT_TAIL_END } from "../../../../lib/portugal-ics-retirement";
import { SITE_ORIGIN } from "../../../../lib/site";


const compact=(value:string)=>value.replaceAll("-","");
function nextDate(value:string){const date=new Date(`${value}T00:00:00Z`);date.setUTCDate(date.getUTCDate()+1);return compact(date.toISOString().slice(0,10));}
function feedTradition(value:string):Tradition|undefined{
 if(Object.prototype.hasOwnProperty.call(availableFeeds,value))return availableFeeds[value as keyof typeof availableFeeds] as Tradition|undefined;
 return parseTradition(value);
}
// Allow the two parallel year reads and any retirement proof one shared I/O budget.
const PT_FEED_READ_BUDGET_MS = 3000;
async function readBeforeDeadline<T>(read: Promise<T>, deadline: number): Promise<T | null> {
 let timer: ReturnType<typeof setTimeout> | undefined;
 try {
  return await Promise.race([
   read,
   new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), Math.max(0, deadline - Date.now())); }),
  ]);
 } catch {
  return null;
 } finally {
  clearTimeout(timer);
 }
}
export async function GET(request:NextRequest,context:{params:Promise<{feed:string}>}){
 const{feed:raw}=await context.params,feed=raw.toLowerCase(),all=feed==="all",feedSelection=feedTradition(feed);
 if(!all&&!feedSelection)return new Response("Calendar feed not found.",{status:404});
 const query=request.nextUrl.searchParams,locale=normalizeLocale(query.get("locale")??request.headers.get("accept-language")),copy=ui[locale],
  explicitYear=query.has("year")?Number(query.get("year")):undefined,years=explicitYear?[explicitYear]:rollingCivilYearWindowForUtcInstant(),
  tradition=feedSelection??parseTradition(query.get("tradition")),category=parseCategory(query.get("category")),country=query.get("country")??undefined,filters={tradition,category,country};
 if(years.some(year=>!Number.isInteger(year)||year<1900||year>2200))return new Response("Invalid year.",{status:400});
 const rollingPortuguese = explicitYear === undefined && tradition === "roman-catholic" && country?.toUpperCase() === "PT";
 const fullPortugueseFeed = rollingPortuguese && feed === "roman-catholic" &&
  [...query.keys()].every(key => key === "country" || key === "locale");
 async function recoverOrRetry() {
  const recovered = fullPortugueseFeed && locale === "pt" ? await recoverPortugueseRomanFeed(years[0]) : null;
  return recovered ?? new Response("Calendar temporarily unavailable.", {
   status:503, headers:{"Retry-After":"300","Cache-Control":"no-store","Access-Control-Allow-Origin":"*"}
  });
 }
 const deadline = Date.now() + PT_FEED_READ_BUDGET_MS;
 const reads = Promise.all(years.map(async year=>{
  const curated=getPublicAllObservances(year,locale,filters);
  return mergePublishedCalendarRange(curated,{fromDate:`${year}-01-01`,toDate:`${year}-12-31`,locale,filters});
 }));
 const runtimeYears = rollingPortuguese ? await readBeforeDeadline(reads, deadline) : await reads;
 if (!runtimeYears || (rollingPortuguese && runtimeYears.some(({meta}) => meta.d1.status !== "ok"))) {
  return recoverOrRetry();
 }
 const bridge = fullPortugueseFeed ? previousDecemberBridge(years[0]) : [];
 if (bridge.length) {
  const prior = await readBeforeDeadline(mergePublishedCalendarRange(
   bridge.flatMap(day => getPublicObservancesForDate(day, locale, filters)),
   {fromDate:bridge[0], toDate:bridge[bridge.length - 1], locale, filters}
  ), deadline);
  if (!prior || prior.meta.d1.status !== "ok") return recoverOrRetry();
  const dates = new Set(prior.items.map(item => item.dateISO));
  if (!bridge.every(day => dates.has(day)) ||
      (needsStephenRetirementTail(years[0]) && !hasReviewedStephenReplacement(prior.items, calendarEventUid))) return recoverOrRetry();
  runtimeYears.unshift(prior);
 }
 const items=runtimeYears.flatMap(result=>result.items);
 const coptic = copticRetirements({tradition, category, explicitYear, now: Date.now()});
 const retiredCopticUids = new Set(coptic.map(item => item.uid));
 // Retire only the two displaced public UIDs in the full national subscription.
 const retirements = new Map([
  ["rc:StsBasilGreg-2027-01-02@santosdodia.com", "calculated:roman-portugal:2027-01-02-2027-01-02@santosdodia.com"],
  ["calculated:roman-portugal:2027-01-06-2027-01-06@santosdodia.com", "epiphany-2027-01-06@santosdodia.com"],
 ]);
 const nationalWeek = fullPortugueseFeed && years.includes(2027);
 const previousAnnunciation = "annunciation-2027-03-25@santosdodia.com";
 const displacedWeekday = "calculated:roman-portugal:2027-04-05-2027-04-05@santosdodia.com";
 const transferBinding = sharedBindings.find(binding => binding.curatedId === "annunciation" && binding.dateISO === "2027-04-05");
 const transferDays = nationalWeek ? items.filter(item => item.dateISO === "2027-03-25" || item.dateISO === "2027-04-05") : [];
 const transferred = transferDays.length === 2 && transferBinding &&
   transferDays.some(item => calendarEventUid(item) === "calculated:roman-portugal:2027-03-25-2027-03-25@santosdodia.com" && item.dateISO === "2027-03-25")
   ? transferDays.find(item => item.dateISO === transferBinding.dateISO && item.id === transferBinding.eventId &&
     item.rankCode === transferBinding.rank && item.calendarSystem === "gregorian" && item.countries?.includes("PT") &&
     item.traditions.length === 1 && item.traditions[0] === "roman-catholic" &&
     item.sourceIds.includes("d1:" + transferBinding.occurrenceId))
   : undefined;
 const weekUids = new Set(nationalWeek ? items.filter(item => item.dateISO >= "2027-01-02" &&
  item.dateISO <= "2027-01-07").map(calendarEventUid) : []);
 const revisedWeek = weekUids.has("calculated:roman-portugal:2027-01-03-2027-01-03@santosdodia.com") &&
  [...retirements].every(([current, previous]) => weekUids.has(current) && !weekUids.has(previous));
 // The old shared UID belongs to other traditions. The complete PT Roman
 // feed alone may retire it. A client missing the December refresh must
 // still receive the cancellation in Q1, including after the January bridge expires.
 const stephenReplaced = fullPortugueseFeed && hasReviewedStephenReplacement(items, calendarEventUid);
 let retainedStephenCancellation = false;
 if (fullPortugueseFeed && !bridge.length && needsStephenRetirementTail(years[0])) {
  const historical = await readBeforeDeadline(mergePublishedCalendarRange(
    getPublicObservancesForDate(STEPHEN_RETIREMENT_DATE, locale, filters),
    {fromDate:STEPHEN_RETIREMENT_DATE,toDate:STEPHEN_RETIREMENT_DATE,locale,filters}
  ), deadline);
  retainedStephenCancellation = historical?.meta.d1.status === "ok" &&
    hasReviewedStephenReplacement(historical.items, calendarEventUid);
  // One bounded historical day, never a full expired year. If it cannot
  // prove the reviewed retirement, use only a digest-pinned corrected
  // fallback. Do not invent a cancellation from missing rows.
  if (!retainedStephenCancellation) return recoverOrRetry();
 }
 const withheld=runtimeYears.reduce((total,result)=>total+result.meta.d1.withheldByAdapter,0);
 const calculatedTemporale=runtimeYears.reduce((total,result)=>total+result.meta.calculatedTemporale,0);
 const sourceModes=[...new Set(runtimeYears.map(result=>result.meta.sourceMode))];
 const calendarTitle=tradition?`Santos do Dia — ${traditionLabel(copy,tradition)}`:`Santos do Dia — ${copy.calendarTitle}`;
 const calendarDescription=tradition?`${traditionLabel(copy,tradition)} · ${copy.calendarIntro}`:copy.calendarIntro;
 const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/, "Z");
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//santosdodia.com//Christian Calendar//EN","CALSCALE:GREGORIAN",`NAME:${escapeIcs(calendarTitle)}`,`X-WR-CALNAME:${escapeIcs(calendarTitle)}`,`X-WR-CALDESC:${escapeIcs(calendarDescription)}`,"REFRESH-INTERVAL;VALUE=DURATION:PT6H","X-PUBLISHED-TTL:PT6H",`X-SANTOSDIA-FEED-MODE:${explicitYear?"snapshot":"rolling"}`,`X-SANTOSDIA-YEARS:${years.join(",")}`,`X-SANTOSDIA-SOURCE:${sourceModes.join(",")}`,"X-SANTOSDIA-PUBLIC-PROJECTION:public-truth-v1",`X-SANTOSDIA-CALCULATED-TEMPORALE:${calculatedTemporale}`,`X-SANTOSDIA-WITHHELD:${withheld}`];
 for(const item of items){
  const {uid, sequence} = item === transferred ? {uid: previousAnnunciation, sequence: 1} : observanceIcsIdentity(item, calendarEventUid(item));
  if (retiredCopticUids.has(uid)) return new Response("Calendar temporarily unavailable.", {
   status:503, headers:{"Retry-After":"300","Cache-Control":"no-store"}
  });
  const name=displayObservanceName(item.names,locale,item.name);if(!name)continue;
  const traditions=tradition ? traditionLabel(copy,tradition) : item.traditions.map(value=>traditionLabel(copy,value)).join(", "),patronages=displayPatronages(item.patronages,locale),summary=item.id.startsWith("calculated:") ? undefined : localizedSummary(item,locale)?.text;
  const rank = item.traditions.length === 1 && item.traditions[0] === "roman-catholic"
    ? romanRankLabel(item.rankCode, locale) : undefined;

  const people = getCanonicalPeopleForObservance(item.id);
  const profile = people.length === 1 && people[0].category === item.category ? people[0] : undefined;
  const eventPath = profile
    ? `/saint/${encodeURIComponent(profile.id)}?date=${item.dateISO}`
    : `/day/${item.dateISO}`;
  const description = [traditions, rank, summary, patronages.length ? `${copy.patronage}: ${patronages.join(", ")}` : undefined,
    `${SITE_ORIGIN}${eventPath}`].filter(Boolean).join("\n");
  const revision = sequence === 1 || (revisedWeek && weekUids.has(uid)) ? ["SEQUENCE:1"] : [];
  lines.push("BEGIN:VEVENT",`UID:${uid}`,...revision,`DTSTAMP:${stamp}`,`DTSTART;VALUE=DATE:${compact(item.dateISO)}`,`DTEND;VALUE=DATE:${nextDate(item.dateISO)}`,`SUMMARY:${escapeIcs(name)}`,`DESCRIPTION:${escapeIcs(description)}`,`CATEGORIES:${escapeIcs(copy[item.category])},${escapeIcs(traditions)}`,`URL:${SITE_ORIGIN}${eventPath}`,"TRANSP:TRANSPARENT","END:VEVENT");
  if (item === transferred) lines.push(...cancelledAllDayEventLines(displacedWeekday, item.dateISO, stamp));
  if (stephenReplaced && uid === STEPHEN_CANONICAL_UID) lines.push(...stephenCancellationLines(stamp));
  const retired = revisedWeek && retirements.get(uid);
  if (retired) lines.push(...cancelledAllDayEventLines(retired, item.dateISO, stamp));
 }
 for (const item of coptic) lines.push(...cancelledAllDayEventLines(item.uid, item.dateISO, stamp));
 if (retainedStephenCancellation) lines.push(...stephenCancellationLines(stamp));
 lines.push("END:VCALENDAR");
 let cacheControl = "public, s-maxage=21600, stale-while-revalidate=86400";
 if (explicitYear === undefined && tradition === "roman-catholic" && country?.toUpperCase() === "PT") {
  // The URL stays the same when the first year of the rolling feed expires.
  const windowEnd = bridge.length ? Date.UTC(years[0], 0, 8) : fullPortugueseFeed && needsStephenRetirementTail(years[0])
   ? STEPHEN_RETIREMENT_TAIL_END : Date.UTC(years[0] + 1, 0, 1);
  const secondsLeft = Math.floor((windowEnd - Date.now()) / 1000);
  const fresh = Math.min(21600, Math.max(0, secondsLeft));
  const stale = Math.min(86400, Math.max(0, secondsLeft - fresh));
  cacheControl = secondsLeft > 0
   ? `public, max-age=0, s-maxage=${fresh}, stale-while-revalidate=${stale}`
   : "no-store";
 }
 if (coptic.length) {
  const remaining = Math.floor((Math.min(...coptic.map(item => item.expiresAt)) - Date.now()) / 1000);
  if (remaining <= 108000) cacheControl = remaining > 0
   ? `public, s-maxage=${Math.min(21600, remaining)}, must-revalidate` : "no-store";
 }
 return new Response(serializeIcsLines(lines),{headers:{"Content-Type":"text/calendar; charset=utf-8","Content-Disposition":`inline; filename="santos-do-dia-${feed}.ics"`,"Cache-Control":cacheControl,"Access-Control-Allow-Origin":"*"}});
}
