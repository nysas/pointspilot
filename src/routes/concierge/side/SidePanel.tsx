/**
 * The concierge's side column (FR-07 balance at a glance, FR-04 reply metrics, the house rules, and
 * dev failure drills in development builds). Hidden below 980px, where the chat takes the full width.
 */
import type { RefObject } from 'react';
import type { UiMessage } from '../../../features/chat/chatReducer';
import type { UserWallet } from '../../../types';
import { IS_DEV } from '../failureDrills';
import s from '../Side.module.css';
import { BalanceBlock } from './BalanceBlock';
import { FailureDrillsBlock } from './FailureDrillsBlock';
import { HouseRulesBlock } from './HouseRulesBlock';
import { LastReplyBlock } from './LastReplyBlock';

interface Props {
  w: UserWallet | undefined;
  lastMeta: UiMessage['meta'];
  balanceAnchor: RefObject<HTMLParagraphElement | null>;
}

export function SidePanel({ w, lastMeta, balanceAnchor }: Props) {
  return (
    <aside className={s.side} aria-label="Your points and how Pilot works">
      <BalanceBlock w={w} anchorRef={balanceAnchor} />
      {IS_DEV && <LastReplyBlock meta={lastMeta} />}
      <HouseRulesBlock />
      {IS_DEV && <FailureDrillsBlock />}
    </aside>
  );
}
