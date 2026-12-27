import type { Metadata } from 'next';
import { getInstitutionalCopy } from '../../lib/institutional-copy';
import { requestPublicLocale } from '../../lib/request-public-locale';
import AdvertisingPrivacyNotice from '../components/AdvertisingPrivacyNotice';
import InstitutionalPage from '../components/InstitutionalPage';

export async function generateMetadata():Promise<Metadata>{
 const page=getInstitutionalCopy(await requestPublicLocale()).pages.privacy;
 return {title:page.title,description:page.intro,alternates:{canonical:'/privacy'}};
}
export default function PrivacyPage(){return <><InstitutionalPage kind="privacy"/><AdvertisingPrivacyNotice/></>}
