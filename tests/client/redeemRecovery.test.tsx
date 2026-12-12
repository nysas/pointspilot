import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RedeemProvider, useRedeem, type RedeemRequest } from '../../src/features/wallet/RedeemProvider';

const submitted = vi.fn<(key: string | undefined, quantity: number) => void>();

vi.mock('../../src/components/ui/RedeemDialog', () => ({
  default: function TestDialog({ request, onClose }: { request: RedeemRequest; onClose: () => void }) {
    const { clearConfirmation } = useRedeem();
    return (
      <>
        <button onClick={() => submitted(request.confirmationKey?.(2), 2)}>Submit two</button>
        <button onClick={() => submitted(request.confirmationKey?.(request.quantity), request.quantity)}>
          Submit displayed quantity
        </button>
        <button
          onClick={() => {
            const key = submitted.mock.lastCall?.[0];
            if (key) clearConfirmation(key);
          }}
        >
          Reject confirmation
        </button>
        <button onClick={onClose}>Close</button>
        <output>{request.recovering ? 'Recovering' : 'New confirmation'}</output>
      </>
    );
  },
}));

function Launch() {
  const { openRedeem } = useRedeem();
  return (
    <button
      onClick={() =>
        openRedeem({ source: 'concierge', proposalKey: 'reply:3', rewardId: 'rw_1042', quantity: 1 })
      }
    >
      Open proposal
    </button>
  );
}

afterEach(() => {
  sessionStorage.clear();
  submitted.mockClear();
});

function LaunchDetail() {
  const { openRedeem } = useRedeem();
  return (
    <>
      <button onClick={() => openRedeem({ source: 'detail', rewardId: 'rw_1042', quantity: 1 })}>
        Open one on detail
      </button>
      <button onClick={() => openRedeem({ source: 'detail', rewardId: 'rw_1042', quantity: 2 })}>
        Open two on detail
      </button>
    </>
  );
}

it('keeps detail attempts distinct by quantity and allows a fresh key after a definitive rejection', async () => {
  render(
    <RedeemProvider>
      <LaunchDetail />
    </RedeemProvider>,
  );
  const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

  await click('Open one on detail');
  await click('Submit displayed quantity');
  await click('Close');
  await click('Open two on detail');
  await click('Submit displayed quantity');
  await click('Close');
  await click('Open one on detail');
  await click('Submit displayed quantity');
  await click('Reject confirmation');
  await click('Submit displayed quantity');

  const [one, two, replay, fresh] = submitted.mock.calls;
  expect(one?.[1]).toBe(1);
  expect(two?.[1]).toBe(2);
  expect(two?.[0]).not.toBe(one?.[0]);
  expect(replay).toEqual(one);
  expect(fresh?.[1]).toBe(1);
  expect(fresh?.[0]).not.toBe(one?.[0]);
});

it('reopens a proposal with the exact key and edited quantity after its confirmation response is lost', async () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Open proposal' }));
  const start = render(
    <RedeemProvider>
      <Launch />
    </RedeemProvider>,
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Submit two' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  open();
  expect(await screen.findByText('Recovering')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Submit displayed quantity' }));
  start.unmount();

  render(
    <RedeemProvider>
      <Launch />
    </RedeemProvider>,
  );
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Submit displayed quantity' }));

  const first = submitted.mock.calls[0];
  expect(first).toEqual([expect.stringMatching(/^confirm_/u), 2]);
  expect(submitted.mock.calls).toEqual([first, first, first]);
});
