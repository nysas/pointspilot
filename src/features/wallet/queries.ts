import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import type { CreateRedemptionRequest } from '../../types';
import { useRedeem } from './RedeemProvider';

export const walletKeys = {
  wallet: ['wallet'] as const,
  redemptions: ['redemptions'] as const,
};

export function useWallet() {
  return useQuery({
    queryKey: walletKeys.wallet,
    queryFn: ({ signal }) => api.wallet(signal),
    staleTime: 30_000,
  });
}

export function useRedemptions() {
  return useQuery({
    queryKey: walletKeys.redemptions,
    queryFn: ({ signal }) => api.redemptions(signal),
    staleTime: 30_000,
  });
}

/**
 * Creates a redemption after the user confirms in the modal. On success the new wallet from the
 * response is written into the cache straight away, so the header, home, catalogue, chat and wallet
 * all show the new balance together (FR-06); history is then refetched.
 */
export function useCreateRedemption() {
  const qc = useQueryClient();
  const redeem = useRedeem(true);
  return useMutation({
    mutationFn: ({ body, key }: { body: CreateRedemptionRequest; key: string }) =>
      api.createRedemption(body, key),
    onSuccess: ({ wallet, replayed }, { key }) => {
      redeem?.clearConfirmation(key);
      if (replayed) void qc.invalidateQueries({ queryKey: walletKeys.wallet });
      else qc.setQueryData(walletKeys.wallet, wallet);
      void qc.invalidateQueries({ queryKey: walletKeys.redemptions });
    },
    onError: (error, { key }) => {
      if (
        error instanceof ApiError &&
        ((error.status === 409 && ['out_of_stock', 'insufficient_points'].includes(error.code)) ||
          (error.status === 400 && error.code === 'bad_request') ||
          (error.status === 404 && error.code === 'not_found'))
      ) {
        redeem?.clearConfirmation(key);
      }
      // A 409 means our cached balance or stock was stale: refresh both.
      void qc.invalidateQueries({ queryKey: walletKeys.wallet });
      void qc.invalidateQueries({ queryKey: ['rewards'] });
    },
  });
}
