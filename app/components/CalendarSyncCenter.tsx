'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, TRADITIONS, traditionLabel, type Category, type Tradition } from '../../data/observances';
import type { Locale } from '../../lib/i18n';
import { defaultReadyCalendarCountry, isPublicCalendarSubscriptionReady } from '../../lib/calendar-publication-readiness';
import { calendarRegionOptions } from '../../lib/calendar-region-options';
import { parseCalendarRegion } from '../../lib/calendar-preferences';
import { rollingCivilYearWindow } from '../../lib/knowledge/rolling-materialization';
import { READY_PUBLIC_LOCALES } from '../../lib/public-locale-policy';
import { SITE_ORIGIN } from '../../lib/site';
import AddToCalendar from './AddToCalendar';
import { useLanguage, type ChurchPreference } from './LanguageProvider';

type SyncCopy = {
  eyebrow:string; title:string; intro:string; liveTitle:string; liveBody:string; language:string; sample:string; sampleButton:string; sampleLoading:string; sampleError:string; sampleEmpty:string; sampleNote:string; month:string; instructions:string; copyFailed:string;
  machineTitle:string; machineBody:string; church:string; region:string; category:string; all:string; global:string; year:string;
  subscriptionUrl:string; apiUrl:string; copy:string; copied:string; openApi:string; openJson:string;
  refreshNote:string; calendarName:string; previewTitle:string; previewBody:string; previewAction:string;
};

const labels: Partial<Record<Locale,SyncCopy>> = {
  en:{eyebrow:'Subscribe once · keep it updated',title:'My Christian calendar',intro:'Choose the Church, territorial calendar, language of the events and type of celebration. Subscribe once; no account or calendar imports are needed.',liveTitle:'Live subscription',liveBody:'Best for normal use. The URL stays stable and serves a rolling two-year window: the current civil year and the following year. It advances automatically without requiring a new subscription.',language:'Calendar language',sample:'Preview a month',sampleButton:'Show events',sampleLoading:'Loading…',sampleError:'The preview could not be loaded. Please try again.',sampleEmpty:'No reviewed events match this month and selection.',sampleNote:'Sample of up to six reviewed events; it is not the full calendar.',month:'Month',instructions:'In Google Calendar on a computer or Outlook, choose Add calendar from URL/web and paste this address. Apple Calendar can open the subscription directly. Set alerts in your calendar app.',copyFailed:'Select and copy the address manually.',machineTitle:'Machine access',machineBody:'Use the equivalent JSON endpoint for apps, agents, websites and integrations. The same filters are preserved.',church:'Church',region:'Region',category:'Category',all:'All',global:'Global',year:'Year',subscriptionUrl:'Subscription URL',apiUrl:'JSON API URL',copy:'Copy',copied:'Copied',openApi:'Open API guide',openJson:'Open JSON',refreshNote:'External calendar apps decide how often they refresh subscribed calendars. Santos do Dia publishes a six-hour refresh hint in the feed.',calendarName:'Santos do Dia liturgical calendar',previewTitle:'Reviewed preview · subscription not yet ready',previewBody:'This Church and region can be explored, but Santos do Dia does not yet claim a complete authority-verified calendar subscription for this context.',previewAction:'Explore reviewed records'},
  pt:{eyebrow:'Subscreva uma vez · mantenha atualizado',title:'O meu calendário cristão',intro:'Escolha a Igreja, o calendário territorial, o idioma dos eventos e o tipo de celebração. Subscreva uma vez, sem conta nem importações.',liveTitle:'Subscrição contínua',liveBody:'É a opção recomendada. O endereço mantém-se estável e serve uma janela de dois anos: o ano civil atual e o seguinte. A janela avança automaticamente sem exigir nova subscrição.',language:'Idioma do calendário',sample:'Pré-visualizar um mês',sampleButton:'Mostrar celebrações',sampleLoading:'A carregar…',sampleError:'Não foi possível carregar a pré-visualização. Tente novamente.',sampleEmpty:'Não há celebrações revistas para este mês e seleção.',sampleNote:'Amostra de até seis celebrações revistas; não é o calendário completo.',month:'Mês',instructions:'No Google Calendar no computador ou no Outlook, escolha adicionar calendário por URL/Internet e cole este endereço. No Apple Calendar pode abrir diretamente a subscrição. Configure os alertas na sua aplicação de agenda.',copyFailed:'Selecione e copie o endereço manualmente.',machineTitle:'Acesso por API',machineBody:'Use o endpoint JSON equivalente em aplicações, agentes, sites e integrações. Os mesmos filtros são preservados.',church:'Igreja',region:'Região',category:'Categoria',all:'Todas',global:'Global',year:'Ano',subscriptionUrl:'URL de subscrição',apiUrl:'URL da API JSON',copy:'Copiar',copied:'Copiado',openApi:'Abrir guia da API',openJson:'Abrir JSON',refreshNote:'Cada aplicação externa decide a frequência com que atualiza calendários subscritos. O Santos do Dia publica no feed uma recomendação de atualização de seis horas.',calendarName:'Calendário litúrgico Santos do Dia',previewTitle:'Pré-visualização revista · subscrição ainda não pronta',previewBody:'Pode explorar esta Igreja e região, mas o Santos do Dia ainda não declara uma subscrição completa e verificada por fontes competentes para este contexto.',previewAction:'Explorar registos revistos'},
  es:{eyebrow:'Suscríbete una vez · mantenlo actualizado',title:'Mi calendario cristiano',intro:'Elige la Iglesia, el calendario territorial, el idioma de los eventos y el tipo de celebración. Suscríbete una vez, sin cuenta ni importaciones.',liveTitle:'Suscripción continua',liveBody:'Es la opción recomendada. La dirección permanece estable y sirve una ventana de dos años: el año civil actual y el siguiente. La ventana avanza automáticamente sin exigir una nueva suscripción.',language:'Idioma del calendario',sample:'Vista previa de un mes',sampleButton:'Mostrar celebraciones',sampleLoading:'Cargando…',sampleError:'No se pudo cargar la vista previa. Inténtalo de nuevo.',sampleEmpty:'No hay celebraciones revisadas para este mes y selección.',sampleNote:'Muestra de hasta seis celebraciones revisadas; no es el calendario completo.',month:'Mes',instructions:'En Google Calendar en un ordenador u Outlook, elige añadir calendario por URL/web y pega esta dirección. Apple Calendar puede abrir la suscripción directamente. Configura los avisos en tu aplicación de calendario.',copyFailed:'Selecciona y copia la dirección manualmente.',machineTitle:'Acceso API',machineBody:'Utiliza el endpoint JSON equivalente para aplicaciones, agentes, sitios e integraciones. Se conservan los mismos filtros.',church:'Iglesia',region:'Región',category:'Categoría',all:'Todas',global:'Global',year:'Año',subscriptionUrl:'URL de suscripción',apiUrl:'URL API JSON',copy:'Copiar',copied:'Copiado',openApi:'Abrir guía de API',openJson:'Abrir JSON',refreshNote:'Cada aplicación externa decide la frecuencia de actualización. Santos do Dia publica una recomendación de seis horas en el feed.',calendarName:'Calendario litúrgico Santos do Dia',previewTitle:'Vista previa revisada · suscripción aún no lista',previewBody:'Puedes explorar esta Iglesia y región, pero Santos do Dia aún no declara una suscripción completa y verificada por fuentes competentes para este contexto.',previewAction:'Explorar registros revisados'},
  it:{eyebrow:'Iscriviti una volta · resta aggiornato',title:'Il mio calendario cristiano',intro:'Scegli la Chiesa, il calendario territoriale, la lingua degli eventi e il tipo di celebrazione. Abbonati una volta, senza account né importazioni.',liveTitle:'Abbonamento continuo',liveBody:'È l’opzione consigliata. L’indirizzo resta stabile e serve una finestra di due anni: l’anno civile corrente e quello successivo. La finestra avanza automaticamente senza richiedere un nuovo abbonamento.',language:'Lingua del calendario',sample:'Anteprima di un mese',sampleButton:'Mostra celebrazioni',sampleLoading:'Caricamento…',sampleError:'Impossibile caricare l’anteprima. Riprova.',sampleEmpty:'Non ci sono celebrazioni revisionate per questo mese e selezione.',sampleNote:'Esempio di un massimo di sei celebrazioni revisionate; non è il calendario completo.',month:'Mese',instructions:'In Google Calendar sul computer o Outlook, scegli di aggiungere un calendario tramite URL/web e incolla questo indirizzo. Apple Calendar può aprire direttamente l’abbonamento. Configura gli avvisi nella tua app calendario.',copyFailed:'Seleziona e copia l’indirizzo manualmente.',machineTitle:'Accesso API',machineBody:'Usa l’endpoint JSON equivalente per applicazioni, agenti, siti e integrazioni. Gli stessi filtri vengono mantenuti.',church:'Chiesa',region:'Regione',category:'Categoria',all:'Tutte',global:'Globale',year:'Anno',subscriptionUrl:'URL di abbonamento',apiUrl:'URL API JSON',copy:'Copia',copied:'Copiato',openApi:'Apri guida API',openJson:'Apri JSON',refreshNote:'Ogni app esterna decide la frequenza di aggiornamento. Santos do Dia pubblica nel feed una raccomandazione di sei ore.',calendarName:'Calendario liturgico Santos do Dia',previewTitle:'Anteprima revisionata · abbonamento non ancora pronto',previewBody:'Puoi esplorare questa Chiesa e regione, ma Santos do Dia non dichiara ancora un abbonamento completo e verificato da fonti competenti per questo contesto.',previewAction:'Esplora i dati revisionati'},
};

function validTradition(value:string|null): value is Tradition { return Boolean(value && TRADITIONS.includes(value as Tradition)); }
function validCategory(value:string|null): value is Category { return Boolean(value && CATEGORIES.includes(value as Category)); }

export default function CalendarSyncCenter(){
  const { locale, copy, country, church, calendarRegion } = useLanguage();
  const text = labels[locale] ?? labels.en!;
  const currentYear = new Date().getUTCFullYear();
  const rollingYears = useMemo(()=>rollingCivilYearWindow(currentYear),[currentYear]);
  const [selectedChurch,setSelectedChurch] = useState<ChurchPreference>(church);
  const [selectedCountry,setSelectedCountry] = useState(calendarRegion ?? defaultReadyCalendarCountry(church) ?? country ?? 'GLOBAL');
  const [regionTouched,setRegionTouched] = useState(Boolean(calendarRegion));
  const [initialized,setInitialized] = useState(false);
  const [chosenLocale,setChosenLocale] = useState<Locale>();
  const feedLocale = chosenLocale ?? locale;
  const [category,setCategory] = useState<'all'|Category>('all');
  const [year,setYear] = useState(currentYear);
  const [month,setMonth] = useState(new Date().getUTCMonth()+1);
  const [copied,setCopied] = useState<'subscription'|'api'|null>(null);
  const [copyFailed,setCopyFailed] = useState(false);
  const addressRef = useRef<HTMLInputElement>(null);

  useEffect(()=>{
    const params = new URLSearchParams(window.location.search);
    const tradition = params.get('tradition');
    const requestedCountry = params.get('country');
    const requestedCategory = params.get('category');
    if(tradition==='all'||validTradition(tradition)) setSelectedChurch(tradition);
    const explicitRegion=parseCalendarRegion(requestedCountry);
    if(explicitRegion) { setSelectedCountry(explicitRegion); setRegionTouched(true); }
    if(validCategory(requestedCategory)) setCategory(requestedCategory);
    const requestedLocale=params.get('locale');
    if(READY_PUBLIC_LOCALES.some(value=>value===requestedLocale)) setChosenLocale(requestedLocale as Locale);
    setInitialized(true);
  },[]);
  useEffect(()=>{
    // The URL is authoritative during hydration, before regionTouched updates.
    if(regionTouched||parseCalendarRegion(new URLSearchParams(window.location.search).get('country')))return;
    const productCountry=defaultReadyCalendarCountry(selectedChurch);
    if(productCountry)setSelectedCountry(productCountry);
    else if(country&&selectedCountry==='GLOBAL')setSelectedCountry(country);
  },[country,regionTouched,selectedChurch,selectedCountry]);


  const feedPath = useMemo(()=>{
    const feed = selectedChurch==='all'?'all':selectedChurch;
    const params = new URLSearchParams({locale:feedLocale});
    if(selectedCountry!=='GLOBAL') params.set('country',selectedCountry);
    if(category!=='all') params.set('category',category);
    return `/api/ical/${feed}?${params}`;
  },[selectedChurch,selectedCountry,category,feedLocale]);
  const apiPath = useMemo(()=>{
    const params = new URLSearchParams({year:String(year),locale:feedLocale});
    if(selectedChurch!=='all') params.set('tradition',selectedChurch);
    if(selectedCountry!=='GLOBAL') params.set('country',selectedCountry);
    if(category!=='all') params.set('category',category);
    return `/api/v1/observances?${params}`;
  },[selectedChurch,selectedCountry,category,feedLocale,year]);
  const subscriptionUrl = `${SITE_ORIGIN}${feedPath}`;
  const apiUrl = `${SITE_ORIGIN}${apiPath}`;
  const countries = useMemo(()=>calendarRegionOptions(locale,selectedCountry),[locale,selectedCountry]);
  const subscriptionReady = isPublicCalendarSubscriptionReady(selectedChurch,selectedCountry) && initialized;

  async function copyValue(kind:'subscription'|'api',value:string){
    setCopyFailed(false);
    try { await navigator.clipboard.writeText(value); setCopied(kind); window.setTimeout(()=>setCopied(null),1600); } catch { setCopied(null); if(kind==='subscription'){addressRef.current?.focus();addressRef.current?.select();setCopyFailed(true);} }
  }

  return <div className="page-stack">
    <section className="page-hero compact-hero">
      <div><span className="eyebrow">{text.eyebrow}</span><h1>{text.title}</h1><p>{text.intro}</p></div>
      <div className="hero-symbol" aria-hidden="true">↻</div>
    </section>

    <section className="filter-panel personal-calendar-filters" aria-label={text.title}>
      <div className="filter-group"><label htmlFor="sync-church">{text.church}</label><select id="sync-church" value={selectedChurch} onChange={event=>setSelectedChurch(event.target.value as ChurchPreference)}><option value="all">{text.all}</option>{TRADITIONS.map(value=><option key={value} value={value}>{traditionLabel(copy,value)}</option>)}</select></div>
      <div className="filter-group"><label htmlFor="sync-country">{text.region}</label><select id="sync-country" value={selectedCountry} onChange={event=>{setRegionTouched(true);setSelectedCountry(event.target.value);}}><option value="GLOBAL">{text.global}</option>{countries.map(value=><option key={value.countryCode} value={value.countryCode}>{value.name}</option>)}</select></div>
      <div className="filter-group"><label htmlFor="sync-category">{text.category}</label><select id="sync-category" value={category} onChange={event=>setCategory(event.target.value as 'all'|Category)}><option value="all">{text.all}</option>{CATEGORIES.map(value=><option key={value} value={value}>{copy[value]}</option>)}</select></div>
      <div className="filter-group"><label htmlFor="sync-language">{text.language}</label><select id="sync-language" value={feedLocale} onChange={event=>setChosenLocale(event.target.value as Locale)}>{READY_PUBLIC_LOCALES.map(value=><option key={value} value={value}>{new Intl.DisplayNames([value],{type:'language'}).of(value)}</option>)}</select></div>
    </section>

    {subscriptionReady ? <section className="institutional-card personal-calendar-subscription">
      <span className="eyebrow">Apple · Google · Outlook</span><h2>{text.liveTitle}</h2><p>{text.liveBody}</p>
      <div className="filter-group"><label htmlFor="sync-address">{text.subscriptionUrl}</label><input ref={addressRef} id="sync-address" value={subscriptionUrl} readOnly onFocus={event=>event.target.select()}/></div>
      <div className="button-row"><button className="btn btn-primary" type="button" onClick={()=>copyValue('subscription',subscriptionUrl)}>{copied==='subscription'?text.copied:text.copy}</button></div>
      <p role="status">{copyFailed?text.copyFailed:copied==='subscription'?text.copied:''}</p>
      <AddToCalendar subscriptionOnly feedPath={feedPath} title={text.calendarName}/>
      <p>{text.instructions}</p><small>{text.refreshNote}</small>
      <CalendarMonthPreview key={apiPath} apiPath={apiPath} locale={feedLocale} text={text} year={year} years={rollingYears} onYear={setYear} month={month} onMonth={setMonth}/>
      <details className="personal-calendar-api"><summary>{text.machineTitle}</summary><p>{text.machineBody}</p><p><strong>{text.apiUrl}</strong></p><p className="machine-url"><code>{apiUrl}</code></p><div className="button-row"><a className="btn btn-secondary" href={apiPath} target="_blank" rel="noreferrer">{text.openJson}</a><a className="btn btn-secondary" href="/calendar/api">{text.openApi}</a><button className="btn btn-tertiary" type="button" onClick={()=>copyValue('api',apiUrl)}>{copied==='api'?text.copied:text.copy}</button></div></details>
    </section> : initialized ? <section className="institutional-grid"><article className="institutional-card"><span className="eyebrow">{text.previewTitle}</span><h2>{selectedChurch === 'all' ? text.all : traditionLabel(copy,selectedChurch)}</h2><p>{text.previewBody}</p><a className="btn btn-secondary" href="/calendar">{text.previewAction}</a></article></section> : null}
  </div>;
}

type PreviewItem = { id:string; dateISO:string; name:string };

function CalendarMonthPreview({apiPath,locale,text,year,years,onYear,month,onMonth}:{apiPath:string;locale:Locale;text:SyncCopy;year:number;years:number[];onYear:(year:number)=>void;month:number;onMonth:(month:number)=>void}){
  const [state,setState]=useState<'idle'|'loading'|'ready'|'error'>('idle');
  const [items,setItems]=useState<PreviewItem[]>([]);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function changeMonth(value:number){
    controller.current?.abort();onMonth(value);setState('idle');setItems([]);
  }
  async function load(){
    controller.current?.abort();
    const request=new AbortController();controller.current=request;setState('loading');setItems([]);
    try{
      const response=await fetch(`${apiPath}&month=${month}`,{signal:request.signal});
      if(!response.ok)throw new Error('preview unavailable');
      const payload=await response.json();
      if(!Array.isArray(payload.data)||payload.meta?.year!==year||payload.meta?.month!==month||payload.meta?.locale!==locale)throw new Error('invalid preview');
      const prefix=`${year}-${String(month).padStart(2,'0')}-`;
      const sample:PreviewItem[]=payload.data.slice(0,6).map((value:PreviewItem)=>{
        if(typeof value.id!=='string'||typeof value.name!=='string'||typeof value.dateISO!=='string'||!value.dateISO.startsWith(prefix))throw new Error('invalid event');
        return {id:value.id,name:value.name,dateISO:value.dateISO};
      });
      if(!request.signal.aborted){setItems(sample);setState('ready');}
    }catch{if(!request.signal.aborted)setState('error');}
  }
  return <div className="personal-calendar-preview">
    <h3>{text.sample}</h3>
    <p>{text.sampleNote}</p>
    <div className="button-row">
      <div className="filter-group"><label htmlFor="preview-year">{text.year}</label><select id="preview-year" value={year} onChange={event=>onYear(Number(event.target.value))}>{years.map(value=><option key={value} value={value}>{value}</option>)}</select></div>
      <div className="filter-group"><label htmlFor="preview-month">{text.month}</label><select id="preview-month" value={month} onChange={event=>changeMonth(Number(event.target.value))}>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(year,i,1)))}</option>)}</select></div>
      <button className="btn btn-secondary" type="button" disabled={state==='loading'} onClick={load}>{state==='loading'?text.sampleLoading:text.sampleButton}</button>
    </div>
    <div aria-live="polite">
      {state==='error'&&<p>{text.sampleError}</p>}
      {state==='ready'&&(items.length?<ul lang={locale}>{items.map(item=><li key={item.id+'|'+item.dateISO}><time dateTime={item.dateISO}>{new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(item.dateISO+'T12:00:00Z'))}</time> · {item.name}</li>)}</ul>:<p>{text.sampleEmpty}</p>)}
    </div>
  </div>;
}
