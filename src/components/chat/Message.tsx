import { memo, useState } from 'react';
import { messageText, type UiMessage } from '../../features/chat/chatReducer';
import { formatPoints } from '../../lib/format';
import type { ChatMetrics, ToolName } from '../../types';
import { LogoMark } from '../shell/Logo';
import { Button } from '../ui/Button';
import { ComparisonPart } from './ComparisonPart';
import { Markdown } from './Markdown';
import { ProposalPart } from './ProposalPart';
import { RewardCardsPart } from './RewardCardsPart';
import { Steps } from './Steps';
import s from './Message.module.css';

/** What the typing indicator says while a tool runs: the user sees progress, not a spinner. */
const WORKING: Record<ToolName, string> = {
  searchCatalog: 'Searching the catalogue',
  getRewardDetails: 'Checking the reward',
  getWallet: 'Reading your wallet',
  proposeRedemption: 'Drafting a proposal',
  presentRewards: 'Laying out the picks',
  presentComparison: 'Building the comparison',
  searchTerms: 'Reading the terms',
  rememberPreference: 'Noting that for this chat',
  findExpiryRescue: 'Fitting rewards to your expiring points',
};

const ms = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v} ms`);

/**
 * Dev timings, named for what they measure: "first content" is the first text or rich part the user
 * could see (`ttftMs` is the server's alias for it); "first text" is the provider's first text token.
 */
function replyTimings(m: ChatMetrics): string {
  const content = m.firstContentMs ?? m.ttftMs;
  const text = m.firstTokenMs;
  const parts = [`first content ${ms(content)}`];
  if (text !== undefined && text !== content) parts.push(`first text ${ms(text)}`);
  parts.push(`${formatPoints(m.totalTokens)} tokens`);
  return parts.join(', ');
}

export const Message = memo(function Message({
  message,
  isLast,
  showSteps,
  onRetry,
}: {
  message: UiMessage;
  isLast: boolean;
  showSteps: boolean;
  onRetry: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (message.role === 'user') {
    return (
      <li className={s.user}>
        <span className="sr-only">You said:</span>
        <p className={s.bubble}>{messageText(message)}</p>
      </li>
    );
  }

  const streaming = message.status === 'streaming';
  const text = messageText(message);
  const thinking = streaming && message.parts.length === 0;
  const lastStep = message.steps.at(-1);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* Clipboard blocked: nothing to do. */
    }
  };

  return (
    <li className={`${s.ai} ${streaming ? s.streaming : ''}`} aria-busy={streaming}>
      <span className={s.avatar} aria-hidden="true">
        <LogoMark size={24} />
      </span>
      <div className={s.body}>
        <span className="sr-only">Pilot said:</span>
        {showSteps && <Steps steps={message.steps} />}

        {thinking && (
          <div className={s.typing} role="status">
            <span className={s.tiles} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            {/* Keyed by the label, so each new step slides in rather than swapping in place. */}
            <span key={lastStep?.id ?? 'start'} className={s.typingLabel}>
              {lastStep ? WORKING[lastStep.name] : 'Reading your message'}
            </span>
          </div>
        )}

        {message.parts.map((p, i) => {
          const key = `${message.id}:${i}`;
          switch (p.type) {
            case 'text':
              return (
                <div key={key} className={s.text}>
                  <Markdown text={p.text} />
                </div>
              );
            case 'reward_cards':
              return (
                <RewardCardsPart
                  key={key}
                  rewardIds={p.rewardIds}
                  reasons={p.reasons}
                  constraints={p.constraints}
                />
              );
            case 'comparison':
              return <ComparisonPart key={key} rewardIds={p.rewardIds} rows={p.rows} />;
            case 'redemption_proposal':
              return (
                <ProposalPart
                  key={key}
                  partKey={key}
                  rewardId={p.rewardId}
                  quantity={p.quantity}
                  pointsAfter={p.pointsAfter}
                />
              );
          }
        })}

        {message.status === 'error' && message.error && (
          <div className={s.error} role="alert">
            <span>{message.error.message}</span>
            {isLast && message.error.retryable && (
              <Button size="sm" onClick={onRetry}>
                Try again
              </Button>
            )}
          </div>
        )}

        {message.status === 'stopped' && <p className={s.stopped}>Stopped. The reply so far is kept.</p>}
        {!streaming && (text || message.status === 'stopped') && (
          <div className={s.actions}>
            {text && (
              <button type="button" className={s.act} onClick={() => void copy()} aria-label="Copy reply">
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
            {isLast && (message.status === 'stopped' || message.status === 'done') && (
              <button type="button" className={s.act} onClick={onRetry}>
                Regenerate
              </button>
            )}
            {showSteps && message.meta && (
              <span className={s.meta}>{replyTimings(message.meta.metrics)}</span>
            )}
          </div>
        )}
      </div>
    </li>
  );
});
