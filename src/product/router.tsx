import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, createRoute, createRouter, Link } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { collection, status } from './collection';
import { Gallery } from './gallery';

const root = createRootRouteWithContext<{ client: QueryClient }>()({
  notFoundComponent: () => (
    <main className="shell py-16">
      <h1>Page not found</h1>
      <Link className="underline" to="/">
        Return to print review
      </Link>
    </main>
  ),
  errorComponent: () => (
    <main className="shell py-16">
      <h1>Could not open this page</h1>
      <a className="underline" href="/">
        Reload print review
      </a>
    </main>
  ),
});

const search = z.object({
  status: z.catch(z.optional(status), undefined),
  view: z.catch(z.optional(z.literal('list')), undefined),
});

export const galleryRoute = createRoute({
  getParentRoute: () => root,
  path: '/',
  validateSearch: params => search.parse(params),
  loader: ({ context }) => {
    void context.client.prefetchQuery(collection);
  },
  component: Gallery,
});

export function createProductRouter(client: QueryClient) {
  return createRouter({
    routeTree: root.addChildren([galleryRoute]),
    context: { client },
    defaultPreloadStaleTime: 0,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createProductRouter>;
  }
}
