'use client';
import { SITE_ORIGIN } from '../../lib/site';
import { useLanguage } from './LanguageProvider';

export default function AddToCalendar({ feedPath, title = 'Santos do Dia' }: { feedPath: string; title?: string }) {
  const { copy } = useLanguage();
  const url = new URL(feedPath, SITE_ORIGIN);
  const google = new URL('https://calendar.google.com/calendar/u/0/r');
  google.searchParams.set('cid', url.href);
  const outlook = new URL('https://outlook.live.com/calendar/0/addfromweb');
  outlook.searchParams.set('url', url.href);
  outlook.searchParams.set('name', title);

  return (
    <div className="button-row">
      <a className="btn btn-primary" href={url.href.replace(/^https?:/, 'webcal:')}>{copy.apple}</a>
      <a className="btn btn-secondary" href={google.href} target="_blank" rel="noreferrer">{copy.google}</a>
      <a className="btn btn-secondary" href={outlook.href} target="_blank" rel="noreferrer">{copy.outlook}</a>
    </div>
  );
}
