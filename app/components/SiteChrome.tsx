'use client';
import Link from 'next/link';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import type { Locale } from '../../lib/i18n';
import { traditionClass } from '../../data/observances';
import { ADSENSE_SIDEBAR_SLOT, ADSENSE_TOP_SLOT, isAdUnitActive, usesSharedAdFrame } from '../../lib/adsense';
import { siteNavigation,type SiteNavLink } from '../../lib/site-navigation';
import AdSlot from './AdSlot';
import PrivacyChoicesLink from './PrivacyChoicesLink';
import { useLanguage,type ChurchPreference } from './LanguageProvider';

export default function SiteChrome({ children }: { children: React.ReactNode }) {
 const pathname=usePathname();
 const {locale,setLocale,church,setChurch}=useLanguage();
 const model=siteNavigation(locale);
 const f=model.favorites;
 const churchColourClass=church==='all'?'church-all':traditionClass(church);
 const sharedAdFrame=usesSharedAdFrame(pathname);
 const topAdActive=sharedAdFrame&&isAdUnitActive(ADSENSE_TOP_SLOT);
 const sidebarAdActive=sharedAdFrame&&isAdUnitActive(ADSENSE_SIDEBAR_SLOT);
 const isActive=(href:string)=>href==='/'?pathname==='/':pathname.startsWith(href);
 const navLink=(item:SiteNavLink,mobile=false)=><Link key={item.href} href={item.href} aria-current={isActive(item.href)?'page':undefined} className={mobile&&isActive(item.href)?'is-active':undefined}>{mobile?<><span aria-hidden="true">{item.icon}</span><small>{item.label}</small></>:item.label}</Link>;
 const plainLink=(item:SiteNavLink)=>item.static?<a key={item.href} href={item.href}>{item.label}</a>:<Link key={item.href} href={item.href}>{item.label}</Link>;
 return <div className="site-shell">
  <Script src="/sdd-static-chrome.js" strategy="afterInteractive" />
  <a className="skip-link" href="#main-content">{model.skip}</a>
  <header className="site-header"><div className="header-inner">
   <Link className="brand" href="/" aria-label="Santos do Dia"><span className="brand-mark" aria-hidden="true"><span>✦</span></span><span className="brand-word">santosdodia<span>.com</span></span></Link>
   <nav className="main-nav" aria-label={model.primaryLabel}>{model.primary.map(item=>navLink(item))}</nav>
   <div className="preference-pickers">
    <label className={`church-picker ${churchColourClass}`}><span className="sr-only">{model.churchLabel}</span><span className="picker-colour" aria-hidden="true"/><select value={church} onChange={event=>setChurch(event.target.value as ChurchPreference)}>{model.churches.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
    <label className="language-picker"><span className="sr-only">{model.languageLabel}</span><select value={locale} onChange={event=>setLocale(event.target.value as Locale)}>{model.languages.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
   </div>
  </div></header>
  <main className={`site-main${sidebarAdActive?' site-main-with-ad-rail':''}`} id="main-content" tabIndex={-1}>
   {topAdActive?<div className="site-top-ad"><AdSlot slot={ADSENSE_TOP_SLOT} placement="top"/></div>:null}
   <div className={`site-monetized-grid${sidebarAdActive?' has-ad-rail':''}`}><div className="site-content-frame">{children}</div>{sidebarAdActive?<aside className="site-ad-sidebar-rail"><AdSlot slot={ADSENSE_SIDEBAR_SLOT} placement="sidebar"/></aside>:null}</div>
  </main>
  <nav className="mobile-product-nav" aria-label={model.mobileLabel}>{model.primary.map(item=>navLink(item,true))}</nav>
  <footer className="site-footer"><div className="footer-grid">
   <div><div className="brand footer-brand"><span className="brand-mark small" aria-hidden="true"><span>✦</span></span><span className="brand-word">santosdodia<span>.com</span></span></div><p>{model.footerDescription}</p></div>
   <div className="footer-links">{model.footer.map(plainLink)}</div>
  </div><details className="browser-favorites"><summary>{f.title}</summary><div className="browser-favorites-content"><p>{f.desktop}</p><p>{f.mobile}</p><p>{f.shortcut}</p><p>{f.distinction}</p><button type="button" className="browser-favorites-copy" data-sdd-copy-public data-copied={f.copied} data-manual={f.manual}>{f.copy}</button><input data-sdd-public-link aria-label={f.link} readOnly hidden/><span data-sdd-copy-status role="status"/></div></details><div className="footer-bottom"><span>© {new Date().getFullYear()} santosdodia.com</span><div className="footer-legal-links">{model.legal.slice(0,2).map(plainLink)}<PrivacyChoicesLink/>{model.legal.slice(2).map(plainLink)}<span>{model.disclaimer}</span></div></div></footer>
 </div>;
}
