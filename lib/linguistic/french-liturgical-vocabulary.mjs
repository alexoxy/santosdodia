// Saint and martyr occur in both languages. In a French liturgical phrase,
// test the remaining words for foreign vocabulary instead of rejecting the title.
export function vocabularyForLanguageCheck(value, locale) {
  if (locale !== 'fr' || !/(?:^|[^\p{L}])(?:prêtres?|évêques?|vierges?|religieux|religieuse|bienheureux|bienheureuse|ange gardien|compagnons)(?!\p{L})/iu.test(value)) return value;
  return value.replace(/\b(?:saints?|martyrs?)\b/giu, ' ');
}
