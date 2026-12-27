import type { Metadata } from 'next';
import { getInstitutionalCopy } from '../../lib/institutional-copy';
import { requestPublicLocale } from '../../lib/request-public-locale';
import InstitutionalPage from '../components/InstitutionalPage';

export async function generateMetadata():Promise<Metadata>{
 const page=getInstitutionalCopy(await requestPublicLocale()).pages.faq;
 return {title:page.title,description:page.intro,alternates:{canonical:'/faq'}};
}
export default function FaqPage(){return <InstitutionalPage kind="faq"/>}
