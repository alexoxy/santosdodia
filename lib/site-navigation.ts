import { localeLabels, ui, type Locale } from './i18n';
import { READY_PUBLIC_LOCALES } from './public-locale-policy';
import { localeOptionLabel } from './locale-coverage';
import { traditionLabel, TRADITIONS } from '../data/observances';
import { liturgyLabel } from './liturgy-i18n';
import { getFeatureCopy } from './feature-copy';
import { getInstitutionalCopy } from './institutional-copy';
import { editorialGuideIndexCopy } from './editorial-guide-index-copy';
import { localizedPath,seoLocale } from './international-seo';
import { browserFavoritesCopy } from './browser-favorites-copy';

const skipLabels: Partial<Record<Locale,string>> = {
 en:'Skip to content',pt:'Saltar para o conteúdo',es:'Saltar al contenido',fr:'Aller au contenu',
 de:'Zum Inhalt springen',it:'Vai al contenuto',pl:'Przejdź do treści',ru:'Перейти к содержимому',
 fil:'Lumaktaw sa nilalaman',sw:'Ruka hadi kwenye maudhui'
};
const churchLabels: Partial<Record<Locale,string>> = {
 en:'Churches',pt:'Igrejas',es:'Iglesias',fr:'Églises',de:'Kirchen',it:'Chiese',pl:'Kościoły',
 ru:'Церкви',fil:'Mga Simbahan',sw:'Makanisa'
};
const leaderLabels: Partial<Record<Locale,string>> = {
 en:'Christian leaders',pt:'Líderes cristãos',es:'Líderes cristianos',fr:'Responsables chrétiens',
 de:'Christliche Leitung',it:'Leader cristiani',pl:'Liderzy chrześcijańscy',ru:'Христианские лидеры',
 fil:'Mga lider Kristiyano',sw:'Viongozi wa Kikristo'
};
const pilgrimageLabels: Record<Locale,string> = {
 en:'Pilgrimages',pt:'Peregrinar',es:'Peregrinar',fr:'Pèlerinages',de:'Pilgerziele',it:'Pellegrinaggi',pl:'Pielgrzymki',
 ru:'Паломничества',fil:'Paglalakbay-dalangin',sw:'Hija'
};
const prayLabels: Record<Locale,string> = {
 en:'Pray',pt:'Rezar',es:'Rezar',fr:'Prier',de:'Beten',it:'Pregare',pl:'Módl się',ru:'Молитва',fil:'Manalangin',sw:'Omba'
};
const savedLabels: Record<Locale,string> = {
 en:'Saved',pt:'Guardados',es:'Guardados',fr:'Enregistrés',de:'Gespeichert',it:'Salvati',pl:'Zapisane',ru:'Сохранённые',fil:'Naka-save',sw:'Zilizohifadhiwa'
};
const languageLabels:Record<Locale,string>={
 en:'Language',pt:'Idioma',es:'Idioma',fr:'Langue',it:'Lingua',de:'Sprache',pl:'Język',ru:'Язык',fil:'Wika',sw:'Lugha'
};
const primaryNavLabels:Record<Locale,string>={
 en:'Primary navigation',pt:'Navegação principal',es:'Navegación principal',fr:'Navigation principale',it:'Navigazione principale',
 de:'Hauptnavigation',pl:'Nawigacja główna',ru:'Основная навигация',fil:'Pangunahing nabigasyon',sw:'Urambazaji mkuu'
};
const mobileNavLabels:Record<Locale,string>={
 en:'Primary mobile navigation',pt:'Navegação principal em telemóvel',es:'Navegación principal móvil',fr:'Navigation mobile principale',it:'Navigazione mobile principale',
 de:'Mobile Hauptnavigation',pl:'Główna nawigacja mobilna',ru:'Основная мобильная навигация',fil:'Pangunahing nabigasyon sa mobile',sw:'Urambazaji mkuu wa simu'
};
const aboutLabels:Record<Locale,string>={
 en:'About',pt:'Sobre',es:'Sobre el proyecto',fr:'À propos',it:'Chi siamo',de:'Über uns',pl:'O projekcie',ru:'О проекте',fil:'Tungkol',sw:'Kuhusu'
};
const advertisingLabels:Record<Locale,string>={
 en:'Advertising',pt:'Publicidade',es:'Publicidad',fr:'Publicité',it:'Pubblicità',de:'Werbung',pl:'Reklamy',ru:'Реклама',fil:'Anunsyo',sw:'Matangazo'
};

export const privacyChoiceLabels = {
  en:'Privacy and cookie settings',es:'Privacidad y cookies',pt:'Privacidade e cookies',it:'Privacy e cookie',fr:'Confidentialité et cookies',de:'Datenschutz und Cookies',pl:'Prywatność i pliki cookie',ru:'Конфиденциальность и cookie',fil:'Privacy at cookies',sw:'Faragha na vidakuzi',
} as const;
export type SiteNavLink={href:string;label:string;icon?:string;static?:boolean};
export function siteNavigation(locale:Locale){
 const copy=ui[locale],feature=getFeatureCopy(locale),institutional=getInstitutionalCopy(locale);
 const primary:SiteNavLink[]=[{href:'/',label:feature.navToday,icon:'✦'},{href:'/calendar',label:feature.navCalendars,icon:'▦'},{href:'/explore',label:feature.navFind,icon:'⌕'},{href:'/rezar',label:prayLabels[locale],icon:'◇'},{href:'/guardados',label:savedLabels[locale],icon:'☆'}];
 const footer:SiteNavLink[]=[primary[2],primary[1],primary[3],primary[4],{href:localizedPath(seoLocale(locale),'/guides'),label:editorialGuideIndexCopy[seoLocale(locale)].eyebrow,static:true},{href:'/pilgrimages',label:pilgrimageLabels[locale]},{href:'/liturgy',label:liturgyLabel(locale)},{href:'/churches',label:churchLabels[locale]??churchLabels.en!},{href:'/leaders',label:leaderLabels[locale]??leaderLabels.en!},{href:'/holidays',label:feature.navHolidays},{href:'/live',label:feature.navLive},{href:'/about',label:aboutLabels[locale]},{href:'/calendar/api',label:'API'}];
 const legal:SiteNavLink[]=[{href:'/copyright',label:feature.navCopyright},{href:'/privacy',label:institutional.nav.privacy},{href:'/advertising',label:advertisingLabels[locale]},{href:'/terms',label:institutional.nav.terms},{href:localizedPath(seoLocale(locale),'/faq'),label:institutional.nav.faq,static:true},{href:'/corrections',label:institutional.nav.corrections}];
 return { primary,footer,legal,favorites:browserFavoritesCopy(locale),skip:skipLabels[locale]??skipLabels.en!,primaryLabel:primaryNavLabels[locale],mobileLabel:mobileNavLabels[locale],languageLabel:languageLabels[locale],churchLabel:copy.tradition,churches:[{value:'all',label:copy.all},...TRADITIONS.map(value=>({value,label:traditionLabel(copy,value)}))],languages:READY_PUBLIC_LOCALES.map(value=>({value,label:localeOptionLabel(value,localeLabels[value])})),privacyChoice:privacyChoiceLabels[locale],footerDescription:copy.footer,disclaimer:copy.disclaimer };
}
