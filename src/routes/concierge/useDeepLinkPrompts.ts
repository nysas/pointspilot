import { useEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useReward } from '../../features/catalog/queries';
import { useChat } from '../../features/chat/ChatProvider';

/** Hand off a URL intent once, even if the preceding reply is still streaming. */
export function useDeepLinkPrompts(): void {
  const { queueIntent } = useChat();
  const [params, setParams] = useSearchParams();
  const { key } = useLocation();
  const about = params.get('about');
  const ask = params.get('q')?.trim();
  const reward = useReward(about ?? undefined);
  const consumed = useRef<string>(undefined);

  useEffect(() => {
    if (consumed.current === key || (!about && !params.has('q'))) return;
    if (about && !reward.data && !reward.isError) return;
    consumed.current = key;
    if (about && reward.data) {
      queueIntent(ask || `Tell me about the ${reward.data.name}. Is it a good pick for me?`, about);
    } else if (ask) {
      queueIntent(ask);
    }

    const next = new URLSearchParams(params);
    next.delete('about');
    next.delete('q');
    setParams(next, { replace: true });
  }, [about, ask, key, params, queueIntent, reward.data, reward.isError, setParams]);
}
