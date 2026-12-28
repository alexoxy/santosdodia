import type { Locale } from './i18n';
import { seoLocale } from './international-seo';

const copy = {
 pt: {
  title:'Favoritos do navegador',
  desktop:'No computador, use Ctrl+D (Windows/Linux) ou ⌘D (Mac) e confirme no navegador.',
  mobile:'No Chrome Android, abra o menu e toque na estrela. No Safari do iPhone, use o menu da página ou Partilhar e escolha Adicionar marcador.',
  shortcut:'Atalho no ecrã principal: use o menu do navegador, quando disponível. O atalho pode abrir a página inicial do site.',
  distinction:'Não é a lista Guardados nem uma subscrição de calendário.',
  copy:'Copiar ligação pública', copied:'Ligação pública copiada.', manual:'Selecione e copie a ligação abaixo.', link:'Ligação pública (sem parâmetros privados)'
 },
 en: {
  title:'Browser bookmarks',
  desktop:'On a computer, use Ctrl+D (Windows/Linux) or ⌘D (Mac), then confirm in the browser.',
  mobile:'On Chrome for Android, open the menu and tap the star. In Safari on iPhone, use the page menu or Share and choose Add Bookmark.',
  shortcut:'Home screen shortcut: use the browser menu, when available. The shortcut may open the site’s home page.',
  distinction:'This is not your Saved list or a calendar subscription.',
  copy:'Copy public link', copied:'Public link copied.', manual:'Select and copy the link below.', link:'Public link (without private parameters)'
 },
 es: {
  title:'Favoritos del navegador',
  desktop:'En el ordenador, usa Ctrl+D (Windows/Linux) o ⌘D (Mac) y confirma en el navegador.',
  mobile:'En Chrome para Android, abre el menú y toca la estrella. En Safari del iPhone, usa el menú de página o Compartir y elige Añadir marcador.',
  shortcut:'Acceso directo en la pantalla de inicio: usa el menú del navegador, si está disponible. Puede abrir la página de inicio del sitio.',
  distinction:'No es la lista Guardados ni una suscripción de calendario.',
  copy:'Copiar enlace público', copied:'Enlace público copiado.', manual:'Selecciona y copia el enlace de abajo.', link:'Enlace público (sin parámetros privados)'
 },
 it: {
  title:'Preferiti del browser',
  desktop:'Sul computer, usa Ctrl+D (Windows/Linux) o ⌘D (Mac), poi conferma nel browser.',
  mobile:'In Chrome per Android, apri il menu e tocca la stella. In Safari su iPhone, usa il menu della pagina o Condividi e scegli Aggiungi segnalibro.',
  shortcut:'Collegamento alla schermata Home: usa il menu del browser, se disponibile. Il collegamento può aprire la pagina iniziale del sito.',
  distinction:'Non è l’elenco Salvati né un abbonamento al calendario.',
  copy:'Copia link pubblico', copied:'Link pubblico copiato.', manual:'Seleziona e copia il link qui sotto.', link:'Link pubblico (senza parametri privati)'
 }
};
export const browserFavoritesCopy = (locale:Locale) => copy[seoLocale(locale)];
