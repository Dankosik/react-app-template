import { queryOptions } from '@tanstack/react-query';
import * as z from 'zod/mini';
import { readJson } from '../platform/read-json';
import catalogUrl from './prints.json?url&no-inline';

export const status = z.enum(['pending', 'approved', 'changes']);
export type Status = z.infer<typeof status>;
export const labels = { pending: 'Pending', approved: 'Approved', changes: 'Changes' } satisfies Record<
  Status,
  string
>;

const review = z.object({ status, note: z.string().check(z.maxLength(800)) });
export type Review = z.infer<typeof review>;

const catalog = z
  .array(
    z.object({
      id: z.string().check(z.minLength(1)),
      title: z.string().check(z.minLength(1)),
      size: z.string(),
      art: z.enum(['solar', 'flow', 'fold', 'leaf', 'offset', 'hills', 'tile', 'beam']),
      status,
    }),
  )
  .check(z.refine(rows => new Set(rows.map(row => row.id)).size === rows.length));

export type Print = z.infer<typeof catalog>[number] & Review;

function storageKey(id: string) {
  return `proofroom:reviews:v1:${id}`;
}

export function saveReview(id: string, next: Review) {
  localStorage.setItem(storageKey(id), JSON.stringify(review.parse(next)));
}

export const collection = queryOptions({
  queryKey: ['prints'],
  staleTime: Infinity,
  queryFn: async ({ signal }): Promise<Print[]> => {
    const prints = await readJson(catalogUrl, body => catalog.parse(body), { signal, timeoutMs: 10000 });
    return prints.map(print => {
      const saved = localStorage.getItem(storageKey(print.id));
      return saved === null ? { ...print, note: '' } : { ...print, ...review.parse(JSON.parse(saved)) };
    });
  },
});
