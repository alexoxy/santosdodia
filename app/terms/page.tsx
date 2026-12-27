import type { Metadata } from 'next';
import { getInstitutionalCopy } from '../../lib/institutional-copy';
import { requestPublicLocale } from '../../lib/request-public-locale';
import InstitutionalPage from '../components/InstitutionalPage';

export async function generateMetadata():Promise<Metadata>{
 const page=getInstitutionalCopy(await requestPublicLocale()).pages.terms;
 return {title:page.title,description:page.intro,alternates:{canonical:'/terms'}};
}
export default function TermsPage(){return <InstitutionalPage kind="terms"/>}
