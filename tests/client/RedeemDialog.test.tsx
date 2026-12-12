/**
 * The redemption flow (FR-06): the ledger shows the right numbers, nothing is posted until the user
 * confirms, a blocked redemption explains itself, and a 409 from the server is shown with no debit.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RedeemDialog from '../../src/components/ui/RedeemDialog';
import { RedeemProvider, useRedeem } from '../../src/features/wallet/RedeemProvider';
import { useRedemptions } from '../../src/features/wallet/queries';
import RewardDetail from '../../src/routes/RewardDetail';
import type { CreateRedemptionResponse, Reward, UserWallet } from '../../src/types';

const REWARD: Reward = {
  id: 'rw_1042',
  name: 'Air Fryer, 4.1 L',
  brand: 'KitchenCo',
  category: 'home',
  pointsCost: 18_500,
  cashValueInr: 7_399,
  imageUrl: '/images/rw_1042.webp',
  description: 'Rapid-air fryer.',
  tags: ['cooking'],
  inStock: true,
  deliveryDays: 4,
};
const WALLET: UserWallet = {
  userId: 'u_priya',
  firstName: 'Priya',
  lastName: 'Sharma',
  availablePoints: 48_250,
  expiringSoon: [{ points: 6_000, expiresOn: '2026-12-31' }],
};

type Handler = (init?: RequestInit) => Response;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function serve(routes: Record<string, Handler>) {
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    const h = routes[key];
    return Promise.resolve(h ? h(init) : json({ error: { code: 'not_found', message: key } }, 404));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function setup(reward: Reward = REWARD, onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <RedeemDialog request={{ rewardId: reward.id, quantity: 1, source: 'detail' }} onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { qc, onClose };
}

const row = (label: string) => screen.getByText(label).closest('div')!;
const posts = (fetch: ReturnType<typeof serve>) =>
  fetch.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST');

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe('RedeemDialog', () => {
  it('shows the reward, points to debit and the balance after', async () => {
    serve({ 'GET /api/rewards/rw_1042': () => json(REWARD), 'GET /api/wallet': () => json(WALLET) });
    setup();
    expect(await screen.findByRole('heading', { name: 'Air Fryer, 4.1 L' })).toBeInTheDocument();
    await screen.findByText('Points to debit');
    expect(row('Points to debit')).toHaveTextContent('−18,500');
    expect(row('Balance now')).toHaveTextContent('48,250');
    expect(row('Balance after')).toHaveTextContent('29,750');
    expect(screen.getByText(/first 6,000 come out of the points due to lapse/)).toBeInTheDocument();
  });

  it('updates the ledger when the quantity changes, up to what the balance covers', async () => {
    serve({ 'GET /api/rewards/rw_1042': () => json(REWARD), 'GET /api/wallet': () => json(WALLET) });
    setup();
    const more = await screen.findByRole('button', { name: 'More' });
    fireEvent.click(more);
    expect(row('Points to debit')).toHaveTextContent('−37,000');
    expect(row('Balance after')).toHaveTextContent('11,250');
    expect(more).toBeDisabled(); // 3 × 18,500 is more than 48,250
  });

  it('posts nothing until the user confirms, then shows the new balance', async () => {
    const fetch = serve({
      'GET /api/rewards/rw_1042': () => json(REWARD),
      'GET /api/wallet': () => json(WALLET),
      'POST /api/redemptions': (init) => {
        expect(JSON.parse(init!.body as string)).toEqual({ rewardId: 'rw_1042', quantity: 1 });
        return json(
          {
            redemption: {
              id: 'red_42',
              rewardId: 'rw_1042',
              rewardName: REWARD.name,
              quantity: 1,
              pointsDebited: 18_500,
              status: 'confirmed',
              createdAt: '2026-12-10T10:00:00.000Z',
            },
            wallet: { ...WALLET, availablePoints: 29_750, expiringSoon: [] },
          },
          201,
        );
      },
    });
    setup();
    const hold = await screen.findByRole('button', { name: /hold to redeem 18,500 pts/i });
    // A pointer press that is released straight away does not confirm.
    fireEvent.pointerDown(hold, { button: 0 });
    fireEvent.pointerUp(hold);
    expect(posts(fetch)).toHaveLength(0);
    // Keyboard activation (click with detail 0) is a deliberate confirm.
    fireEvent.click(hold, { detail: 0 });
    expect(await screen.findByRole('heading', { name: /is yours/ })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('New balance 29,750');
    expect(posts(fetch)).toHaveLength(1);
  });

  it('blocks an out-of-stock reward and says why', async () => {
    const out = { ...REWARD, inStock: false };
    serve({ 'GET /api/rewards/rw_1042': () => json(out), 'GET /api/wallet': () => json(WALLET) });
    setup(out);
    expect(await screen.findByRole('alert')).toHaveTextContent(/out of stock/);
    expect(screen.getByRole('button', { name: /hold to redeem/i })).toBeDisabled();
  });

  it('blocks a reward the balance does not cover and links to affordable ones', async () => {
    serve({
      'GET /api/rewards/rw_1042': () => json(REWARD),
      'GET /api/wallet': () => json({ ...WALLET, availablePoints: 10_000 }),
    });
    setup();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('You need 8,500 points more');
    expect(within(alert).getByRole('link')).toHaveAttribute('href', '/catalog?max=10000');
    expect(screen.getByRole('button', { name: /hold to redeem/i })).toBeDisabled();
  });

  it('shows a 409 from the server and says nothing was debited', async () => {
    serve({
      'GET /api/rewards/rw_1042': () => json(REWARD),
      'GET /api/wallet': () => json(WALLET),
      'POST /api/redemptions': () =>
        json(
          { error: { code: 'insufficient_points', message: 'Your balance changed since you opened this.' } },
          409,
        ),
    });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /hold to redeem/i }), { detail: 0 });
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Balance check failed. Your balance changed since you opened this. Nothing was debited.',
      ),
    );
  });

  it('starts a fresh detail redemption and lists both receipts after closing the first success', async () => {
    let wallet = { ...WALLET, availablePoints: 60_000, expiringSoon: [] };
    const receipts = new Map<string, CreateRedemptionResponse>();
    const fetch = serve({
      'GET /api/rewards/rw_1042': () => json(REWARD),
      'GET /api/rewards?sort=featured&pageSize=60&inStock=true': () =>
        json({ items: [], total: 0, page: 1, pageSize: 60, categoryCounts: {} }),
      'GET /api/wallet': () => json(wallet),
      'GET /api/redemptions': () => json([...receipts.values()].map(({ redemption }) => redemption)),
      'POST /api/redemptions': (init) => {
        const key = new Headers(init?.headers).get('idempotency-key')!;
        const previous = receipts.get(key);
        if (previous) return json({ ...previous, replayed: true });
        const { quantity } = JSON.parse(init!.body as string) as { quantity: number };
        const pointsDebited = REWARD.pointsCost * quantity;
        wallet = { ...wallet, availablePoints: wallet.availablePoints - pointsDebited };
        const receipt: CreateRedemptionResponse = {
          redemption: {
            id: `red_${receipts.size + 1}`,
            rewardId: REWARD.id,
            rewardName: REWARD.name,
            quantity,
            pointsDebited,
            status: 'confirmed',
            createdAt: '2026-12-10T10:00:00.000Z',
          },
          wallet,
        };
        receipts.set(key, receipt);
        return json(receipt, 201);
      },
    });
    function HistoryReferences() {
      const { data } = useRedemptions();
      return <p>{data?.map(({ id }) => id).join(', ')}</p>;
    }
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/rewards/rw_1042']}>
          <RedeemProvider>
            <Routes>
              <Route path="/rewards/:id" element={<RewardDetail />} />
            </Routes>
            <HistoryReferences />
          </RedeemProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const redeem = await screen.findByRole('button', { name: 'Redeem for 18,500 points' });
    await waitFor(() => expect(redeem).toBeEnabled());
    fireEvent.click(redeem);
    fireEvent.click(await screen.findByRole('button', { name: /hold to redeem 18,500 pts/i }), { detail: 0 });
    await screen.findByRole('heading', { name: /is yours/ });
    await screen.findByText('red_1');
    expect(sessionStorage.getItem('pp.confirmation.v1:detail:rw_1042:1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Keep browsing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(redeem);
    fireEvent.click(await screen.findByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: /hold to redeem 37,000 pts/i }), { detail: 0 });
    await screen.findByRole('heading', { name: /is yours/ });
    expect(await screen.findByText('red_1, red_2')).toBeInTheDocument();
    const keys = posts(fetch).map(([, init]) => new Headers(init?.headers).get('idempotency-key'));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('reuses the key after a lost response, closed and reopened, so the server debits once', async () => {
    // A server that debits once per idempotency key and replays the stored answer for a repeat.
    let balance = WALLET.availablePoints;
    const debits: string[] = [];
    const keys: string[] = [];
    const answers = new Map<string, unknown>();
    let loseNextAnswer = true;
    const fetch = vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET' && url === '/api/rewards/rw_1042') return Promise.resolve(json(REWARD));
      if (method === 'GET' && url === '/api/wallet')
        return Promise.resolve(json({ ...WALLET, availablePoints: balance }));
      if (method === 'GET' && url === '/api/redemptions') return Promise.resolve(json([]));
      if (method === 'POST' && url === '/api/redemptions') {
        const key = new Headers(init?.headers).get('idempotency-key')!;
        const body = JSON.parse(init!.body as string) as { quantity: number };
        keys.push(key);
        if (!answers.has(key)) {
          const cost = REWARD.pointsCost * body.quantity;
          balance -= cost;
          debits.push(key);
          answers.set(key, {
            redemption: {
              id: 'red_77',
              rewardId: REWARD.id,
              rewardName: REWARD.name,
              quantity: body.quantity,
              pointsDebited: cost,
              status: 'confirmed',
              createdAt: '2026-12-10T10:00:00.000Z',
            },
            wallet: { ...WALLET, availablePoints: balance, expiringSoon: [] },
          });
        }
        if (loseNextAnswer) {
          loseNextAnswer = false;
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return Promise.resolve(json(answers.get(key), 201));
      }
      return Promise.resolve(json({ error: { code: 'not_found', message: url } }, 404));
    });
    vi.stubGlobal('fetch', fetch);

    function Launch() {
      const { openRedeem } = useRedeem();
      return (
        <button
          onClick={() =>
            openRedeem({ source: 'concierge', proposalKey: 'reply:3', rewardId: REWARD.id, quantity: 1 })
          }
        >
          Review and confirm
        </button>
      );
    }
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <RedeemProvider>
            <Launch />
          </RedeemProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const launch = () => fireEvent.click(screen.getByRole('button', { name: 'Review and confirm' }));

    // Two fryers, confirmed; the debit lands but the answer is lost on the way back.
    launch();
    fireEvent.click(await screen.findByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: /hold to redeem 37,000 pts/i }), { detail: 0 });
    await screen.findByText(/could not reach PointsPilot/);
    expect(screen.queryByText('Balance after')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Reopened: the balance (11,250) no longer covers two, yet the same confirmation can be checked.
    launch();
    const retry = await screen.findByRole('button', { name: /hold to try again, 37,000 pts/i });
    await waitFor(() => expect(row('Balance now')).toHaveTextContent('11,250'));
    expect(screen.getByText('Checking your earlier confirmation…')).toHaveAttribute('role', 'status');
    expect(screen.queryByText('Balance after')).not.toBeInTheDocument();
    expect(screen.queryByText('−25,750')).not.toBeInTheDocument();
    expect(retry).toBeEnabled();
    expect(screen.queryByText(/You need .* more/)).not.toBeInTheDocument();
    fireEvent.click(retry, { detail: 0 });
    expect(await screen.findByRole('heading', { name: /is yours/ })).toBeInTheDocument();

    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    expect(debits).toEqual([keys[0]]);
    expect(balance).toBe(11_250);
    expect(sessionStorage.getItem('pp.confirmation.v1:proposal:reply:3')).toBeNull();
  });
});
