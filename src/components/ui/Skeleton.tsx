import type { CSSProperties } from 'react';
import s from './Skeleton.module.css';

export function Skeleton({
  w = '100%',
  h = 16,
  style,
  className = '',
}: {
  w?: number | string;
  h?: number | string;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={`${s.sk} ${className}`} style={{ width: w, height: h, ...style }} />
  );
}
