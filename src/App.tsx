/** Root component: providers and routes. Each route is its own chunk (route-level code splitting). */
import type { ComponentType } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, RouterProvider, type LoaderFunctionArgs } from 'react-router-dom';
import { api, ApiError } from './lib/api';
import { ThemeProvider } from './features/theme/theme';
import { ChatProvider } from './features/chat/ChatProvider';
import { rewardKeys } from './features/catalog/queries';
import { filtersToQuery, parseFilters } from './features/catalog/urlState';
import { walletKeys } from './features/wallet/queries';
import { RedeemProvider } from './features/wallet/RedeemProvider';
import { MenuProvider } from './components/shell/menuState';
import { Layout } from './components/shell/Layout';
import { RouteError } from './components/shell/RouteError';
import { ShortcutSheet } from './components/shell/shortcuts/ShortcutSheet';
import type { RewardQuery } from './types';

/**
 * Pages load through the router's own `lazy`, not React.lazy: the router fetches a page's chunk
 * before rendering it, so a page never mounts behind a Suspense fallback. That matters for the
 * first paint: React holds content back for at least 300 ms once a fallback has shown, which
 * would delay the catalogue's heading (its LCP) by that much. A chunk that fails to load goes
 * to the route's errorElement, which offers a reload.
 */
const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await load()).default,
});

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Retry network and server errors, never 4xx: those won't change on retry.
        retry: (count, err) =>
          count < 2 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
        retryDelay: (n) => Math.min(4000, 400 * 2 ** n),
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}

const queryClient = createQueryClient();

/** Same key, fetcher and freshness as useRewards, so the page's hook picks up this request. */
const prefetchRewards = (q: RewardQuery) =>
  queryClient.prefetchQuery({
    queryKey: rewardKeys.list(q),
    queryFn: ({ signal }) => api.rewards(q, signal),
    staleTime: 60_000,
  });

/** The longest the catalogue's first render waits for its data before showing skeletons instead. */
const DATA_WAIT_MS = 800;

/**
 * Fetches the catalogue's data in parallel with its code (the router runs this alongside the
 * route's `lazy`), through the same query keys and fetchers the page's hooks use. It waits a
 * moment for the data so the first render is complete: the counts, the balance line and the first
 * row of tiles land together instead of shifting the filter bar as they arrive. A slow or failing
 * API never blocks the page: prefetchQuery does not throw, and the wait is capped.
 */
async function catalogLoader({ request }: LoaderFunctionArgs): Promise<null> {
  const data = Promise.all([
    prefetchRewards(filtersToQuery(parseFilters(new URL(request.url).searchParams))),
    // The header counts (whole catalogue, shared with the home page).
    prefetchRewards({ sort: 'points-asc', pageSize: 60 }),
    queryClient.prefetchQuery({
      queryKey: walletKeys.wallet,
      queryFn: ({ signal }) => api.wallet(signal),
      staleTime: 30_000,
    }),
  ]);
  let timer = 0;
  await Promise.race([data, new Promise((resolve) => (timer = window.setTimeout(resolve, DATA_WAIT_MS)))]);
  window.clearTimeout(timer);
  return null;
}

/** The menu and the redeem modal use links, so they sit inside the router. */
function Shell() {
  return (
    <MenuProvider>
      <RedeemProvider>
        <Layout />
        <ShortcutSheet />
      </RedeemProvider>
    </MenuProvider>
  );
}

const router = createBrowserRouter([
  {
    element: <Shell />,
    // While the first page's chunk (and the catalogue's data) load, the screen stays blank for a
    // moment rather than flashing a spinner; the whole shell then paints at once.
    HydrateFallback: () => null,
    // Only if the shell itself fails; page errors are caught below, inside the shell.
    errorElement: <RouteError />,
    children: [
      {
        // A failed page (a render error, or its chunk failing to load) shows the error screen in
        // place of the page, with the header and menu still working.
        errorElement: <RouteError />,
        children: [
          { index: true, lazy: page(() => import('./routes/Home')) },
          {
            path: 'catalog',
            lazy: page(() => import('./routes/Catalog')),
            loader: catalogLoader,
            // Filter changes are fetched by the page's own queries (with the previous results kept
            // on screen); the loader only serves arriving at the page.
            shouldRevalidate: () => false,
          },
          { path: 'rewards/:id', lazy: page(() => import('./routes/RewardDetail')) },
          { path: 'concierge', lazy: page(() => import('./routes/Concierge')) },
          { path: 'wallet', lazy: page(() => import('./routes/Wallet')) },
          { path: 'observability', lazy: page(() => import('./routes/Observability')) },
          { path: '*', lazy: page(() => import('./routes/NotFound')) },
        ],
      },
    ],
  },
]);

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ChatProvider>
          <RouterProvider router={router} />
        </ChatProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
