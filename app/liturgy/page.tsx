import type { Metadata } from 'next';
import LiturgyExplorer from '../components/LiturgyExplorer';
import {approvedStaticWikiPaths} from '../../lib/static-editorial-profile';
const wikiLabels:Record<string,string>={pt:'Wiki Litúrgica',en:'Liturgical Wiki',es:'Wiki Litúrgica',it:'Wiki Liturgica'};

export const metadata:Metadata={
 title:'Liturgy of any day',
 description:'Complete Roman Catholic liturgical information for any selected date, language, national calendar or diocesan calendar.',
 robots:{index:false,follow:true}
};

export default function LiturgyPage(){const wiki=approvedStaticWikiPaths().filter(path=>path.endsWith('/indice'));return <>{wiki.length>0&&<nav aria-label="Liturgical glossary">{wiki.map(path=>{const locale=path.split('/')[1];return <p key={path}><a href={path} lang={locale}>{wikiLabels[locale]}</a></p>})}</nav>}<LiturgyExplorer/></>}
