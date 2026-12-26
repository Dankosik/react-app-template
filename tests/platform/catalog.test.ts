import { expect, test } from 'vitest';
import { loadCatalog } from '../../src/platform/catalog';

test('flat messages use source copy for missing translations and keep independent plural rules', async () => {
  const key = 'Open at 12:00.';
  const fr = await loadCatalog('fr', {
    [key]: 'Ouvrir à midi.',
    item_one: 'article',
    item_other: 'articles',
  });
  const es = await loadCatalog('es', { [key]: '', item_one: 'artículo', item_other: 'artículos' });
  expect(fr.t(key)).toBe('Ouvrir à midi.');
  expect(es.t(key)).toBe(key);
  expect(fr.t('No translation.')).toBe('No translation.');
  expect(fr.t('item', { count: 0 })).toBe('article');
  expect(es.t('item', { count: 0 })).toBe('artículos');
});
