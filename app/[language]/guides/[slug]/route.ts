import { SEO_LOCALES,isSeoLocale } from '../../../../lib/international-seo';
import { internationalPageResponse } from '../../../../lib/international-seo-render';
import { EDITORIAL_GUIDES } from '../../../../data/editorial-guides';

export const dynamic='force-static';
export const dynamicParams=false;
export function generateStaticParams(){return SEO_LOCALES.flatMap(language=>EDITORIAL_GUIDES.map(g=>({language,slug:g.slug})))}
export async function GET(_request:Request,{params}:{params:Promise<{language:string;slug:string}>}){
 const {language,slug}=await params;
 if(!isSeoLocale(language))return new Response('Not found',{status:404});
 return internationalPageResponse(language,`/guides/${slug}`);
}
