import { siteNavigation,type SiteNavLink } from './site-navigation';
import type { Locale } from './i18n';

const esc=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);
const anchor=(item:SiteNavLink,mobile=false)=>`<a href="${esc(item.href)}">${mobile?`<span aria-hidden="true">${esc(item.icon??'')}</span><small>${esc(item.label)}</small>`:esc(item.label)}</a>`;
const brand=(footer=false)=>`<span class="brand-mark${footer?' small':''}" aria-hidden="true"><span>✦</span></span><span class="brand-word">santosdodia<span>.com</span></span>`;
const options=(items:{value:string;label:string}[],selected:string)=>items.map(item=>`<option value="${esc(item.value)}"${item.value===selected?' selected':''}>${esc(item.label)}</option>`).join('');

// Same navigation model, class names and stylesheet as the interactive shell.
// Static pages preserve editorial HTML without React hydration or Worker calls.
export function staticSiteChrome(locale:Locale){
 const m=siteNavigation(locale);
 const header=`<!--SDD_CHROME_HEADER_START--><a class="skip-link" href="#main-content">${esc(m.skip)}</a><header class="site-header"><div class="header-inner"><a class="brand" href="/" aria-label="Santos do Dia">${brand()}</a><nav class="main-nav" aria-label="${esc(m.primaryLabel)}">${m.primary.map(i=>anchor(i)).join('')}</nav><div class="preference-pickers"><label class="church-picker tradition-roman_catholic"><span class="sr-only">${esc(m.churchLabel)}</span><span class="picker-colour" aria-hidden="true"></span><select data-sdd-church>${options(m.churches,'roman-catholic')}</select></label><label class="language-picker"><span class="sr-only">${esc(m.languageLabel)}</span><select data-sdd-language>${options(m.languages,locale)}</select></label></div></div></header><!--SDD_CHROME_HEADER_END-->`;
 const footer=`<!--SDD_CHROME_FOOTER_START--><nav class="mobile-product-nav" aria-label="${esc(m.mobileLabel)}">${m.primary.map(i=>anchor(i,true)).join('')}</nav><footer class="site-footer"><div class="footer-grid"><div><div class="brand footer-brand">${brand(true)}</div><p>${esc(m.footerDescription)}</p></div><div class="footer-links">${m.footer.map(i=>anchor(i)).join('')}</div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} santosdodia.com</span><div class="footer-legal-links">${m.legal.slice(0,2).map(i=>anchor(i)).join('')}<a class="text-link footer-privacy-button" href="/privacy#advertising-privacy-title">${esc(m.privacyChoice)}</a>${m.legal.slice(2).map(i=>anchor(i)).join('')}<span>${esc(m.disclaimer)}</span></div></div></footer><!--SDD_CHROME_FOOTER_END-->`;
 return {header,footer};
}
