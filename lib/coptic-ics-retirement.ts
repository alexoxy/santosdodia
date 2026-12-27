import type { Category, Tradition } from '../data/observances';

// Exact aliases observed in the public Coptic rolling feed on 26 Dec 2026.
// They belonged to other churches' civil dates; the aggregate and Roman feeds
// can legitimately retain the same UIDs. Never infer retirement from absence.
const retiredAliases = [
  { id: 'anthony-great', monthDay: '01-17', category: 'saint' },
  { id: 'george', monthDay: '04-23', category: 'martyr' },
  { id: 'mark-evangelist', monthDay: '04-25', category: 'apostle' },
  { id: 'peter-paul', monthDay: '06-29', category: 'apostle' },
] as const;
const observedYears = [2026, 2027] as const;
const observedAt = Date.UTC(2026, 11, 26);

export type CopticRetirementScope = {
  tradition?: Tradition;
  category?: Category;
  explicitYear?: number;
  now: number;
};

export function copticRetirements(scope: CopticRetirementScope): { uid: string; dateISO: string; expiresAt: number }[] {
  if (scope.tradition !== 'coptic-orthodox' || scope.explicitYear !== undefined || scope.now < observedAt) return [];
  return observedYears.flatMap(year => {
    // As with the Roman retirement tail, preserve a bounded missed-refresh
    // window after the civil year ends, without serving expired active events.
    const expiresAt = Date.UTC(year + 1, 3, 1);
    if (scope.now >= expiresAt) return [];
    return retiredAliases.filter(alias => !scope.category || alias.category === scope.category).map(alias => {
      const dateISO = `${year}-${alias.monthDay}`;
      return { uid: `${alias.id}-${dateISO}@santosdodia.com`, dateISO, expiresAt };
    });
  });
}
