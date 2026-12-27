import { SEO_LOCALES,isSeoLocale } from '../../../../lib/international-seo';
import { internationalPageResponse } from '../../../../lib/international-seo-render';

export const dynamic='force-static';
export const dynamicParams=false;
export function generateStaticParams(){return SEO_LOCALES.map(language=>({language}))}
export async function GET(_request:Request,{params}:{params:Promise<{language:string}>}){
 const {language}=await params;
 if(!isSeoLocale(language))return new Response('Not found',{status:404});
 return internationalPageResponse(language,'/calendar/subscribe');
}
