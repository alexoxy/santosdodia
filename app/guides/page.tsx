import type { Metadata } from 'next';
import { EDITORIAL_GUIDES,getEditorialGuideCopy } from '../../data/editorial-guides';
import { requestPublicLocale } from '../../lib/request-public-locale';
import { localizedMetadata,localizedPath,seoLocale } from '../../lib/international-seo';
import { editorialGuideIndexCopy as labels } from '../../lib/editorial-guide-index-copy';
import styles from '../components/EditorialGuideView.module.css';



export async function generateMetadata():Promise<Metadata>{const locale=await requestPublicLocale();const copy=labels[locale as keyof typeof labels]??labels.en;return localizedMetadata(locale,'/guides',copy.eyebrow,copy.lead)}

export default async function GuidesPage(){const locale=await requestPublicLocale();const copy=labels[locale as keyof typeof labels]??labels.en;return <div className={styles.page}><section className={styles.hero}><div><span className="eyebrow">{copy.eyebrow}</span><h1>{copy.title}</h1><p>{copy.lead}</p></div><div className={styles.heroMark} aria-hidden="true">✦</div></section><section className={styles.profileGrid}>{EDITORIAL_GUIDES.map(guide=>{const guideCopy=getEditorialGuideCopy(guide,locale);return <a className={styles.profileCard} key={guide.slug} href={localizedPath(seoLocale(locale),`/guides/${guide.slug}`)}><span className="eyebrow">{copy.eyebrow}</span><h2>{guideCopy.title}</h2><p>{guideCopy.lead}</p><span>{copy.open} →</span></a>})}</section></div>}
