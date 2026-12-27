import { EDITORIAL_GUIDES, getEditorialGuide } from '../data/editorial-guides';
import { getInstitutionalCopy } from './institutional-copy';
import { getAnnualDateEditorial } from '../data/date-editorial-registry';
import { getSaintBiography, getSaintBiographyRecord } from '../data/saint-biography-registry';
import { isSaintBiographyIndexable } from './editorial-profile-quality';
import { editorialGuideIndexCopy } from './editorial-guide-index-copy';
import { guideSources } from './editorial-guide-sources';
import { SEO_LOCALES, localizedPath, localizedAlternates, type SeoLocale } from './international-seo';
import { serializeStructuredData } from './structured-data';
import { SITE_ORIGIN } from './site';

const labels = {
 en:{guides:'Editorial guides',subscribe:'Christian calendar subscriptions',open:'Open calendar and choose a subscription',home:'Today on Santos do Dia',languages:'Languages',related:'Related guides',calendarSource:'Calendar',biographySource:'Biography',about:'How the service works',subIntro:'Subscribe once to a reviewed Christian calendar. Choose the Church, country, language and celebration type independently.',subNote:'The reviewed Roman Catholic calendar for Portugal is currently available for ongoing subscription in four languages. The calendar explorer indicates when a selected context is not ready.'},
 pt:{guides:'Guias editoriais',subscribe:'Subscrição de calendários cristãos',open:'Abrir calendário e escolher subscrição',home:'Hoje no Santos do Dia',languages:'Idiomas',related:'Guias relacionados',calendarSource:'Calendário',biographySource:'Biografia',about:'Como funciona o serviço',subIntro:'Subscreva uma única vez um calendário cristão revisto. Escolha a Igreja, o país, o idioma e o tipo de celebrações de forma independente.',subNote:'O calendário católico romano de Portugal, revisto, está atualmente disponível para subscrição contínua em quatro idiomas. O explorador indica quando o contexto selecionado ainda não está pronto.'},
 es:{guides:'Guías editoriales',subscribe:'Suscripción a calendarios cristianos',open:'Abrir calendario y elegir suscripción',home:'Hoy en Santos do Dia',languages:'Idiomas',related:'Guías relacionadas',calendarSource:'Calendario',biographySource:'Biografía',about:'Cómo funciona el servicio',subIntro:'Suscríbete una sola vez a un calendario cristiano revisado. Elige la Iglesia, el país, el idioma y el tipo de celebración de forma independiente.',subNote:'El calendario católico romano revisado de Portugal está disponible actualmente para suscripción continua en cuatro idiomas. El explorador indica cuándo el contexto elegido todavía no está disponible.'},
 it:{guides:'Guide editoriali',subscribe:'Abbonamenti ai calendari cristiani',open:'Apri il calendario e scegli un abbonamento',home:'Oggi su Santos do Dia',languages:'Lingue',related:'Guide correlate',calendarSource:'Calendario',biographySource:'Biografia',about:'Come funziona il servizio',subIntro:'Abbonati una sola volta a un calendario cristiano verificato. Scegli in modo indipendente la Chiesa, il Paese, la lingua e il tipo di celebrazione.',subNote:'Il calendario cattolico romano del Portogallo, verificato, è attualmente disponibile per abbonamento continuativo in quattro lingue. Lo strumento indica quando il contesto scelto non è ancora disponibile.'}
} as const;
const languageNames={en:'English',pt:'Português',es:'Español',it:'Italiano'};
const esc=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);
const link=(href:string,label:string)=>`<a href="${esc(href)}">${esc(label)}</a>`;
const paragraph=(text:string)=>`<p>${esc(text)}</p>`;
const css='body{margin:0;background:#faf8f3;color:#202b3b;font:17px/1.65 system-ui,sans-serif}header,main,footer{max-width:820px;margin:auto;padding:1.25rem clamp(1rem,4vw,2rem)}header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #ded8ca}header>a{font-weight:750;color:#102a43;text-decoration:none}nav{display:flex;flex-wrap:wrap;gap:12px}nav a[aria-current]{font-weight:700;text-decoration:none}a{color:#193d71;overflow-wrap:anywhere}a:focus-visible,summary:focus-visible{outline:3px solid #193d71;outline-offset:3px}h1{font:500 clamp(2rem,5vw,3rem)/1.15 Georgia,serif;margin:1.2rem 0}h2{font:500 1.5rem/1.3 Georgia,serif;margin-top:1.7rem}h3{font-size:1.12rem}main article{margin:1rem 0}summary{cursor:pointer;font-weight:650}details{border-bottom:1px solid #ded8ca;padding:1rem 0}.action{display:inline-block;background:#193d71;color:white;padding:.75rem 1rem;border-radius:.35rem;text-decoration:none}.lead{color:#425466;font-size:1.13rem}footer{border-top:1px solid #ded8ca}';

type Page = {title:string;description:string;body:string;structured?:Record<string,unknown>};
function faqPage(locale:SeoLocale):Page {
  const copy=getInstitutionalCopy(locale).pages.faq;
  const faqs=copy.faqs??[];
  return {title:copy.title,description:copy.intro,body:faqs.map(f=>`<details><summary>${esc(f.question)}</summary>${paragraph(f.answer)}</details>`).join('')+`<p>${link(localizedPath(locale,'/calendar/subscribe'),labels[locale].subscribe)}</p>`,structured:{'@type':'FAQPage',mainEntity:faqs.map(f=>({'@type':'Question',name:f.question,acceptedAnswer:{'@type':'Answer',text:f.answer}}))}};
}
function guidesPage(locale:SeoLocale):Page {
  const l=editorialGuideIndexCopy[locale];
  const entries=EDITORIAL_GUIDES.map(g=>{const c=g.copy[locale];if(!c)throw new Error('Untranslated editorial guide');return {name:c.title,description:c.lead,url:`${SITE_ORIGIN}${localizedPath(locale,`/guides/${g.slug}`)}`}});
  return {title:l.title,description:l.lead,body:entries.map(e=>`<article><h2>${link(e.url,e.name)}</h2>${paragraph(e.description)}</article>`).join(''),structured:{'@type':'CollectionPage',mainEntity:{'@type':'ItemList',itemListElement:entries.map((e,i)=>({'@type':'ListItem',position:i+1,name:e.name,url:e.url}))}}};
}
function subscriptionPage(locale:SeoLocale):Page {
  const l=labels[locale], faq=getInstitutionalCopy(locale).pages.faq.faqs??[];
  // Reuse the reviewed FAQ wording, rather than inventing calendar coverage.
  const subscription=faq[5]; if(!subscription)throw new Error('Subscription FAQ missing');
  return {title:l.subscribe,description:l.subIntro,body:paragraph(l.subNote)+`<h2>${esc(subscription.question)}</h2>${paragraph(subscription.answer)}<p><a class="action" href="/calendar/subscribe?locale=${locale}">${esc(l.open)}</a></p><p>${link(localizedPath(locale,'/faq'),getInstitutionalCopy(locale).nav.faq)}</p><h2>${esc(l.guides)}</h2><ul>${EDITORIAL_GUIDES.map(g=>`<li>${link(localizedPath(locale,`/guides/${g.slug}`),g.copy[locale]!.title)}</li>`).join('')}</ul>`};
}
function guidePage(locale:SeoLocale,slug:string):Page|null {
  const guide=getEditorialGuide(slug),copy=guide?.copy[locale]; if(!guide||!copy)return null;
  const l=labels[locale];const sources=guideSources(guide,locale,l);
  const profiles=guide.profileIds.flatMap(id=>{const record=getSaintBiographyRecord(id),bio=getSaintBiography(id,locale);return record&&bio&&isSaintBiographyIndexable(record,locale)?[{id,bio}]:[]});
  const dates=guide.monthDays.map(monthDay=>{const e=getAnnualDateEditorial(monthDay,locale);const label=new Intl.DateTimeFormat(locale,{month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(`2024-${monthDay}T12:00:00Z`));return `<li>${link(`/date/${monthDay}`,e?.title??label)}${e?paragraph(e.lead):''}</li>`});
  return {title:copy.title,description:copy.lead,body:copy.paragraphs.map(paragraph).join('')+(profiles.length?`<h2>${esc(copy.profilesTitle)}</h2>`+profiles.map(({id,bio})=>`<article><h3>${link(`/saint/${encodeURIComponent(id)}`,bio.title)}</h3>${paragraph(bio.summary)}</article>`).join(''):'')+`<h2>${esc(copy.datesTitle)}</h2><ul>${dates.join('')}</ul><h2>${esc(copy.sourcesTitle)}</h2><ul>${sources.map(s=>`<li>${link(s.url,s.name)} · ${esc(s.publisher)}</li>`).join('')}</ul><h2>${esc(l.related)}</h2><ul>${guide.relatedSlugs.map(id=>getEditorialGuide(id)).filter(g=>g?.copy[locale]).map(g=>`<li>${link(localizedPath(locale,`/guides/${g!.slug}`),g!.copy[locale]!.title)}</li>`).join('')}</ul><p>${link(localizedPath(locale,'/calendar/subscribe'),l.subscribe)}</p>`,structured:{'@type':'Article',headline:copy.title,author:{'@type':'Organization',name:'Santos do Dia',url:SITE_ORIGIN},publisher:{'@type':'Organization',name:'Santos do Dia',url:SITE_ORIGIN},citation:sources.map(s=>s.url)}};
}
export function renderInternationalPage(locale:SeoLocale,path:string):string|null {
  const page=path==='/faq'?faqPage(locale):path==='/guides'?guidesPage(locale):path==='/calendar/subscribe'?subscriptionPage(locale):path.startsWith('/guides/')?guidePage(locale,path.slice(8)):null;
  if(!page)return null;
  const l=labels[locale], canonical=`${SITE_ORIGIN}${localizedPath(locale,path)}`;
  const alternates=Object.entries(localizedAlternates(path)).map(([lang,url])=>`<link rel="alternate" hreflang="${lang}" href="${esc(url)}">`).join('');
  const nav=SEO_LOCALES.map(lang=>`<a lang="${lang}" hreflang="${lang}" href="${localizedPath(lang,path)}"${lang===locale?' aria-current="page"':''}>${languageNames[lang]}</a>`).join('');
  const json=serializeStructuredData({'@context':'https://schema.org','@type':'WebPage',...page.structured,'@id':canonical,url:canonical,name:page.title,description:page.description,inLanguage:locale,isPartOf:{'@type':'WebSite',name:'Santos do Dia',url:SITE_ORIGIN}});
  const title=page.title+' · Santos do Dia';
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(page.description)}"><link rel="canonical" href="${canonical}">${alternates}<meta name="robots" content="index,follow"><meta property="og:type" content="${page.structured?.['@type']==='Article'?'article':'website'}"><meta property="og:site_name" content="Santos do Dia"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(page.description)}"><meta property="og:url" content="${canonical}"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(page.description)}"><link rel="icon" href="/favicon.ico"><script type="application/ld+json">${json}</script><style>${css}</style></head><body><header>${link('/', 'Santos do Dia')}<nav aria-label="${l.languages}">${nav}</nav></header><main><nav>${link('/',l.home)}${link(localizedPath(locale,'/guides'),l.guides)}${link(localizedPath(locale,'/calendar/subscribe'),l.subscribe)}</nav><h1>${esc(page.title)}</h1><p class="lead">${esc(page.description)}</p>${page.body}</main><footer><nav>${link('/terms',getInstitutionalCopy(locale).nav.terms)}${link('/privacy',getInstitutionalCopy(locale).nav.privacy)}${link(localizedPath(locale,'/faq'),getInstitutionalCopy(locale).nav.faq)}</nav>© Santos do Dia</footer></body></html>\n`;
}
export function internationalPageResponse(locale:SeoLocale,path:string) {
  const html=renderInternationalPage(locale,path);
  return html?new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=3600, s-maxage=86400'}}):new Response('Not found',{status:404,headers:{'x-robots-tag':'noindex'}});
}
