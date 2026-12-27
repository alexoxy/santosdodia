import { EDITORIAL_GUIDES } from '../data/editorial-guides';
import { PUBLIC_LOCALES } from './i18n';
import { SITE_ORIGIN } from './site';

// Only genuinely translated substantive/public guide pages are included.
export type SeoLocale = typeof PUBLIC_LOCALES[number];
export const SEO_LOCALES = PUBLIC_LOCALES;
export const SEO_PATHS = ['/faq', '/guides', '/calendar/subscribe', ...EDITORIAL_GUIDES.map(g => `/guides/${g.slug}`)];
export function isSeoLocale(value: string): value is SeoLocale {
  return (SEO_LOCALES as readonly string[]).includes(value);
}
export function seoLocale(value: string): SeoLocale { return isSeoLocale(value) ? value : 'en'; }
export function localizedPath(locale: SeoLocale, path: string) { return `/${locale}${path}`; }
export function localizedAlternates(path: string) {
  return Object.fromEntries<string>([...SEO_LOCALES.map(locale => [locale, `${SITE_ORIGIN}${localizedPath(locale,path)}`] as const), ['x-default', `${SITE_ORIGIN}${localizedPath('en',path)}`]]);
}
export function localizedMetadata(locale: string, path: string, title: string, description: string) {
  const lang = seoLocale(locale);
  const canonical = localizedPath(lang,path);
  return {title,description,alternates:{canonical,languages:localizedAlternates(path)},openGraph:{title,description,url:canonical,type:'website' as const,locale:({en:'en_US',pt:'pt_PT',es:'es_ES',it:'it_IT'})[lang]},twitter:{card:'summary' as const,title,description}};
}
