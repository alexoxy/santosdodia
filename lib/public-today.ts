import { getAnnualDateEditorial } from '../data/date-editorial-registry';
import type { Observance, ObservanceFilters } from '../data/observances';
import {
  getSaintBiography,
  getSaintBiographyRecord,
} from '../data/saint-biography-registry';
import { localizedSummary } from './content-locale';
import { getEditorialProfileFallbackObservancesForDate } from './editorial-profile-observances';
import type { Locale } from './i18n';
import { displayObservanceName, displayPatronages } from './locale-display';
import { getPublicObservancesForDate } from './public-observances';
import { mergePublishedCalendarRange, type PublicCalendarRuntimeMeta } from './public-calendar-runtime';
import { getExistingProfileId } from './runtime-profile-link';

export type TodayEditorial =
  | {
      kind: 'date';
      eyebrow: string;
      title: string;
      linkLabel?: string;
      lead: string;
      context: string;
      href: string;
    }
  | {
      kind: 'profile';
      id: string;
      title: string;
      summary: string;
      paragraph?: string;
      href: string;
    };

export type PublicTodayPayload = {
  data: Observance[];
  editorial: TodayEditorial | null;
  meta: {
    date: string;
    locale: Locale;
    timeZone: string;
    timeZoneSource: 'explicit-date' | 'request' | 'utc-fallback';
    count: number;
    withheldForTranslation: number;
    filters: ObservanceFilters;
    live: false;
    requestedLive: boolean;
    sourceMode: PublicCalendarRuntimeMeta['sourceMode'];
    calculatedTemporale: number;
    d1: PublicCalendarRuntimeMeta['d1'];
    generatedAt: string;
  };
};

const portugueseAdventNotes: Readonly<Record<string, {
  observanceId: string;
  title: string;
  lead: string;
  context: string;
} | undefined>> = {
  '2026-12-21': {
    observanceId: 'rc:AdventWeekdayDec21',
    title: 'O Advento e a memória de São Pedro Canísio',
    lead: 'Em Portugal, a celebração principal é a féria da quarta semana do Advento.',
    context: 'O Diretório permite também recordar São Pedro Canísio, presbítero e doutor da Igreja.',
  },
  '2026-12-22': {
    observanceId: 'rc:AdventWeekdayDec22',
    title: 'Uma data própria da Ordem dos Pregadores',
    lead: 'A celebração nacional é a féria do Advento.',
    context: 'A Ordem dos Pregadores assinala, no seu próprio âmbito, o aniversário da aprovação da Ordem em 1216.',
  },
  '2026-12-23': {
    observanceId: 'rc:AdventWeekdayDec23',
    title: 'O Advento e a memória de São João de Kenty',
    lead: 'O Diretório português indica a féria do Advento como celebração principal.',
    context: 'Permite também a memória de São João de Kenty, presbítero.',
  },
  '2026-12-24': {
    observanceId: 'rc:AdventWeekdayDec24',
    title: '24 de dezembro, do Advento à vigília de Natal',
    lead: 'Na manhã de 24 de dezembro, a liturgia portuguesa conserva a féria do Advento.',
    context: 'À tarde celebra-se a Missa da Vigília do Natal. O Diretório distingue estes dois momentos do mesmo dia civil.',
  },
};

export async function buildPublicToday(options: {
  date: string;
  locale: Locale;
  timeZone: string;
  timeZoneSource: PublicTodayPayload['meta']['timeZoneSource'];
  filters?: ObservanceFilters;
  requestedLive?: boolean;
}): Promise<PublicTodayPayload> {
  const filters = options.filters ?? {};
  const repositoryCurated = getPublicObservancesForDate(options.date, options.locale, filters);
  const curated = [
    ...repositoryCurated,
    ...getEditorialProfileFallbackObservancesForDate(
      options.date,
      options.locale,
      filters,
      repositoryCurated,
    ),
  ];
  const runtime = await mergePublishedCalendarRange(curated, {
    fromDate: options.date,
    toDate: options.date,
    locale: options.locale,
    filters,
  });
  const data = runtime.items
    .map((item) => ({
      ...item,
      originalName: item.name,
      name: displayObservanceName(item.names, options.locale, item.name),
      summary: localizedSummary(item, options.locale)?.text,
      patronages: displayPatronages(item.patronages, options.locale),
    }))
    .filter((item) => Boolean(item.name));

  const annual = getAnnualDateEditorial(options.date.slice(5), options.locale);
  const note = portugueseAdventNotes[options.date];
  let editorial: TodayEditorial | null = null;
  if (
    note && options.locale === 'pt' &&
    filters.country === 'PT' && filters.tradition === 'roman-catholic' &&
    data.some((item) => item.id === note.observanceId)
  ) {
    editorial = {
      kind: 'date',
      eyebrow: 'Calendário católico em Portugal',
      title: note.title,
      lead: note.lead,
      context: note.context,
      href: `https://mail.liturgia.pt/liturgiadiaria/dia.php?data=${options.date}`,
      linkLabel: 'Consultar o Diretório do Secretariado Nacional de Liturgia',
    };
  } else if (
    annual &&
    annual.observanceIds.some((id) => runtime.items.some((item) => item.id === id))
  ) {
    editorial = {
      kind: 'date',
      eyebrow: annual.eyebrow,
      title: annual.title,
      lead: annual.lead,
      context: annual.context,
      href: `/date/${options.date.slice(5)}`,
    };
  } else {
    const year = Number(options.date.slice(0, 4));
    for (const item of runtime.items) {
      const profileId = getExistingProfileId(item, year, options.locale);
      if (!profileId) continue;
      const record = getSaintBiographyRecord(profileId);
      if (!record?.summary[options.locale] || !record.paragraphs[options.locale]?.length) continue;
      const biography = getSaintBiography(profileId, options.locale);
      if (!biography) continue;
      editorial = {
        kind: 'profile',
        id: profileId,
        title: biography.title,
        summary: biography.summary,
        paragraph: biography.paragraphs[0],
        href: `/saint/${encodeURIComponent(profileId)}?date=${encodeURIComponent(options.date)}`,
      };
      break;
    }
  }

  return {
    data,
    editorial,
    meta: {
      date: options.date,
      locale: options.locale,
      timeZone: options.timeZone,
      timeZoneSource: options.timeZoneSource,
      count: data.length,
      withheldForTranslation: runtime.items.length - data.length,
      filters,
      live: false,
      requestedLive: Boolean(options.requestedLive),
      sourceMode: runtime.meta.sourceMode,
      calculatedTemporale: runtime.meta.calculatedTemporale,
      d1: runtime.meta.d1,
      generatedAt: new Date().toISOString(),
    },
  };
}
