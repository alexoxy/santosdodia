import type { ReactNode } from 'react';
import { traditionLabel } from '../../data/observances';
import { calendarRegionOptions } from '../../lib/calendar-region-options';
import { isSelectionSubscriptionReady, subscriptionGuideHref, type CalendarSelection } from '../../lib/calendar-subscription-selection';
import { ui, type Locale } from '../../lib/i18n';

const wording = {
  pt: {title:'O que vai subscrever', language:'Idioma dos eventos', all:'Todas as celebrações disponíveis', filtered:'Apenas as celebrações disponíveis classificadas nesta categoria. Não inclui automaticamente as restantes.', ready:'Disponível para subscrição', unavailable:'Esta seleção ainda não está disponível para subscrição.', fast:'Ainda não existem registos de jejum publicados para esta seleção.', action:'Subscrever esta seleção', preview:'Ver disponibilidade', changes:'Se alterar estas opções, está a escolher uma subscrição diferente. O calendário que já subscreveu continua a atualizar-se com a seleção original.', marian:'Celebrações marianas (Nossa Senhora)'},
  en: {title:'What you will subscribe to', language:'Event language', all:'All available celebrations', filtered:'Only available celebrations classified in this category. Other categories are not automatically included.', ready:'Available to subscribe', unavailable:'This selection is not yet available for subscription.', fast:'Fasting records are not yet published for this selection.', action:'Subscribe to this selection', preview:'Check availability', changes:'Changing these options selects a different subscription. A calendar you already subscribe to continues to update with its original selection.', marian:'Marian celebrations (Our Lady)'},
  es: {title:'Qué vas a suscribir', language:'Idioma de los eventos', all:'Todas las celebraciones disponibles', filtered:'Solo las celebraciones disponibles clasificadas en esta categoría. Las demás no se incluyen automáticamente.', ready:'Disponible para suscripción', unavailable:'Esta selección aún no está disponible para suscripción.', fast:'Todavía no hay registros de ayuno publicados para esta selección.', action:'Suscribirse a esta selección', preview:'Consultar disponibilidad', changes:'Al cambiar estas opciones, eliges una suscripción diferente. El calendario que ya has suscrito sigue actualizándose con la selección original.', marian:'Celebraciones marianas (Nuestra Señora)'},
  it: {title:'A cosa ti abbonerai', language:'Lingua degli eventi', all:'Tutte le celebrazioni disponibili', filtered:'Solo le celebrazioni disponibili classificate in questa categoria. Le altre non sono incluse automaticamente.', ready:'Disponibile per l’abbonamento', unavailable:'Questa selezione non è ancora disponibile per l’abbonamento.', fast:'Per questa selezione non sono ancora pubblicati dati sul digiuno.', action:'Abbonati a questa selezione', preview:'Verifica disponibilità', changes:'Modificando queste opzioni scegli un abbonamento diverso. Il calendario a cui sei già abbonato continua ad aggiornarsi con la selezione originale.', marian:'Celebrazioni mariane (Madonna)'},
};
export default function CalendarSubscriptionContext({selection, locale, action = false, children}: {selection: CalendarSelection; locale: Locale; action?: boolean; children?: ReactNode}) {
  const copy = ui[locale];
  const text = wording[locale as keyof typeof wording] ?? wording.en;
  const ready = isSelectionSubscriptionReady(selection);
  const region = selection.country === 'GLOBAL' ? copy.global : calendarRegionOptions(locale, selection.country).find(value => value.countryCode === selection.country)?.name ?? selection.country;
  const category = selection.category === 'all' ? text.all : selection.category === 'marian' ? text.marian : copy[selection.category];
  return <section className="calendar-selection-context" aria-live="polite">
    <div><h2>{text.title}</h2><p className="calendar-selection-status">{ready ? text.ready : selection.category === 'fast' && selection.church === 'roman-catholic' && selection.country === 'PT' ? text.fast : text.unavailable}</p></div>
    <dl><div><dt>{copy.tradition}</dt><dd>{selection.church === 'all' ? copy.all : traditionLabel(copy, selection.church)}</dd></div><div><dt>{copy.country}</dt><dd>{region}</dd></div><div><dt>{copy.category}</dt><dd>{category}</dd></div><div><dt>{text.language}</dt><dd lang={selection.locale}>{new Intl.DisplayNames([selection.locale], {type:'language'}).of(selection.locale)}</dd></div></dl>
    {children}
    {action && <a className={ready ? 'btn btn-primary' : 'btn btn-secondary'} href={subscriptionGuideHref(selection)}>{ready ? text.action : text.preview}</a>}
    {selection.category !== 'all' && <p>{text.filtered}</p>}
    <p>{text.changes}</p>

  </section>;
}
