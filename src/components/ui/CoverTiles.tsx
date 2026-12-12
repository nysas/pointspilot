import type { CSSProperties } from 'react';
import s from './CoverTiles.module.css';

/** Ten tiles that fill as the balance covers a price. Decorative: the text beside it says the same thing. */
export function CoverTiles({
  cover,
  size = 'sm',
  className = '',
}: {
  cover: number;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  const n = Math.round(Math.max(0, Math.min(1, cover)) * 10);
  return (
    <span className={`${s.cover} ${size === 'lg' ? s.lg : ''} ${className}`} aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < n ? s.on : ''} style={{ '--i': i } as CSSProperties} />
      ))}
    </span>
  );
}
