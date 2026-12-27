import type { Metadata } from 'next';
import { getInstitutionalCopy } from '../../lib/institutional-copy';
import { requestPublicLocale } from '../../lib/request-public-locale';
import { localizedMetadata } from '../../lib/international-seo';
import InstitutionalPage from '../components/InstitutionalPage';

export async function generateMetadata():Promise<Metadata>{
 const locale=await requestPublicLocale();
 const page=getInstitutionalCopy(locale).pages.faq;
 return localizedMetadata(locale,'/faq',page.title,page.intro);
}
export default function FaqPage(){return <InstitutionalPage kind="faq"/>}
