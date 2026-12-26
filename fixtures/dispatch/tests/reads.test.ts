import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';
import type { Order } from '../src/product/orders';
import { orderQueries, queueQuery, retireOrders } from '../src/product/reads';
import { type Principal, sessionQuery } from '../src/product/session';

test('order reads are isolated by account, workspace and filter until session retirement', async () => {
  const cache = new QueryClient();
  cache.setQueryData(sessionQuery.queryKey, { principal: 'alex' });

  function seed(principal: Principal, workspace: string, title: string) {
    const order: Order = {
      workspace,
      number: '42',
      title,
      location: 'Dock',
      priority: 'normal',
      windows: [],
      version: 1,
    };
    const { detail, collection, scope } = orderQueries(principal, { workspace, number: '42' });
    const normal = queueQuery(principal, workspace, { priority: 'normal' });
    const urgent = queueQuery(principal, workspace, { priority: 'urgent' });
    const second: Order = { ...order, number: '43', priority: 'urgent' };
    cache.setQueryData(detail.queryKey, order);
    cache.setQueryData(collection.queryKey, { items: [order, second], total: 2, available: 2 });
    cache.setQueryData(normal.queryKey, { items: [order], total: 1, available: 2 });
    cache.setQueryData(urgent.queryKey, { items: [second], total: 1, available: 2 });
    return { scope, detail, collection, normal, urgent, title };
  }

  const south = seed('alex', 'south', 'Inspect pump');
  const north = seed('alex', 'north', 'Check lights');
  const other = seed('blair', 'south', 'Replace seal');
  const scopes = [south, north, other];
  await cache.invalidateQueries({ queryKey: south.scope });
  for (const current of scopes) {
    const { detail, collection, normal, urgent, title } = current;
    expect(cache.getQueryData(detail.queryKey)?.title).toBe(title);
    expect(cache.getQueryData(collection.queryKey)?.items).toMatchObject([{ title }, { number: '43' }]);
    expect(cache.getQueryData(normal.queryKey)?.items).toMatchObject([{ title, number: '42' }]);
    expect(cache.getQueryData(urgent.queryKey)?.items).toMatchObject([{ title, number: '43' }]);
    for (const { queryKey } of [detail, collection, normal, urgent]) {
      expect(cache.getQueryState(queryKey)?.isInvalidated).toBe(current === south);
    }
  }

  retireOrders(cache);
  for (const { detail, collection, normal, urgent } of scopes) {
    for (const { queryKey } of [detail, collection, normal, urgent]) {
      expect(cache.getQueryState(queryKey)).toBeUndefined();
    }
  }
  expect(cache.getQueryState(sessionQuery.queryKey)).toMatchObject({
    data: { principal: 'alex' },
    isInvalidated: false,
  });
});
