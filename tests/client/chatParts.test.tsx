/**
 * Concierge parts: safe in-app links, no raw IDs for customers, comparison winners that screen
 * readers hear, and the value line after a redemption.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComparisonPart } from '../../src/components/chat/ComparisonPart';
import { Markdown } from '../../src/components/chat/Markdown';
import { ProposalPart } from '../../src/components/chat/ProposalPart';
import { RewardCardsPart } from '../../src/components/chat/RewardCardsPart';
import { redemptionValue } from '../../src/features/catalog/value';
import { REWARD_CATEGORIES } from '../../src/lib/schemas';
import type { Reward } from '../../src/types';

vi.mock('../../src/features/chat/ChatProvider', () => ({
  useChat: () => ({
    state: {
      redeemed: {
        'p-1': {
          reference: 'red_42',
          quantity: 2,
          pointsDebited: 37_000,
          balanceBefore: 48_250,
          balanceAfter: 11_250,
        },
        legacy: 'old_reference',
      },
    },
    markRedeemed: vi.fn(),
  }),
}));
vi.mock('../../src/features/wallet/RedeemProvider', () => ({ useRedeem: () => ({ openRedeem: vi.fn() }) }));

const reward = (
  id: string,
  pointsCost: number,
  cashValueInr: number,
  deliveryDays: number,
  name = id,
): Reward => ({
  id,
  name,
  brand: 'Brand',
  category: 'home',
  pointsCost,
  cashValueInr,
  imageUrl: `/images/${id}.webp`,
  description: '',
  tags: ['cooking'],
  inStock: true,
  deliveryDays,
});
const FRYER = reward('rw_1042', 18_500, 7_399, 4, 'Air Fryer, 4.1 L');
const OVEN = reward('rw_1043', 15_600, 6_053, 5, 'Cast-Iron Dutch Oven');
const CATALOGUE = [FRYER, OVEN, reward('rw_1021', 2_000, 824, 0), reward('rw_1031', 2_600, 1_040, 0)];

const COUNTS = Object.fromEntries(REWARD_CATEGORIES.map((c) => [c, 0]));

function serve() {
  const fetch = vi.fn((url: string) => {
    const u = new URL(url, 'http://test');
    const ids = u.searchParams.get('ids')?.split(',');
    const items = ids ? CATALOGUE.filter((r) => ids.includes(r.id)) : CATALOGUE;
    const body = u.pathname.startsWith('/api/rewards/')
      ? CATALOGUE.find((r) => u.pathname.endsWith(r.id))
      : u.pathname === '/api/wallet'
        ? { userId: 'u', firstName: 'Priya', lastName: 'S', availablePoints: 29_750, expiringSoon: [] }
        : { items, total: items.length, page: 1, pageSize: 60, categoryCounts: COUNTS };
    return Promise.resolve(
      new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }),
    );
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function wrap(children: ReactNode, path = '/concierge') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/concierge" element={children} />
          <Route path="/rewards/:id" element={<h1>Reward page</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('Markdown links', () => {
  it('navigates in-app paths through the router without a reload', () => {
    wrap(<Markdown text="See the [air fryer](/rewards/rw_1042)." />);
    const link = screen.getByRole('link', { name: 'air fryer' });
    expect(link).toHaveAttribute('href', '/rewards/rw_1042');
    expect(link).not.toHaveAttribute('target');
    fireEvent.click(link);
    expect(screen.getByRole('heading', { name: 'Reward page' })).toBeInTheDocument();
  });

  it('withholds external, unknown in-app and protocol-relative destinations', () => {
    wrap(
      <Markdown text="[terms](https://example.test/terms) [odd](//evil.test) [bad](javascript:alert(1)) [unknown](/api/dev/reset) [catalogue](/catalog?max=25000)" />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'catalogue' })).toHaveAttribute('href', '/catalog?max=25000');
    expect(screen.getByText('terms')).toBeInTheDocument();
  });
});

describe('grounding notes', () => {
  it('names the rewards on cards instead of printing IDs', async () => {
    serve();
    wrap(
      <RewardCardsPart rewardIds={['rw_1042', 'rw_1043']} reasons={{ rw_1042: 'Quick weeknight meals.' }} />,
    );
    expect(await screen.findByText(/checked against the catalogue/i)).toHaveTextContent(
      'Air Fryer, 4.1 L, Cast-Iron Dutch Oven',
    );
    expect(document.body.textContent).not.toMatch(/rw_\d{4}/);
  });
});

it('shows server-verified recommendation constraints', async () => {
  serve();
  wrap(
    <RewardCardsPart
      rewardIds={['rw_1042']}
      reasons={{}}
      constraints={{ maxPoints: 20_000, deadline: 'Fri, 18 Dec', preferences: ['No electronics'] }}
    />,
  );
  const chips = await screen.findByRole('list', { name: 'Verified recommendation constraints' });
  expect(
    within(chips)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Budget ≤ 20,000 pts', 'By Fri, 18 Dec', 'No electronics']);
});

describe('comparison winners', () => {
  it('marks the best cell in each comparable row and announces it', async () => {
    serve();
    wrap(
      <ComparisonPart
        rewardIds={['rw_1042', 'rw_1043']}
        rows={[
          { label: 'Points', values: ['18,500', '15,600'] },
          { label: 'Value per point', values: ['₹0.40', '₹0.39'] },
          { label: 'Delivery', values: ['4 days', '5 days'] },
          { label: 'In stock', values: ['Yes', 'Yes'] },
        ]}
      />,
    );
    const table = await screen.findByRole('table');
    const cell = (label: string, column: number) =>
      within(within(table).getByRole('rowheader', { name: label }).closest('tr')!).getAllByRole('cell')[
        column
      ];
    expect(cell('Points', 1)).toHaveTextContent(/^15,600.*, fewest points$/);
    expect(cell('Points', 0)).not.toHaveTextContent('fewest');
    expect(cell('Value per point', 0)).toHaveTextContent('best rupee value per point');
    expect(cell('Delivery', 0)).toHaveTextContent('fastest delivery');
    expect(within(table).getByRole('rowheader', { name: 'In stock' }).closest('tr')).not.toHaveTextContent(
      /best|fastest|fewest/i,
    );
    expect(screen.getByText(/facts from the catalogue/i)).toHaveTextContent(
      'Facts from the catalogue for Air Fryer, 4.1 L and Cast-Iron Dutch Oven',
    );
    expect(document.body.textContent).not.toMatch(/rw_\d{4}/);
  });

  it('marks nothing when every reward ties', async () => {
    serve();
    const twin = { ...OVEN, id: 'rw_1031' };
    CATALOGUE.push(twin);
    try {
      wrap(
        <ComparisonPart
          rewardIds={['rw_1043', 'rw_1031']}
          rows={[{ label: 'Points', values: ['15,600', '15,600'] }]}
        />,
      );
      await screen.findByRole('table');
      expect(screen.queryByText(/fewest/i)).toBeNull();
    } finally {
      CATALOGUE.pop();
    }
  });
});

describe('after a redemption', () => {
  it('computes value per point and the catalogue percentile', () => {
    expect(redemptionValue(FRYER, 2, CATALOGUE)).toEqual({
      points: 37_000,
      valueInr: 14_798,
      perPoint: 7_399 / 18_500,
      betterThanPct: 25,
    });
    expect(redemptionValue(FRYER, 1, []).betterThanPct).toBe(0);
  });

  it('keeps a legacy confirmation reference without inventing historical figures', async () => {
    serve();
    wrap(<ProposalPart partKey="legacy" rewardId="rw_1042" quantity={1} pointsAfter={29_750} />);
    expect(await screen.findByText(/old_reference/)).toBeInTheDocument();
    expect(screen.queryByText('Debit')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Review and confirm' })).toBeNull();
  });

  it('renders the confirmed quantity, balances and value independently of the current wallet', async () => {
    serve();
    wrap(<ProposalPart partKey="p-1" rewardId="rw_1042" quantity={1} pointsAfter={29_750} />);
    const line = await screen.findByText(/of the catalogue/i);
    expect(line.closest('p')).toHaveTextContent(
      'You turned 37,000 points into ₹14,798 of value, ₹0.40 a point, better than 25% of the catalogue.',
    );
    const receipt = screen.getByLabelText('Proposal: redeem Air Fryer, 4.1 L');
    for (const item of ['×2', '48,250', '−37,000', '11,250', 'red_42'])
      expect(receipt).toHaveTextContent(item);
    expect(receipt).not.toHaveTextContent('29,750');
  });
});
