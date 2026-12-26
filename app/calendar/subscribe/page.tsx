import type { Metadata } from 'next';
import CalendarProductNav from '../../components/CalendarProductNav';
import CalendarSyncCenter from '../../components/CalendarSyncCenter';
import { requestPublicLocale } from '../../../lib/request-public-locale';

const metadataCopy = {
  en:{title:'My Christian calendar',description:'Subscribe to a reviewed Christian liturgical calendar in Apple Calendar, Google Calendar or Outlook, with a permanent subscription address.'},
  pt:{title:'O meu calendário cristão',description:'Subscreva um calendário litúrgico cristão revisto no Apple Calendar, Google Calendar ou Outlook, com um endereço de subscrição permanente.'},
  es:{title:'Mi calendario cristiano',description:'Suscríbete a un calendario litúrgico cristiano revisado en Apple Calendar, Google Calendar u Outlook, con una dirección de suscripción permanente.'},
  it:{title:'Il mio calendario cristiano',description:'Abbonati a un calendario liturgico cristiano revisionato in Apple Calendar, Google Calendar o Outlook, con un indirizzo di abbonamento permanente.'},
} as const;

export async function generateMetadata():Promise<Metadata>{
  const locale = await requestPublicLocale();
  const copy = metadataCopy[locale as keyof typeof metadataCopy] ?? metadataCopy.en;
  return {title:copy.title,description:copy.description,alternates:{canonical:'/calendar/subscribe'},robots:{index:false,follow:true}};
}

export default function CalendarSubscribePage(){
  return <div className="page-stack"><CalendarProductNav/><CalendarSyncCenter/></div>;
}
