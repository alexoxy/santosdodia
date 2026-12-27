import { isPublicCalendarSubscriptionReady } from './calendar-publication-readiness';
import type { Category, Tradition } from '../data/observances';
import type { Locale } from './i18n';

export type CalendarSelection = { church: Tradition | 'all'; country: string; category: Category | 'all'; locale: Locale };

export function subscriptionGuideHref(selection: CalendarSelection): string {
  const { church, country, category, locale } = selection;
  return '/calendar/subscribe?' + new URLSearchParams({ tradition: church, country, category, locale });
}

// A published context is not evidence that every category contains events.
// Roman PT fasting records are not yet available. Keep existing feed URLs intact.
export function isSelectionSubscriptionReady(selection: CalendarSelection): boolean {
  return isPublicCalendarSubscriptionReady(selection.church, selection.country) && selection.category !== 'fast';
}
