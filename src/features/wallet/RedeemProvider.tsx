/** Opens the redemption confirmation modal from anywhere: reward pages and concierge proposals (FR-06). */
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { z } from 'zod';

import { CreateRedemptionRequestSchema } from '../../lib/schemas';
import { randomId } from '../../lib/storage';
import type { CreateRedemptionResponse } from '../../types';

const RedeemDialog = lazy(() => import('../../components/ui/RedeemDialog'));

interface RedemptionTarget {
  rewardId: string;
  quantity: number;
  /** Where the request came from, for copy ("The concierge proposed…"). */
  source: 'detail' | 'concierge';
  proposalKey?: string;
}

export interface RedeemRequest extends RedemptionTarget {
  idempotencyKey?: string;
  /** Journal the submitted quantity before the first network attempt. */
  confirmationKey?: (quantity: number) => string;
  recovering?: boolean;
  onRedeemed?: (confirmed: CreateRedemptionResponse) => void;
}

interface RedeemApi {
  openRedeem: (r: RedeemRequest) => void;
  hasConfirmation: (r: RedemptionTarget) => boolean;
  clearConfirmation: (key: string) => void;
}

const Ctx = createContext<RedeemApi | null>(null);
const AttemptSchema = z.object({
  key: CreateRedemptionRequestSchema.shape.idempotencyKey.unwrap(),
  quantity: CreateRedemptionRequestSchema.shape.quantity.optional(),
});
type Attempt = z.infer<typeof AttemptSchema>;

function targetKey({ rewardId, quantity, source, proposalKey }: RedemptionTarget) {
  if (source === 'detail') return 'detail:' + rewardId + ':' + quantity;
  return proposalKey ? 'proposal:' + proposalKey : undefined;
}

const storageKey = (target: string) => 'pp.confirmation.v1:' + target;

export function RedeemProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<RedeemRequest | null>(null);
  const attempts = useRef(new Map<string, Attempt>());
  const getAttempt = useCallback((target: string) => {
    const current = attempts.current.get(target);
    if (current) return current;
    try {
      return AttemptSchema.safeParse(JSON.parse(sessionStorage.getItem(storageKey(target)) ?? 'null')).data;
    } catch {
      return undefined;
    }
  }, []);
  const saveAttempt = useCallback((target: string, attempt: Attempt) => {
    attempts.current.set(target, attempt);
    try {
      sessionStorage.setItem(storageKey(target), JSON.stringify(attempt));
    } catch {
      // The in-memory journal still survives closing and reopening the dialog.
    }
  }, []);
  const clearConfirmation = useCallback((key: string) => {
    const match = [...attempts.current].find(([, attempt]) => attempt.key === key);
    if (!match) return;
    const [target] = match;
    attempts.current.delete(target);
    try {
      sessionStorage.removeItem(storageKey(target));
    } catch {
      // The in-memory entry is still cleared.
    }
    setReq((current) => (current?.idempotencyKey === key ? { ...current, recovering: false } : current));
  }, []);
  const hasConfirmation = useCallback(
    (request: RedemptionTarget) => {
      const target = targetKey(request);
      return target !== undefined && getAttempt(target)?.quantity !== undefined;
    },
    [getAttempt],
  );
  const openRedeem = useCallback(
    (request: RedeemRequest) => {
      const target = targetKey(request);
      const saved = target === undefined ? undefined : getAttempt(target);
      const attempt = saved?.quantity !== undefined ? saved : undefined;
      const idempotencyKey = attempt?.key ?? request.idempotencyKey ?? randomId('confirm');
      const quantity = attempt?.quantity ?? request.quantity;
      if (target !== undefined) saveAttempt(target, attempt ?? { key: idempotencyKey });
      setReq({
        ...request,
        quantity,
        idempotencyKey,
        recovering: attempt?.quantity !== undefined,
        confirmationKey(submittedQuantity) {
          if (target === undefined) return idempotencyKey;
          const prior = getAttempt(target);
          if (prior?.quantity !== undefined) return prior.key;
          const key = prior?.key ?? randomId('confirm');
          saveAttempt(target, { key, quantity: submittedQuantity });
          return key;
        },
      });
    },
    [getAttempt, saveAttempt],
  );
  const api = useMemo(
    () => ({ openRedeem, hasConfirmation, clearConfirmation }),
    [openRedeem, hasConfirmation, clearConfirmation],
  );
  return (
    <Ctx.Provider value={api}>
      {children}
      {req && (
        <Suspense fallback={null}>
          <RedeemDialog request={req} onClose={() => setReq(null)} />
        </Suspense>
      )}
    </Ctx.Provider>
  );
}

export function useRedeem(): RedeemApi;
export function useRedeem(optional: true): RedeemApi | null;
export function useRedeem(optional = false) {
  const c = useContext(Ctx);
  if (!c && !optional) throw new Error('useRedeem must be used inside <RedeemProvider>');
  return c;
}
