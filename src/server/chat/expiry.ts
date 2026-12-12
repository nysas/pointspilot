import { formatPoints } from '../../lib/format';
import type { ChatMemory, Store } from '../store';
import type { ChatStream } from './stream';

const DAY = 86_400_000;

export async function remindAboutExpiry(
  store: Store,
  memory: ChatMemory,
  stream: ChatStream,
  startedAt: Date,
  latestText: string,
  hindi: boolean,
  taggedForExpiry: boolean,
) {
  const explicitExpiry = /\bexpir(?:y|e[sd]?|ing|ation)\b|समाप्त|एक्सपायर/iu.test(latestText);
  const relevantText = /\b(?:balance|wallet|redeem|redemption|points budget|spend.*points)\b/iu.test(
    latestText,
  );
  const expiry = store
    .wallet()
    .expiringSoon.find((entry) => Date.parse(entry.expiresOn) - startedAt.getTime() <= 30 * DAY);
  if (expiry && !memory.expiryMentioned && (explicitExpiry || taggedForExpiry || relevantText)) {
    const date = new Intl.DateTimeFormat(hindi ? 'hi-IN' : 'en-IN', {
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(expiry.expiresOn));
    const amount = formatPoints(expiry.points);
    const toldWhen =
      stream.text.replaceAll(',', '').includes(amount.replaceAll(',', '')) &&
      stream.text.toLowerCase().includes(date.toLowerCase()) &&
      /\bexpir\w*\b|समाप्त|एक्सपायर/iu.test(stream.text);
    const toldPriority =
      /\bexpir\w* points\b.{0,65}\bfirst\b|\bfirst\b.{0,65}\bexpir\w* points\b|समाप्त.{0,65}पहले|पहले.{0,65}समाप्त/iu.test(
        stream.text,
      );
    const timing = hindi
      ? amount + ' पॉइंट ' + date + ' को समाप्त होंगे।'
      : amount + ' points expire on ' + date + '.';
    const priority = hindi
      ? 'रिडेम्पशन में ये पॉइंट पहले इस्तेमाल होंगे।'
      : 'Expiring points are used first when you redeem.';
    await stream.note([toldWhen ? '' : timing, toldPriority ? '' : priority].filter(Boolean).join(' '));
    memory.expiryMentioned = true;
  }
}
