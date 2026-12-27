'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { localeLabels, type Locale } from '../../lib/i18n';
import { READY_PUBLIC_LOCALES } from '../../lib/public-locale-policy';
import { localeOptionLabel } from '../../lib/locale-coverage';
import { traditionClass, traditionLabel, TRADITIONS } from '../../data/observances';
import { liturgyLabel } from '../../lib/liturgy-i18n';
import { getFeatureCopy } from '../../lib/feature-copy';
import { getInstitutionalCopy } from '../../lib/institutional-copy';
import { ADSENSE_SIDEBAR_SLOT, ADSENSE_TOP_SLOT, isAdUnitActive, usesSharedAdFrame } from '../../lib/adsense';
import AdSlot from './AdSlot';
import PrivacyChoicesLink from './PrivacyChoicesLink';
import { localizedPath,seoLocale } from '../../lib/international-seo';
import { useLanguage, type ChurchPreference } from './LanguageProvider';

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

export default function SiteChrome({ children }: { children: React.ReactNode }) {
 const pathname=usePathname();
 const { locale, setLocale, copy, church, setChurch } = useLanguage();
 const feature=getFeatureCopy(locale);
 const institutional=getInstitutionalCopy(locale);
 const churchColourClass=church==='all'?'church-all':traditionClass(church);
 const pilgrimage=pilgrimageLabels[locale];
 const pray=prayLabels[locale];
 const saved=savedLabels[locale];
 const sharedAdFrame=usesSharedAdFrame(pathname);
 const topAdActive=sharedAdFrame&&isAdUnitActive(ADSENSE_TOP_SLOT);
 const sidebarAdActive=sharedAdFrame&&isAdUnitActive(ADSENSE_SIDEBAR_SLOT);
 const isActive=(href:string)=>href==='/'?pathname==='/':pathname.startsWith(href);
 const navLink=(href:string,label:string,icon?:string)=><Link href={href} aria-current={isActive(href)?'page':undefined} className={isActive(href)?'is-active':undefined}>{icon?<span aria-hidden="true">{icon}</span>:null}<small>{label}</small></Link>;
 return <div className="site-shell">
  <a className="skip-link" href="#main-content">{skipLabels[locale]??skipLabels.en}</a>
  <header className="site-header"><div className="header-inner">
   <Link className="brand" href="/" aria-label="Santos do Dia"><span className="brand-mark" aria-hidden="true"><span>✦</span></span><span className="brand-word">santosdodia<span>.com</span></span></Link>
   <nav className="main-nav" aria-label={primaryNavLabels[locale]}>
    <Link href="/" aria-current={isActive('/')?'page':undefined}>{feature.navToday}</Link>
    <Link href="/calendar" aria-current={isActive('/calendar')?'page':undefined}>{feature.navCalendars}</Link>
    <Link href="/explore" aria-current={isActive('/explore')?'page':undefined}>{feature.navFind}</Link>
    <Link href="/rezar" aria-current={isActive('/rezar')?'page':undefined}>{pray}</Link>
    <Link href="/guardados" aria-current={isActive('/guardados')?'page':undefined}>{saved}</Link>
   </nav>
   <div className="preference-pickers">
    <label className={`church-picker ${churchColourClass}`}><span className="sr-only">{copy.tradition}</span><span className="picker-colour" aria-hidden="true"/><select value={church} onChange={event=>setChurch(event.target.value as ChurchPreference)}><option value="all">{copy.all}</option>{TRADITIONS.map(value=><option key={value} value={value}>{traditionLabel(copy,value)}</option>)}</select></label>
    <label className="language-picker"><span className="sr-only">{languageLabels[locale]}</span><select value={locale} onChange={event => setLocale(event.target.value as Locale)}>{READY_PUBLIC_LOCALES.map(value => <option key={value} value={value}>{localeOptionLabel(value,localeLabels[value])}</option>)}</select></label>
   </div>
  </div></header>
  <main className={`site-main${sidebarAdActive?' site-main-with-ad-rail':''}`} id="main-content" tabIndex={-1}>
   {topAdActive?<div className="site-top-ad"><AdSlot slot={ADSENSE_TOP_SLOT} placement="top"/></div>:null}
   <div className={`site-monetized-grid${sidebarAdActive?' has-ad-rail':''}`}>
    <div className="site-content-frame">{children}</div>
    {sidebarAdActive?<aside className="site-ad-sidebar-rail"><AdSlot slot={ADSENSE_SIDEBAR_SLOT} placement="sidebar"/></aside>:null}
   </div>
  </main>
  <nav className="mobile-product-nav" aria-label={mobileNavLabels[locale]}>
   {navLink('/',feature.navToday,'✦')}
   {navLink('/calendar',feature.navCalendars,'▦')}
   {navLink('/explore',feature.navFind,'⌕')}
   {navLink('/rezar',pray,'◇')}
   {navLink('/guardados',saved,'☆')}
  </nav>
  <footer className="site-footer"><div className="footer-grid">
   <div><div className="brand footer-brand"><span className="brand-mark small" aria-hidden="true"><span>✦</span></span><span className="brand-word">santosdodia<span>.com</span></span></div><p>{copy.footer}</p></div>
   <div className="footer-links"><Link href="/explore">{feature.navFind}</Link><Link href="/calendar">{feature.navCalendars}</Link><Link href="/rezar">{pray}</Link><Link href="/guardados">{saved}</Link><Link href="/pilgrimages">{pilgrimage}</Link><Link href="/liturgy">{liturgyLabel(locale)}</Link><Link href="/churches">{churchLabels[locale]??churchLabels.en}</Link><Link href="/leaders">{leaderLabels[locale]??leaderLabels.en}</Link><Link href="/holidays">{feature.navHolidays}</Link><Link href="/live">{feature.navLive}</Link><Link href="/about">{aboutLabels[locale]}</Link><Link href="/calendar/api">API</Link></div>
  </div><div className="footer-bottom"><span>© {new Date().getFullYear()} santosdodia.com</span><div className="footer-legal-links"><Link href="/copyright">{feature.navCopyright}</Link><Link href="/privacy">{institutional.nav.privacy}</Link><PrivacyChoicesLink/><Link href="/advertising">{advertisingLabels[locale]}</Link><Link href="/terms">{institutional.nav.terms}</Link><a href={localizedPath(seoLocale(locale),'/faq')}>{institutional.nav.faq}</a><Link href="/corrections">{institutional.nav.corrections}</Link><span>{copy.disclaimer}</span></div></div></footer>
 </div>
}
