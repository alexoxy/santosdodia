import type { Metadata } from 'next';
import { getInstitutionalCopy } from '../../lib/institutional-copy';
import { requestPublicLocale } from '../../lib/request-public-locale';
import InstitutionalPage from '../components/InstitutionalPage';

export async function generateMetadata():Promise<Metadata>{
 const page=getInstitutionalCopy(await requestPublicLocale()).pages.corrections;
 return {title:page.title,description:page.intro,alternates:{canonical:'/corrections'}};
}
export default function CorrectionsPage(){return <InstitutionalPage kind="corrections"/>}
