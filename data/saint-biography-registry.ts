import { localize, type Locale } from '../lib/i18n';
import { biographyUi, SAINT_BIOGRAPHIES as BASE_SAINT_BIOGRAPHIES, type SaintBiography } from './saint-biographies';
import { EDITORIAL_SCALE_BATCH_4 } from './saint-biographies-batch-4';
import { EDITORIAL_SCALE_BATCH_5 } from './saint-biographies-batch-5';
import { EDITORIAL_SCALE_BATCH_6 } from './saint-biographies-batch-6';
import { applySaintBiographyEditorialDepth } from './saint-biography-editorial-depth-wave-1';
import { applySaintBiographyEditorialDepthWave2 } from './saint-biography-editorial-depth-wave-2';
import { applySaintBiographyEditorialDepthWave3 } from './saint-biography-editorial-depth-wave-3';

export { biographyUi };
export type { BiographySource, SaintBiography } from './saint-biographies';

const johnOfTheCross: SaintBiography = {
  id: 'john-cross',
  title: { pt: 'São João da Cruz', en: '' },
  summary: { pt: 'Presbítero carmelita, poeta e Doutor da Igreja (1542–1591). Em Portugal, o calendário católico romano celebra a sua memória obrigatória a 14 de dezembro.', en: '' },
  paragraphs: {
    pt: [
      "João da Cruz nasceu em Fontiveros, na região castelhana de Ávila. Entrou no Carmelo em Medina del Campo em 1563, estudou em Salamanca e foi ordenado sacerdote em 1567. Nesse ano conheceu Teresa de Jesus, que já reformava comunidades femininas e procurava iniciar a reforma entre os frades. Em 1568, João e três companheiros inauguraram em Duruelo a primeira comunidade masculina da reforma. Foi aí que adotou o nome religioso pelo qual é conhecido.",
      "A reforma dividiu a Ordem. Em 1577, João foi preso num convento carmelita de Toledo. Durante o cativeiro compôs parte da poesia que viria a reunir no Cântico espiritual. O episódio ajuda a situar os seus versos, mas não basta para explicar a «noite escura»: o escritor usa a ausência de luz para falar de uma fé que se transforma quando já não encontra apoio nas sensações e nas certezas habituais. Em obras como a Subida ao Monte Carmelo e a Noite obscura, desenvolveu em prosa o que condensara em imagens poéticas.",
      "João morreu na noite de 13 para 14 de dezembro de 1591. Foi canonizado em 1726 e proclamado Doutor da Igreja em 1926 por Pio XI. A agenda litúrgica portuguesa de 14 de dezembro de 2026 assinala a sua memória obrigatória. A mesma agenda distingue as celebrações próprias dos Carmelitas e dos Carmelitas Descalços: esses graus não se estendem ao calendário nacional.",
    ],
    en: [],
  },
  facts: [],
  sources: [
    { name: 'Audiência geral de Bento XVI, 16 de fevereiro de 2011', url: 'https://www.vatican.va/content/benedict-xvi/pt/audiences/2011/documents/hf_ben-xvi_aud_20110216.html', language: 'pt', publisher: 'Santa Sé' },
    { name: 'Agenda de 14 de dezembro de 2026', url: 'https://mail.liturgia.pt/liturgiadiaria/dia.php?data=2026-12-14', language: 'pt', publisher: 'Secretariado Nacional de Liturgia' },
  ],
  verifiedAt: '2026-12-17',
};

export const SAINT_BIOGRAPHIES: SaintBiography[] = [
  ...BASE_SAINT_BIOGRAPHIES,
  johnOfTheCross,
  ...EDITORIAL_SCALE_BATCH_4,
  ...EDITORIAL_SCALE_BATCH_5,
  ...EDITORIAL_SCALE_BATCH_6,
]
  .map(applySaintBiographyEditorialDepth)
  .map(applySaintBiographyEditorialDepthWave2)
  .map(applySaintBiographyEditorialDepthWave3);

export function getSaintBiographyRecord(id: string) {
  return SAINT_BIOGRAPHIES.find(item => item.id === id);
}

export function getSaintBiography(id: string, locale: Locale) {
  const biography = getSaintBiographyRecord(id);
  if (!biography) return undefined;
  const localeParagraphs = biography.paragraphs[locale];
  if (!localeParagraphs?.length && !biography.paragraphs.en.length) return undefined;
  return {
    ...biography,
    title: localize(biography.title, locale),
    summary: localize(biography.summary, locale),
    paragraphs: localeParagraphs?.length ? localeParagraphs : biography.paragraphs.en,
    facts: biography.facts.map(fact => ({ label: localize(fact.label, locale), value: localize(fact.value, locale) })),
  };
}
