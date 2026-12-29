// Only immutable approved public routing metadata is injected at build time.
// Language and calendar jurisdiction are independent; no runtime source fetch.
const STATIC_LOCALES={
  "pt-PT":{ui:"pt",prefix:"/pt/santo/"},
  en:{ui:"en",prefix:"/en/saint/"},
  es:{ui:"es",prefix:"/es/santo/"},
  it:{ui:"it",prefix:"/it/santo/"},
} as const;
type StaticLocale=keyof typeof STATIC_LOCALES;
type StaticEntry={observanceId:string;profileId:string;locale:StaticLocale;slug:string};
type WikiEntry={kind:'wiki';conceptId:string;locale:StaticLocale;slug:string};
function rawIndex():unknown[]{try{const raw:unknown=JSON.parse(process.env.NEXT_PUBLIC_SDD_EDITORIAL_INDEX??'[]');return Array.isArray(raw)?raw:[]}catch{return []}}
function validLocale(value:unknown):value is StaticLocale{return typeof value==="string"&&Object.hasOwn(STATIC_LOCALES,value)}
function indexFromBuild():StaticEntry[]{
  try {
    const raw=rawIndex() as StaticEntry[];
    return raw.filter((x):x is StaticEntry=>x&&validLocale(x.locale)&&
      typeof x.observanceId==="string"&&typeof x.profileId==="string"&&typeof x.slug==="string"&&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.slug));
  }catch{return [];}
}
const entries=indexFromBuild();
const wikiEntries=rawIndex().filter((x):x is WikiEntry=>{if(!x||typeof x!=='object')return false;const e=x as WikiEntry;return e.kind==='wiki'&&typeof e.conceptId==='string'&&validLocale(e.locale)&&typeof e.slug==='string'&&e.slug!=='indice'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.slug)});
const pathFor=(entry:StaticEntry)=>STATIC_LOCALES[entry.locale].prefix+entry.slug;
export function approvedStaticProfileHref(observanceId:string,profileId:string|null,locale:string):string|null{
  const entry=entries.find(x=>STATIC_LOCALES[x.locale].ui===locale && x.observanceId===observanceId &&
    (profileId===null||x.profileId===profileId||profileId===observanceId));
  return entry?pathFor(entry):null;
}
export function approvedStaticWikiPaths():string[]{if(process.env.NEXT_PUBLIC_SDD_EDITORIAL_PUBLIC!=='1')return [];return [...new Set(wikiEntries.flatMap(e=>['/'+STATIC_LOCALES[e.locale].ui+'/wiki/indice','/'+STATIC_LOCALES[e.locale].ui+'/wiki/'+e.slug]))]}
export function approvedStaticSitemapPaths():string[]{return process.env.NEXT_PUBLIC_SDD_EDITORIAL_PUBLIC==="1" ? [...entries.map(pathFor),...approvedStaticWikiPaths()] : []}
