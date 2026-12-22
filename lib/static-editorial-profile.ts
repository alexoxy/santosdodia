// Only immutable approved public routing metadata is injected at build time.
// No per-request Dropbox or editorial content retrieval.
type StaticEntry={observanceId:string;profileId:string;locale:"pt-PT";slug:string};
function indexFromBuild():StaticEntry[]{
  try {
    const raw:unknown=JSON.parse(process.env.NEXT_PUBLIC_SDD_EDITORIAL_INDEX??"[]");
    if(!Array.isArray(raw))return [];
    return raw.filter((x):x is StaticEntry=>x&&x.locale==="pt-PT"&&
      typeof x.observanceId==="string"&&typeof x.profileId==="string"&&typeof x.slug==="string"&&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.slug));
  }catch{return [];}
}
const entries=indexFromBuild();
export function approvedStaticProfileHref(observanceId:string,profileId:string|null,locale:string):string|null{
  if(locale!=="pt")return null;
  const entry=entries.find(x=>x.observanceId===observanceId && (profileId===null||x.profileId===profileId||profileId===observanceId));
  return entry?"/pt/santo/"+entry.slug:null;
}
export function approvedStaticSitemapPaths():string[]{return process.env.NEXT_PUBLIC_SDD_EDITORIAL_PUBLIC==="1" ? entries.map(x=>"/pt/santo/"+x.slug) : []}
