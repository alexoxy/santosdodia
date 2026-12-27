import type { EditorialGuide } from '../data/editorial-guides';
import { SOURCE_CATALOG } from '../data/observances';
import { getSaintBiographyRecord } from '../data/saint-biography-registry';
import type { Locale } from './i18n';
import { getPublicAllObservances } from './public-observances';

export function guideSources(guide:EditorialGuide,locale:Locale,ui:{calendarSource:string;biographySource:string}){
 const year=new Date().getUTCFullYear();
 const observances=getPublicAllObservances(year,locale).filter(item=>guide.observanceIds.includes(item.id));
 const calendarSources=observances.flatMap(item=>item.sourceIds).map(id=>SOURCE_CATALOG.find(source=>source.id===id)).filter((source):source is NonNullable<typeof source>=>Boolean(source)).map(source=>({name:source.name,url:source.url,publisher:source.authority,kind:ui.calendarSource}));
 const biographySources=guide.profileIds.flatMap(id=>getSaintBiographyRecord(id)?.sources??[]).map(source=>({name:source.name,url:source.url,publisher:source.publisher,kind:ui.biographySource}));
 return [...new Map([...calendarSources,...biographySources].map(source=>[source.url,source])).values()];
}

