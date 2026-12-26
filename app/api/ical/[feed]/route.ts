import type { NextRequest } from "next/server";
import { availableFeeds, parseCategory, parseTradition, traditionLabel, type Tradition } from "../../../../data/observances";
import { cancelledAllDayEventLines, escapeIcsText as escapeIcs, observanceIcsIdentity, serializeIcsLines } from "../../../../lib/ical-serialization";
import { localizedSummary } from "../../../../lib/content-locale";
import { normalizeLocale, ui } from "../../../../lib/i18n";
import { displayObservanceName, displayPatronages } from "../../../../lib/locale-display";
import { getPublicAllObservances } from "../../../../lib/public-observances";
import { mergePublishedCalendarRange } from "../../../../lib/public-calendar-runtime";
import { rollingCivilYearWindowForUtcInstant } from "../../../../lib/knowledge/rolling-materialization";
import { copticRetirements } from "../../../../lib/coptic-ics-retirement";
import { SITE_ORIGIN } from "../../../../lib/site";

const compact=(value:string)=>value.replaceAll("-","");
function nextDate(value:string){const date=new Date(`${value}T00:00:00Z`);date.setUTCDate(date.getUTCDate()+1);return compact(date.toISOString().slice(0,10));}
function feedTradition(value:string):Tradition|undefined{
 if(Object.prototype.hasOwnProperty.call(availableFeeds,value))return availableFeeds[value as keyof typeof availableFeeds] as Tradition|undefined;
 return parseTradition(value);
}
export async function GET(request:NextRequest,context:{params:Promise<{feed:string}>}){
 const{feed:raw}=await context.params,feed=raw.toLowerCase(),all=feed==="all",feedSelection=feedTradition(feed);
 if(!all&&!feedSelection)return new Response("Calendar feed not found.",{status:404});
 const query=request.nextUrl.searchParams,locale=normalizeLocale(query.get("locale")??request.headers.get("accept-language")),copy=ui[locale],
  explicitYear=query.has("year")?Number(query.get("year")):undefined,years=explicitYear?[explicitYear]:rollingCivilYearWindowForUtcInstant(),
  tradition=feedSelection??parseTradition(query.get("tradition")),category=parseCategory(query.get("category")),country=query.get("country")??undefined,filters={tradition,category,country};
 if(years.some(year=>!Number.isInteger(year)||year<1900||year>2200))return new Response("Invalid year.",{status:400});
 const runtimeYears=await Promise.all(years.map(async year=>{
  const curated=getPublicAllObservances(year,locale,filters);
  return mergePublishedCalendarRange(curated,{fromDate:`${year}-01-01`,toDate:`${year}-12-31`,locale,filters});
 }));
 const items=runtimeYears.flatMap(result=>result.items);
 const retirements=copticRetirements({tradition,category,explicitYear,now:Date.now()});
 const activeUids=new Set(items.map(item=>observanceIcsIdentity(item).uid));
 // A known retirement cannot coexist with an active event of the same UID.
 // Do not publish a contradictory feed if an upstream release reintroduces it.
 if(retirements.some(item=>activeUids.has(item.uid)))return new Response("Calendar temporarily unavailable.",{status:503,headers:{"Cache-Control":"no-store"}});

 const withheld=runtimeYears.reduce((total,result)=>total+result.meta.d1.withheldByAdapter,0);
 const calculatedTemporale=runtimeYears.reduce((total,result)=>total+result.meta.calculatedTemporale,0);
 const sourceModes=[...new Set(runtimeYears.map(result=>result.meta.sourceMode))];
 const calendarTitle=tradition?`Santos do Dia — ${traditionLabel(copy,tradition)}`:`Santos do Dia — ${copy.calendarTitle}`;
 const calendarDescription=tradition?`${traditionLabel(copy,tradition)} · ${copy.calendarIntro}`:copy.calendarIntro;
 const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/, "Z");
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//santosdodia.com//Christian Calendar//EN","CALSCALE:GREGORIAN",`NAME:${escapeIcs(calendarTitle)}`,`X-WR-CALNAME:${escapeIcs(calendarTitle)}`,`X-WR-CALDESC:${escapeIcs(calendarDescription)}`,"REFRESH-INTERVAL;VALUE=DURATION:PT6H","X-PUBLISHED-TTL:PT6H",`X-SANTOSDIA-FEED-MODE:${explicitYear?"snapshot":"rolling"}`,`X-SANTOSDIA-YEARS:${years.join(",")}`,`X-SANTOSDIA-SOURCE:${sourceModes.join(",")}`,"X-SANTOSDIA-PUBLIC-PROJECTION:public-truth-v1",`X-SANTOSDIA-CALCULATED-TEMPORALE:${calculatedTemporale}`,`X-SANTOSDIA-WITHHELD:${withheld}`];
 for(const item of items){
  const name=displayObservanceName(item.names,locale,item.name);if(!name)continue;
  const traditions=tradition ? traditionLabel(copy,tradition) : item.traditions.map(value=>traditionLabel(copy,value)).join(", "),patronages=displayPatronages(item.patronages,locale),summary=item.id.startsWith("calculated:") ? undefined : localizedSummary(item,locale)?.text;
  const description=[traditions,summary,patronages.length?`${copy.patronage}: ${patronages.join(", ")}`:undefined].filter(Boolean).join("\n");
  const identity=observanceIcsIdentity(item);
  lines.push("BEGIN:VEVENT",`UID:${identity.uid}`,...(identity.sequence===undefined?[]:[`SEQUENCE:${identity.sequence}`]),`DTSTAMP:${stamp}`,`DTSTART;VALUE=DATE:${compact(item.dateISO)}`,`DTEND;VALUE=DATE:${nextDate(item.dateISO)}`,`SUMMARY:${escapeIcs(name)}`,`DESCRIPTION:${escapeIcs(description)}`,`CATEGORIES:${escapeIcs(copy[item.category])},${escapeIcs(traditions)}`,`URL:${SITE_ORIGIN}/day/${item.dateISO}`,"TRANSP:TRANSPARENT","END:VEVENT");
 }
 for(const retirement of retirements)lines.push(...cancelledAllDayEventLines(retirement.uid,retirement.dateISO,stamp));
 lines.push("END:VCALENDAR");
 const remaining=retirements.length?Math.max(0,Math.floor((Math.min(...retirements.map(item=>item.expiresAt))-Date.now())/1000)):undefined;
 const cacheControl=remaining===undefined||remaining>108000?"public, s-maxage=21600, stale-while-revalidate=86400":remaining?`public, s-maxage=${Math.min(21600,remaining)}, must-revalidate`:"no-store";
 return new Response(serializeIcsLines(lines),{headers:{"Content-Type":"text/calendar; charset=utf-8","Content-Disposition":`inline; filename="santos-do-dia-${feed}.ics"`,"Cache-Control":cacheControl,"Access-Control-Allow-Origin":"*"}});
}
