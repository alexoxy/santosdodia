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
function validLocale(value:unknown):value is StaticLocale{return typeof value==="string"&&Object.hasOwn(STATIC_LOCALES,value)}
function indexFromBuild():StaticEntry[]{
  try {
    const raw:unknown=JSON.parse(process.env.NEXT_PUBLIC_SDD_EDITORIAL_INDEX??"[]");
    if(!Array.isArray(raw))return [];
    return raw.filter((x):x is StaticEntry=>x&&validLocale(x.locale)&&
      typeof x.observanceId==="string"&&typeof x.profileId==="string"&&typeof x.slug==="string"&&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.slug));
  }catch{return [];}
}
const entries=indexFromBuild();
const pathFor=(entry:StaticEntry)=>STATIC_LOCALES[entry.locale].prefix+entry.slug;
export function approvedStaticProfileHref(observanceId:string,profileId:string|null,locale:string):string|null{
  const entry=entries.find(x=>STATIC_LOCALES[x.locale].ui===locale && x.observanceId===observanceId &&
    (profileId===null||x.profileId===profileId||profileId===observanceId));
  return entry?pathFor(entry):null;
}
export function approvedStaticSitemapPaths():string[]{return process.env.NEXT_PUBLIC_SDD_EDITORIAL_PUBLIC==="1" ? entries.map(pathFor) : []}
